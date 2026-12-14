import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

/**
 * App PINs, kept in Supabase (table app_pins, migration 0011) as hashes only. A 4-digit PIN has
 * just 10,000 possibilities, so the hash is peppered with the server's own secret: a copy of the
 * table alone can't be guessed through. Wrong tries are limited in the database (pin_attempt).
 */

export type PinRecord = { hash: string; failed: number; lockedUntil: string | null };

export const PIN_RE = /^\d{4}$/;
export const PIN_SETUP_NEEDED = "PIN_SETUP_NEEDED";

function pepper() {
  const s = process.env.AUTH_SESSION_SECRET;
  if (!s) throw new Error("AUTH_SESSION_SECRET is not configured.");
  return s;
}

function derive(pin: string, salt: Buffer) {
  return new Promise<Buffer>((resolve, reject) =>
    scrypt(`${pin}:${pepper()}`, salt, 32, { N: 16384, r: 8, p: 1 }, (err, key) => (err ? reject(err) : resolve(key))),
  );
}

export async function hashPin(pin: string) {
  const salt = randomBytes(16);
  const key = await derive(pin, salt);
  return `s1$${salt.toString("base64")}$${key.toString("base64")}`;
}

export async function checkPin(pin: string, stored: string) {
  const [v, salt, hash] = stored.split("$");
  if (v !== "s1" || !salt || !hash) return false;
  const want = Buffer.from(hash, "base64");
  const got = await derive(pin, Buffer.from(salt, "base64"));
  return want.length === got.length && timingSafeEqual(want, got);
}

export async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const token = process.env.TRADER_READ_TOKEN;
  if (!url || !key || !token) throw new Error(PIN_SETUP_NEEDED);
  const res = await fetch(`${url.replace(/\/$/, "")}/rest/v1/rpc/${name}`, {
    method: "POST",
    cache: "no-store",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ p_token: token, ...args }),
  });
  // The pin_* functions don't exist until migration 0011 has been run.
  if (res.status === 404) throw new Error(PIN_SETUP_NEEDED);
  if (!res.ok) throw new Error(`PIN storage failed (${res.status}).`);
  const text = await res.text();
  return (text ? JSON.parse(text) : null) as T;
}

export const getPin = (email: string) => rpc<PinRecord | null>("pin_get", { p_email: email });
export const savePin = (email: string, hash: string) => rpc<boolean>("pin_set", { p_email: email, p_hash: hash });
export const recordAttempt = (email: string, ok: boolean) =>
  rpc<{ failed: number; lockedUntil: string | null } | null>("pin_attempt", { p_email: email, p_ok: ok });
