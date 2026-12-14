import { jwtVerify, SignJWT } from "jose";

/**
 * The app PIN's "unlocked" pass: a short-lived signed cookie, separate from the Google sign-in.
 * The sign-in proves who you are for a week; this pass proves the PIN was typed in the last few
 * minutes. Each page or heartbeat while the app is open renews it, so it only runs out once the
 * app has been away (closed, or in the background) for IDLE_SECONDS.
 */
export const UNLOCK_COOKIE = "mumaa_unlock";
export const IDLE_SECONDS = 5 * 60;
export const RESET_COOKIE = "mumaa_pin_reset";

function secret() {
  const s = process.env.AUTH_SESSION_SECRET;
  if (!s) throw new Error("AUTH_SESSION_SECRET is not configured.");
  return new TextEncoder().encode(s);
}

export async function createUnlock(email: string) {
  return new SignJWT({ purpose: "unlock", email: email.toLowerCase() })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${IDLE_SECONDS}s`)
    .sign(secret());
}

export async function readUnlock(token: string | undefined, email: string) {
  if (!token) return false;
  try {
    const { payload } = await jwtVerify(token, secret());
    return payload.purpose === "unlock" && payload.email === email.toLowerCase();
  } catch {
    return false;
  }
}

export const unlockCookie = (value: string, secure: boolean) => ({
  name: UNLOCK_COOKIE,
  value,
  httpOnly: true,
  secure,
  sameSite: "lax" as const,
  path: "/",
  // No maxAge: a session cookie, so closing the browser also locks. The token inside expires anyway.
});

/** "Forgot PIN": a marker that lets a Google sign-in made after it choose a new PIN. */
export async function createReset(email: string) {
  return new SignJWT({ purpose: "pin-reset", email: email.toLowerCase() })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("15m")
    .sign(secret());
}

/** True when a reset was asked for and the Google sign-in happened after it. */
export async function resetAllowed(resetToken: string | undefined, sessionToken: string | undefined, email: string) {
  if (!resetToken || !sessionToken) return false;
  try {
    const reset = (await jwtVerify(resetToken, secret())).payload;
    const session = (await jwtVerify(sessionToken, secret())).payload;
    return reset.purpose === "pin-reset" && reset.email === email.toLowerCase()
      && typeof reset.iat === "number" && typeof session.iat === "number" && session.iat >= reset.iat;
  } catch {
    return false;
  }
}

/** Only same-site paths are allowed as the place to go back to after unlocking. */
export function safeNext(next: string | null | undefined) {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/lock")) return "/home";
  return next;
}
