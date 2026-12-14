import { createHash } from "node:crypto";
import { jwtVerify, SignJWT } from "jose";
import { rpc } from "./pin";

/**
 * Fingerprint / Face ID unlock (passkeys, WebAuthn), kept in Supabase (table app_passkeys, migration
 * 0012). Only public keys are stored; the fingerprint stays on the phone. The one-time challenge for
 * each attempt travels in a short-lived signed cookie, so nothing else needs storing.
 */

export type Passkey = {
  id: string;
  email: string;
  publicKey: string;
  counter: number;
  transports: string[];
  label: string;
  createdAt: string;
  lastUsedAt: string | null;
};

export const CHALLENGE_COOKIE = "mumaa_webauthn";

export const listPasskeys = (email: string) => rpc<Passkey[]>("passkey_list", { p_email: email });

export const addPasskey = (p: { email: string; id: string; publicKey: string; counter: number; transports: string[]; label: string }) =>
  rpc<boolean>("passkey_add", {
    p_email: p.email, p_credential_id: p.id, p_public_key: p.publicKey, p_counter: p.counter,
    p_transports: p.transports, p_label: p.label,
  });

export const passkeyUsed = (email: string, id: string, counter: number) =>
  rpc<boolean>("passkey_used", { p_email: email, p_credential_id: id, p_counter: counter });

export const removePasskey = (email: string, id: string) =>
  rpc<boolean>("passkey_remove", { p_email: email, p_credential_id: id });

/** The site the passkey belongs to, and the exact origin the phone must report. */
export function relyingParty(request: Request) {
  // The request's own address (set by the platform, not by headers a visitor could send).
  const url = new URL(request.url);
  return { rpID: url.hostname, origin: url.origin };
}

/** A stable, anonymous WebAuthn user id per email (the email itself is not handed to the phone's key). */
export function userIdFor(email: string) {
  return new Uint8Array(createHash("sha256").update(`mumaa:${email.toLowerCase()}`).digest());
}

export const toB64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64url");
export const fromB64 = (text: string) => new Uint8Array(Buffer.from(text, "base64url"));

function secret() {
  const s = process.env.AUTH_SESSION_SECRET;
  if (!s) throw new Error("AUTH_SESSION_SECRET is not configured.");
  return new TextEncoder().encode(s);
}

export async function sealChallenge(kind: "register" | "login", email: string, challenge: string) {
  return new SignJWT({ purpose: "webauthn", kind, email: email.toLowerCase(), challenge })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(secret());
}

export async function openChallenge(token: string | undefined, kind: "register" | "login", email: string) {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    if (payload.purpose !== "webauthn" || payload.kind !== kind || payload.email !== email.toLowerCase()) return null;
    return typeof payload.challenge === "string" ? payload.challenge : null;
  } catch {
    return null;
  }
}
