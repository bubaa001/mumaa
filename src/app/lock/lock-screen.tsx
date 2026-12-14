"use client";

import { PinLock } from "@/components/pin-lock";

/** Opened full-page when the app starts: once the PIN is right, go where they were heading. */
export function LockScreen({ next }: { next: string }) {
  return <PinLock onUnlocked={() => window.location.replace(next)} />;
}
