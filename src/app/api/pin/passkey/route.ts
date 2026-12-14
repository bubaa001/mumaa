import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import type { AuthenticationResponseJSON, RegistrationResponseJSON } from "@simplewebauthn/server";
import { readAuthSession } from "@/lib/auth/session";
import { isAllowedMumaaEmail } from "@/lib/auth/allowed-email";
import { PIN_SETUP_NEEDED } from "@/lib/pin";
import {
  addPasskey, CHALLENGE_COOKIE, fromB64, listPasskeys, openChallenge, passkeyUsed, relyingParty,
  removePasskey, sealChallenge, toB64, userIdFor,
} from "@/lib/passkeys";
import { createUnlock, readUnlock, UNLOCK_COOKIE, unlockCookie } from "@/lib/unlock";

const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * Fingerprint / Face ID for the PIN screen.
 *   status            → can this be used yet (is the table there)?
 *   register-options  → (unlocked only) start turning it on for this phone
 *   register-verify   → (unlocked only) save the phone's public key
 *   login-options     → start an unlock with the passkey this phone holds
 *   login-verify      → check the signature; on success, unlock like a right PIN
 *   remove            → (unlocked only) turn it off for one phone
 */
export async function POST(request: Request) {
  const store = await cookies();
  const session = await readAuthSession(store.get("mumaa_session")?.value);
  if (!session || !isAllowedMumaaEmail(session.email)) return json({ error: "Authentication required." }, 401);
  const email = session.email.toLowerCase();
  const firstName = session.name.trim().split(/\s+/)[0] || email.split("@")[0];
  const secure = new URL(request.url).protocol === "https:";
  const { rpID, origin } = relyingParty(request);
  const input = (await request.json().catch(() => ({}))) as {
    action?: string; id?: string; label?: string; response?: RegistrationResponseJSON | AuthenticationResponseJSON;
  };
  const isUnlocked = () => readUnlock(store.get(UNLOCK_COOKIE)?.value, email);
  const withChallenge = async (body: unknown, kind: "register" | "login", challenge: string) => {
    const res = json(body);
    res.cookies.set({ name: CHALLENGE_COOKIE, value: await sealChallenge(kind, email, challenge), httpOnly: true, secure, sameSite: "strict", path: "/api/pin", maxAge: 300 });
    return res;
  };

  try {
    switch (input.action) {
      case "status": {
        const keys = await listPasskeys(email);
        return json({ available: true, ids: keys.map((k) => k.id) });
      }

      case "register-options": {
        if (!(await isUnlocked())) return json({ error: "Unlock with your PIN first." }, 403);
        const keys = await listPasskeys(email);
        const options = await generateRegistrationOptions({
          rpName: "mumaa",
          rpID,
          userName: firstName,
          userDisplayName: firstName,
          userID: userIdFor(email),
          attestationType: "none",
          excludeCredentials: keys.map((k) => ({ id: k.id, transports: k.transports })),
          authenticatorSelection: { authenticatorAttachment: "platform", residentKey: "preferred", userVerification: "required" },
          preferredAuthenticatorType: "localDevice",
        });
        return withChallenge(options, "register", options.challenge);
      }

      case "register-verify": {
        if (!(await isUnlocked())) return json({ error: "Unlock with your PIN first." }, 403);
        const challenge = await openChallenge(store.get(CHALLENGE_COOKIE)?.value, "register", email);
        if (!challenge || !input.response) return json({ error: "That took too long. Try again." }, 400);
        const result = await verifyRegistrationResponse({
          response: input.response as RegistrationResponseJSON,
          expectedChallenge: challenge,
          expectedOrigin: origin,
          expectedRPID: rpID,
          requireUserVerification: true,
        });
        if (!result.verified) return json({ error: "This phone’s fingerprint couldn’t be set up." }, 400);
        const { credential } = result.registrationInfo;
        await addPasskey({
          email,
          id: credential.id,
          publicKey: toB64(credential.publicKey),
          counter: credential.counter,
          transports: credential.transports ?? [],
          label: String(input.label ?? "").slice(0, 120),
        });
        const res = json({ ok: true, id: credential.id });
        res.cookies.delete({ name: CHALLENGE_COOKIE, path: "/api/pin" });
        return res;
      }

      case "login-options": {
        const keys = await listPasskeys(email);
        // Only the passkey this phone says it holds, so the phone goes straight to its fingerprint prompt.
        const mine = keys.filter((k) => !input.id || k.id === input.id);
        if (!mine.length) return json({ none: true });
        const options = await generateAuthenticationOptions({
          rpID,
          allowCredentials: mine.map((k) => ({ id: k.id, transports: k.transports })),
          userVerification: "required",
        });
        return withChallenge(options, "login", options.challenge);
      }

      case "login-verify": {
        const challenge = await openChallenge(store.get(CHALLENGE_COOKIE)?.value, "login", email);
        const response = input.response as AuthenticationResponseJSON | undefined;
        if (!challenge || !response) return json({ error: "That took too long. Try again." }, 400);
        const key = (await listPasskeys(email)).find((k) => k.id === response.id);
        if (!key) return json({ error: "This fingerprint isn’t set up for you. Use your PIN.", forget: true }, 404);
        const result = await verifyAuthenticationResponse({
          response,
          expectedChallenge: challenge,
          expectedOrigin: origin,
          expectedRPID: rpID,
          credential: { id: key.id, publicKey: fromB64(key.publicKey), counter: Number(key.counter), transports: key.transports },
          requireUserVerification: true,
        });
        if (!result.verified) return json({ error: "That didn’t match. Use your PIN." }, 401);
        await passkeyUsed(email, key.id, result.authenticationInfo.newCounter);
        const res = json({ ok: true });
        res.cookies.set(unlockCookie(await createUnlock(email), secure));
        res.cookies.delete({ name: CHALLENGE_COOKIE, path: "/api/pin" });
        return res;
      }

      case "remove": {
        if (!(await isUnlocked())) return json({ error: "Unlock with your PIN first." }, 403);
        if (!input.id) return json({ error: "Which one?" }, 400);
        await removePasskey(email, input.id);
        return json({ ok: true });
      }

      default:
        return json({ error: "Unknown action." }, 400);
    }
  } catch (e) {
    if (e instanceof Error && e.message === PIN_SETUP_NEEDED) return json({ available: false, error: "Fingerprint unlock isn’t switched on yet." }, input.action === "status" ? 200 : 503);
    console.error("Passkey request failed", e);
    return json({ error: e instanceof Error && /challenge|origin|RP ID|signature|counter/i.test(e.message) ? "That didn’t match. Use your PIN." : "Fingerprint unlock isn’t working right now. Use your PIN." }, 400);
  }
}
