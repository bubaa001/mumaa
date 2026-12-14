import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { readAuthSession } from "@/lib/auth/session";
import { isAllowedMumaaEmail } from "@/lib/auth/allowed-email";
import { checkPin, getPin, hashPin, PIN_RE, PIN_SETUP_NEEDED, recordAttempt, savePin } from "@/lib/pin";
import { createReset, createUnlock, readUnlock, RESET_COOKIE, resetAllowed, UNLOCK_COOKIE, unlockCookie } from "@/lib/unlock";

const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

async function context(request: Request) {
  const store = await cookies();
  const sessionToken = store.get("mumaa_session")?.value;
  const session = await readAuthSession(sessionToken);
  if (!session || !isAllowedMumaaEmail(session.email)) return null;
  return {
    email: session.email.toLowerCase(),
    firstName: session.name.trim().split(/\s+/)[0] || session.email.split("@")[0],
    sessionToken,
    resetToken: store.get(RESET_COOKIE)?.value,
    unlockToken: store.get(UNLOCK_COOKIE)?.value,
    secure: new URL(request.url).protocol === "https:",
  };
}

/** 0000, 1111, 1234, 4321 … are the first things anyone would try. */
function tooEasy(pin: string) {
  const d = pin.split("").map(Number);
  const same = d.every((x) => x === d[0]);
  const up = d.every((x, i) => i === 0 || x === d[i - 1] + 1);
  const down = d.every((x, i) => i === 0 || x === d[i - 1] - 1);
  return same || up || down;
}

async function unlocked(email: string, secure: boolean, body: unknown = { ok: true }) {
  const res = json(body);
  res.cookies.set(unlockCookie(await createUnlock(email), secure));
  return res;
}

export async function GET(request: Request) {
  const c = await context(request);
  if (!c) return json({ error: "Authentication required." }, 401);
  try {
    const record = await getPin(c.email);
    const reset = await resetAllowed(c.resetToken, c.sessionToken, c.email);
    return json({
      mode: !record ? "set" : reset ? "reset" : "enter",
      name: c.firstName,
      lockedUntil: record?.lockedUntil ?? null,
    });
  } catch (e) {
    if (e instanceof Error && e.message === PIN_SETUP_NEEDED) return json({ mode: "open", name: c.firstName });
    return json({ error: "Your PIN can’t be checked right now. Try again in a moment." }, 503);
  }
}

export async function POST(request: Request) {
  const c = await context(request);
  if (!c) return json({ error: "Authentication required." }, 401);
  const input = (await request.json().catch(() => ({}))) as { action?: string; pin?: string; confirm?: string };

  // Heartbeat while the app is open: keep the pass fresh, or say it has run out.
  if (input.action === "alive") {
    return (await readUnlock(c.unlockToken, c.email)) ? unlocked(c.email, c.secure) : json({ locked: true });
  }

  if (input.action === "lock") {
    const res = json({ ok: true });
    res.cookies.delete(UNLOCK_COOKIE);
    return res;
  }

  if (input.action === "forgot") {
    // Sign out and back in with Google; a sign-in made after this may choose a new PIN.
    const res = json({ ok: true, next: "/api/auth/google" });
    res.cookies.set({ name: RESET_COOKIE, value: await createReset(c.email), httpOnly: true, secure: c.secure, sameSite: "lax", path: "/", maxAge: 900 });
    res.cookies.delete(UNLOCK_COOKIE);
    res.cookies.set({ name: "mumaa_session", value: "", expires: new Date(0), httpOnly: true, sameSite: "lax", secure: c.secure, path: "/" });
    return res;
  }

  try {
    if (input.action === "skip") {
      // Only before the PIN table exists (migration 0011 not run yet): the site works as it did before.
      try {
        await getPin(c.email);
        return json({ error: "Enter your PIN." }, 403);
      } catch (e) {
        if (e instanceof Error && e.message === PIN_SETUP_NEEDED) return unlocked(c.email, c.secure);
        throw e;
      }
    }

    const pin = String(input.pin ?? "");
    if (!PIN_RE.test(pin)) return json({ error: "A PIN is 4 numbers." }, 400);
    const record = await getPin(c.email);

    if (input.action === "set") {
      const reset = await resetAllowed(c.resetToken, c.sessionToken, c.email);
      if (record && !reset) return json({ error: "You already have a PIN. Use “Forgot PIN?” to choose a new one." }, 403);
      if (tooEasy(pin)) return json({ error: "That one is too easy to guess. Try another." }, 400);
      if (String(input.confirm ?? "") !== pin) return json({ error: "Those two didn’t match. Try again." }, 400);
      await savePin(c.email, await hashPin(pin));
      const res = await unlocked(c.email, c.secure);
      res.cookies.delete(RESET_COOKIE);
      return res;
    }

    if (input.action === "unlock") {
      if (!record) return json({ error: "Set your PIN first.", mode: "set" }, 409);
      if (record.lockedUntil && Date.parse(record.lockedUntil) > Date.now()) {
        return json({ error: "Too many wrong tries.", lockedUntil: record.lockedUntil }, 429);
      }
      const ok = await checkPin(pin, record.hash);
      const state = await recordAttempt(c.email, ok);
      if (ok) return unlocked(c.email, c.secure);
      const failed = state?.failed ?? record.failed + 1;
      return json({
        error: "That’s not your PIN.",
        triesLeft: 5 - (failed % 5 || 5),
        lockedUntil: state?.lockedUntil ?? null,
      }, 401);
    }

    return json({ error: "Unknown action." }, 400);
  } catch (e) {
    if (e instanceof Error && e.message === PIN_SETUP_NEEDED) return json({ error: "PINs aren’t switched on yet." }, 503);
    console.error("PIN request failed", e);
    return json({ error: "Your PIN can’t be checked right now. Try again in a moment." }, 503);
  }
}
