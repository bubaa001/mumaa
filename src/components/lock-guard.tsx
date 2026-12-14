"use client";

import { AnimatePresence, motion } from "motion/react";
import { LockKeyhole } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { PinLock } from "./pin-lock";
import { allowBriefLeave, inCeremony, isMarkedUnlocked, markLocked } from "@/lib/lock-state";

const BEAT_MS = 60_000;
const PICKER_MS = 120_000; // choosing a photo
const NAV_MS = 1_500;      // a full-page move to another mumaa page
const LOCK_EVENT = "mumaa:lock";

/** Ends the server-side "unlocked" pass. Uses a beacon so it still goes out as the app is closing. */
function endPass() {
  const body = JSON.stringify({ action: "lock" });
  try {
    if (navigator.sendBeacon?.("/api/pin", new Blob([body], { type: "application/json" }))) return;
  } catch { /* fall back */ }
  fetch("/api/pin", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(() => null);
}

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
 * Locks mumaa the moment you leave it: switching to another app, going to the home screen, turning
 * the screen off, or closing it. Coming back shows the PIN pad (or the fingerprint prompt) over the
 * page, which stays underneath so anything half-written is still there after unlocking.
 */
export function LockGuard() {
  // A fresh open (nothing remembered for this app session) starts locked.
  const [locked, setLocked] = useState(false);

  const lockNow = useCallback(() => {
    markLocked();
    document.documentElement.classList.add("is-locked");
    endPass();
    setLocked(true);
  }, []);

  const check = useCallback(async () => {
    try {
      const state = await ping();
      if (state === "signed-out") window.location.replace("/login");
      else if (state === "locked") { markLocked(); setLocked(true); }
    } catch { /* offline: try again on the next beat */ }
  }, []);

  useEffect(() => {
    if (!isMarkedUnlocked()) lockNow();
  }, [lockNow]);

  useEffect(() => {
    const beat = window.setInterval(() => { if (document.visibilityState === "visible") check(); }, BEAT_MS);
    let hiddenAt = 0;
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
        // A fingerprint prompt or the photo picker can hide the page for a moment: that isn't leaving.
        if (!inCeremony()) lockNow();
      } else {
        if (hiddenAt && Date.now() - hiddenAt > PICKER_MS) lockNow();
        hiddenAt = 0;
        check();
      }
    };
    const onPageHide = () => { if (!inCeremony()) lockNow(); };
    const onPageShow = (e: PageTransitionEvent) => {
      // Back from the browser's page cache (e.g. reopening the app): never trust the old screen.
      if (e.persisted || !isMarkedUnlocked()) lockNow();
    };
    const onPick = (e: Event) => {
      const t = e.target as HTMLElement | null;
      if (t instanceof HTMLInputElement && t.type === "file") { allowBriefLeave(PICKER_MS); return; }
      const a = t?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (a && !a.target && a.origin === location.origin) allowBriefLeave(NAV_MS);
    };
    const onSubmit = (e: Event) => {
      const f = e.target as HTMLFormElement | null;
      if (f && !/\/api\/auth\/logout/.test(f.action)) allowBriefLeave(NAV_MS);
    };
    const onLock = () => lockNow();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("pageshow", onPageShow);
    document.addEventListener("click", onPick, true);
    document.addEventListener("submit", onSubmit, true);
    window.addEventListener(LOCK_EVENT, onLock);
    return () => {
      document.removeEventListener("submit", onSubmit, true);
      window.clearInterval(beat);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("pageshow", onPageShow);
      document.removeEventListener("click", onPick, true);
      window.removeEventListener(LOCK_EVENT, onLock);
    };
  }, [check, lockNow]);

  useEffect(() => {
    document.documentElement.classList.toggle("is-locked", locked);
  }, [locked]);

  return (
    <AnimatePresence>
      {locked && (
        <motion.div key="lock" className="pin-cover" initial={{ opacity: 1 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }}>
          <PinLock overlay onUnlocked={() => setLocked(false)} />
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Lock now, from the header. */
export function LockButton() {
  const lock = () => window.dispatchEvent(new Event(LOCK_EVENT));
  return (
    <button type="button" className="theme-toggle lock-btn" onClick={lock} aria-label="Lock mumaa" title="Lock">
      <span className="theme-toggle-icon"><LockKeyhole aria-hidden="true" /></span>
      <span className="theme-toggle-label">Lock</span>
    </button>
  );
}
