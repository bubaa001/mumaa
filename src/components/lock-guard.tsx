"use client";

import { AnimatePresence, motion } from "motion/react";
import { LockKeyhole } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { PinLock } from "./pin-lock";

const BEAT_MS = 60_000;
const LOCK_EVENT = "mumaa:lock";

async function ping() {
  const res = await fetch("/api/pin", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "alive" }),
    cache: "no-store",
  });
  if (res.status === 401) return "signed-out" as const;
  const data = await res.json().catch(() => ({}));
  return data.locked ? ("locked" as const) : ("ok" as const);
}

/**
 * Keeps the app PIN's "unlocked" pass fresh while mumaa is on screen, and covers the page with the
 * PIN pad when it has run out (after a few minutes away) or when Lock is pressed. The page stays
 * underneath, so anything half-written is still there after unlocking.
 */
export function LockGuard() {
  const [locked, setLocked] = useState(false);

  const check = useCallback(async () => {
    try {
      const state = await ping();
      if (state === "signed-out") window.location.replace("/login");
      else if (state === "locked") setLocked(true);
    } catch { /* offline: try again on the next beat */ }
  }, []);

  useEffect(() => {
    const beat = window.setInterval(() => { if (document.visibilityState === "visible") check(); }, BEAT_MS);
    const onShow = () => { if (document.visibilityState === "visible") check(); };
    const onLock = () => setLocked(true);
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("pageshow", onShow);
    window.addEventListener(LOCK_EVENT, onLock);
    return () => {
      window.clearInterval(beat);
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener("pageshow", onShow);
      window.removeEventListener(LOCK_EVENT, onLock);
    };
  }, [check]);

  useEffect(() => {
    document.documentElement.classList.toggle("is-locked", locked);
  }, [locked]);

  return (
    <AnimatePresence>
      {locked && (
        <motion.div key="lock" className="pin-cover" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }}>
          <PinLock overlay onUnlocked={() => setLocked(false)} />
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Lock now, from the header. */
export function LockButton() {
  const lock = async () => {
    await fetch("/api/pin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "lock" }) }).catch(() => null);
    window.dispatchEvent(new Event(LOCK_EVENT));
  };
  return (
    <button type="button" className="theme-toggle lock-btn" onClick={lock} aria-label="Lock mumaa" title="Lock">
      <span className="theme-toggle-icon"><LockKeyhole aria-hidden="true" /></span>
      <span className="theme-toggle-label">Lock</span>
    </button>
  );
}
