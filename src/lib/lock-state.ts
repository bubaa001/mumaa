/**
 * Client-side lock state shared by the PIN screen and the guard.
 *
 * mumaa locks the moment you leave it (another app, the home screen, the phone's screen off, or
 * closing it). "Unlocked" is remembered only in sessionStorage, which the browser clears when the
 * app is closed, so a fresh open always asks. A fingerprint or Face ID prompt can briefly hide the
 * page on some phones; while one is open, leaving doesn't count.
 */

export const UNLOCKED_KEY = "mumaa.unlocked";
export const PASSKEY_KEY = "mumaa.passkey.v1";
export const PASSKEY_DECLINED_KEY = "mumaa.passkey.declined";

let ceremony = false;
let ceremonyTimer: number | undefined;
export const inCeremony = () => ceremony;

/**
 * Something inside mumaa is about to hide the page for a moment (the photo picker, or a full-page
 * move to another mumaa page): don't treat that as leaving, for at most `ms`.
 */
export function allowBriefLeave(ms: number) {
  ceremony = true;
  window.clearTimeout(ceremonyTimer);
  ceremonyTimer = window.setTimeout(() => { ceremony = false; }, ms);
}
export async function duringCeremony<T>(work: () => Promise<T>) {
  ceremony = true;
  window.clearTimeout(ceremonyTimer);
  try {
    return await work();
  } finally {
    // The page reports "visible" again a moment after the prompt closes.
    ceremonyTimer = window.setTimeout(() => { ceremony = false; }, 800);
  }
}

export function markUnlocked() {
  try { sessionStorage.setItem(UNLOCKED_KEY, String(Date.now())); } catch { /* ignore */ }
  document.documentElement.classList.remove("pre-lock");
}

export function markLocked() {
  try { sessionStorage.removeItem(UNLOCKED_KEY); } catch { /* ignore */ }
}

export function isMarkedUnlocked() {
  try { return Boolean(sessionStorage.getItem(UNLOCKED_KEY)); } catch { return false; }
}

/** The passkey id this phone holds, if fingerprint unlock was turned on here. */
export function localPasskey(): string | null {
  try { return JSON.parse(localStorage.getItem(PASSKEY_KEY) ?? "null")?.id ?? null; } catch { return null; }
}
export function saveLocalPasskey(id: string | null) {
  try {
    if (id) localStorage.setItem(PASSKEY_KEY, JSON.stringify({ id }));
    else localStorage.removeItem(PASSKEY_KEY);
  } catch { /* ignore */ }
}

/** Runs in <head> before the page is drawn: hide private content until the guard has checked. */
export const PRE_LOCK_SCRIPT = `(function(){try{if(!sessionStorage.getItem(${JSON.stringify(UNLOCKED_KEY)}))document.documentElement.classList.add("pre-lock");}catch(e){}})();`;
