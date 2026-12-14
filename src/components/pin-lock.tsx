"use client";

import { AnimatePresence, motion, useAnimate, useReducedMotion } from "motion/react";
import { Delete, Fingerprint, LockKeyhole, ScanFace } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { browserSupportsWebAuthn, platformAuthenticatorIsAvailable, startAuthentication, startRegistration } from "@simplewebauthn/browser";
import { duringCeremony, inCeremony, localPasskey, markUnlocked, PASSKEY_DECLINED_KEY, saveLocalPasskey } from "@/lib/lock-state";

type Mode = "loading" | "set" | "confirm" | "enter" | "reset" | "open" | "error" | "offer";
const EASE = [0.16, 1, 0.3, 1] as const;
const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "back"] as const;

const isApple = () => typeof navigator !== "undefined" && /iPhone|iPad|iPod/.test(navigator.userAgent);
const bioWord = () => (isApple() ? "Face ID" : "fingerprint");
const deviceLabel = () => {
  const ua = typeof navigator === "undefined" ? "" : navigator.userAgent;
  return /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android phone" : /Mac/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows computer" : "This device";
};
const DECLINE_DAYS = 30;

const TITLES: Record<Exclude<Mode, "loading" | "open" | "error" | "offer">, (name: string) => { title: React.ReactNode; hint: string }> = {
  set: (n) => ({ title: <>Hi {n}. Choose your <em>PIN.</em></>, hint: "Four numbers only you know. mumaa asks for it whenever it opens, so it stays just for the two of you." }),
  reset: (n) => ({ title: <>Hi {n}. Choose a <em>new</em> PIN.</>, hint: "Four numbers only you know." }),
  confirm: () => ({ title: <>Once <em>more.</em></>, hint: "Type the same four numbers again." }),
  enter: (n) => ({ title: <>Welcome back, <em>{n}.</em></>, hint: "Enter your PIN" }),
};

async function passkeyApi(body: Record<string, unknown>) {
  const res = await fetch("/api/pin/passkey", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { res, data: await res.json().catch(() => ({})) };
}

/** Same rule as the server: no 0000, 1111, 1234, 4321 … */
function tooEasy(pin: string) {
  const d = pin.split("").map(Number);
  return d.every((x) => x === d[0])
    || d.every((x, i) => i === 0 || x === d[i - 1] + 1)
    || d.every((x, i) => i === 0 || x === d[i - 1] - 1);
}

function countdown(until: number, now: number) {
  const s = Math.max(0, Math.ceil((until - now) / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h ? `${h} h ${m} min` : `${m}:${String(sec).padStart(2, "0")}`;
}

/**
 * The app PIN screen, with fingerprint / Face ID where the phone has it. Used full-page at /lock
 * (when the app opens) and as a cover over the current page whenever you come back to the app,
 * so nothing being written is lost.
 */
export function PinLock({ onUnlocked, overlay = false }: { onUnlocked: () => void; overlay?: boolean }) {
  const [mode, setMode] = useState<Mode>("loading");
  const [name, setName] = useState("");
  const [digits, setDigits] = useState("");
  const [first, setFirst] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [lockedUntil, setLockedUntil] = useState<number | null>(null);
  const [asking, setAsking] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  // Fingerprint / Face ID: does the browser support it, does this phone have a sensor, is it on here?
  const [bio, setBio] = useState<{ supported: boolean; platform: boolean; id: string | null }>({ supported: false, platform: false, id: null });
  const autoTried = useRef(false);
  const [dotsRef, animate] = useAnimate();
  const reduce = useReducedMotion();

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/pin", { cache: "no-store" });
      if (res.status === 401) { window.location.replace("/login"); return; }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setName(data.name ?? "");
      if (data.lockedUntil && Date.parse(data.lockedUntil) > Date.now()) setLockedUntil(Date.parse(data.lockedUntil));
      setMode(data.mode);
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "Your PIN can’t be checked right now.");
      setMode("error");
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const supported = browserSupportsWebAuthn();
    setBio({ supported, platform: false, id: supported ? localPasskey() : null });
    if (supported) platformAuthenticatorIsAvailable().then((platform) => setBio((b) => ({ ...b, platform }))).catch(() => {});
  }, []);

  // Before the PIN table exists the site works as it did before: let them straight in.
  useEffect(() => {
    if (mode !== "open") return;
    fetch("/api/pin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "skip" }) })
      .then((r) => { if (r.ok) { markUnlocked(); onUnlocked(); } else load(); })
      .catch(() => setMode("error"));
  }, [mode, onUnlocked, load]);

  useEffect(() => {
    if (!lockedUntil) return;
    const t = window.setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= lockedUntil) { setLockedUntil(null); setError(null); }
    }, 1000);
    return () => window.clearInterval(t);
  }, [lockedUntil]);

  const shake = useCallback(async () => {
    if (reduce || !dotsRef.current) return;
    await animate(dotsRef.current, { x: [0, -14, 12, -9, 6, -3, 0] }, { duration: 0.45, ease: "easeOut" });
  }, [animate, dotsRef, reduce]);

  const succeed = useCallback(async () => {
    markUnlocked();
    setDone(true);
    if (!reduce) await new Promise((r) => setTimeout(r, 520));
    onUnlocked();
  }, [onUnlocked, reduce]);

  /** After a right PIN: once per phone, offer to use the fingerprint next time. */
  const afterPin = useCallback(async () => {
    let declined = 0;
    try { declined = Number(localStorage.getItem(PASSKEY_DECLINED_KEY) ?? 0); } catch { /* ignore */ }
    const recentlyDeclined = Date.now() - declined < DECLINE_DAYS * 864e5;
    if (bio.supported && bio.platform && !bio.id && !recentlyDeclined) {
      const { data } = await passkeyApi({ action: "status" }).catch(() => ({ data: {} as { available?: boolean } }));
      if (data.available) {
        setDigits(""); setError(null); setMode("offer");
        return;
      }
    }
    await succeed();
  }, [bio, succeed]);

  const unlockWithBio = useCallback(async (auto = false) => {
    if (!bio.id) return;
    setBusy(true);
    if (!auto) setError(null);
    try {
      const { res, data } = await passkeyApi({ action: "login-options", id: bio.id });
      if (data.none) { saveLocalPasskey(null); setBio((b) => ({ ...b, id: null })); return; }
      if (!res.ok) throw new Error(data.error);
      const response = await duringCeremony(() => startAuthentication({ optionsJSON: data }));
      const verified = await passkeyApi({ action: "login-verify", response });
      if (verified.res.ok) { await succeed(); return; }
      if (verified.data.forget) { saveLocalPasskey(null); setBio((b) => ({ ...b, id: null })); }
      await shake();
      setError(verified.data.error ?? "That didn’t match. Use your PIN.");
    } catch (e) {
      // Cancelled, or the phone wants a tap first: the PIN pad is right there.
      if (!auto && !(e instanceof Error && e.name === "NotAllowedError")) setError(`${bioWord()[0].toUpperCase()}${bioWord().slice(1)} didn’t work. Use your PIN.`);
    } finally {
      setBusy(false);
    }
  }, [bio.id, shake, succeed]);

  // Coming back to the app: go straight to the fingerprint prompt (once the app is on screen again).
  useEffect(() => {
    if (mode !== "enter" || !bio.id) return;
    const tryNow = () => {
      // Left again while locked: ask with the fingerprint again on the next return.
      if (document.visibilityState === "hidden") { if (!inCeremony()) autoTried.current = false; return; }
      if (autoTried.current) return;
      autoTried.current = true;
      unlockWithBio(true);
    };
    tryNow();
    document.addEventListener("visibilitychange", tryNow);
    return () => document.removeEventListener("visibilitychange", tryNow);
  }, [mode, bio.id, unlockWithBio]);

  const turnOnBio = async () => {
    setBusy(true); setError(null);
    try {
      const { res, data } = await passkeyApi({ action: "register-options" });
      if (!res.ok) throw new Error(data.error);
      const response = await duringCeremony(() => startRegistration({ optionsJSON: data }));
      const saved = await passkeyApi({ action: "register-verify", response, label: deviceLabel() });
      if (!saved.res.ok) throw new Error(saved.data.error);
      saveLocalPasskey(saved.data.id);
      await succeed();
    } catch (e) {
      setError(e instanceof Error && e.name === "NotAllowedError"
        ? "Cancelled. You can turn it on next time."
        : e instanceof Error && e.message ? e.message : "It couldn’t be turned on. Your PIN still works.");
    } finally {
      setBusy(false);
    }
  };

  const notNow = async () => {
    try { localStorage.setItem(PASSKEY_DECLINED_KEY, String(Date.now())); } catch { /* ignore */ }
    await succeed();
  };

  const post = useCallback(async (body: Record<string, string>) => {
    const res = await fetch("/api/pin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return { res, data: await res.json().catch(() => ({})) };
  }, []);

  const submit = useCallback(async (pin: string) => {
    if (mode === "set" || mode === "reset") {
      if (tooEasy(pin)) {
        await shake();
        setDigits("");
        setError("That one is too easy to guess, like 1234 or 0000. Try another.");
        return;
      }
      setFirst(pin); setDigits(""); setError(null); setMode("confirm");
      return;
    }
    setBusy(true);
    try {
      if (mode === "confirm") {
        const { res, data } = await post({ action: "set", pin: first, confirm: pin });
        if (res.ok) return void (await afterPin());
        await shake();
        setError(data.error ?? "That didn’t work. Try again.");
        setFirst(""); setDigits("");
        setMode(data.error?.includes("already") ? "enter" : "set");
        return;
      }
      if (mode === "enter") {
        const { res, data } = await post({ action: "unlock", pin });
        if (res.ok) return void (await afterPin());
        await shake();
        setDigits("");
        if (data.mode === "set") { setMode("set"); setError(null); return; }
        if (data.lockedUntil && Date.parse(data.lockedUntil) > Date.now()) {
          setLockedUntil(Date.parse(data.lockedUntil));
          setError("Too many wrong tries.");
        } else {
          setError(typeof data.triesLeft === "number" && data.triesLeft <= 3
            ? `That’s not your PIN. ${data.triesLeft} ${data.triesLeft === 1 ? "try" : "tries"} left before a wait.`
            : data.error ?? "That’s not your PIN.");
        }
      }
    } finally {
      setBusy(false);
    }
  }, [mode, first, post, shake, afterPin]);

  const press = useCallback((key: string) => {
    if (busy || done || lockedUntil || !["set", "reset", "confirm", "enter"].includes(mode)) return;
    if (key === "back") { setDigits((d) => d.slice(0, -1)); return; }
    setDigits((d) => {
      if (d.length >= 4) return d;
      const next = d + key;
      if (next.length === 4) window.setTimeout(() => submit(next), 120);
      return next;
    });
  }, [busy, done, lockedUntil, mode, submit]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (/^\d$/.test(e.key)) { e.preventDefault(); press(e.key); }
      else if (e.key === "Backspace") { e.preventDefault(); press("back"); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [press]);

  const forgot = async () => {
    const { data } = await post({ action: "forgot" });
    window.location.assign(data.next ?? "/login");
  };

  const copy = mode === "set" || mode === "reset" || mode === "confirm" || mode === "enter" ? TITLES[mode](name) : null;
  const disabled = busy || done || Boolean(lockedUntil) || !copy;
  const showBio = mode === "enter" && Boolean(bio.id);
  const BioIcon = isApple() ? ScanFace : Fingerprint;

  return (
    <div className={`pin${overlay ? " pin-overlay" : ""}`} role="dialog" aria-modal="true" aria-label="mumaa is locked">
      <motion.div
        className="pin-card"
        initial={{ opacity: 0, y: 16, scale: 0.985 }}
        animate={done ? { opacity: 0, y: -10, scale: 1.03 } : { opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: done ? 0.45 : 0.6, ease: EASE, delay: done ? 0.12 : 0 }}
      >
        <div className="pin-mark" aria-hidden="true">
          <LockKeyhole />
        </div>
        <span className="pin-wordmark">mumaa<b>.</b></span>

        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={mode}
            className="pin-copy"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.3, ease: EASE }}
          >
            {mode === "offer" ? (
              <>
                <h1>Open it with your <em>{bioWord()}</em>?</h1>
                <p>Next time, just use your {bioWord()} on this {deviceLabel() === "This device" ? "device" : deviceLabel()}. Your PIN still works too.</p>
              </>
            ) : (
              <>
                <h1>{copy ? copy.title : mode === "error" ? "Can’t check your PIN" : " "}</h1>
                <p>{copy ? copy.hint : mode === "error" ? "" : " "}</p>
              </>
            )}
          </motion.div>
        </AnimatePresence>

        <div ref={dotsRef} className={`pin-dots${done ? " ok" : ""}${mode === "offer" ? " gone" : ""}`} role="status" aria-label={`${digits.length} of 4 numbers entered`}>
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className="pin-dot">
              <motion.span
                className="pin-dot-fill"
                initial={false}
                animate={{ scale: i < digits.length || done ? 1 : 0, opacity: i < digits.length || done ? 1 : 0 }}
                transition={{ type: "spring", stiffness: 520, damping: 26, delay: done ? i * 0.05 : 0 }}
              />
            </span>
          ))}
        </div>

        <p className="pin-error" aria-live="assertive">
          {lockedUntil ? `Too many wrong tries. Try again in ${countdown(lockedUntil, now)}.` : error ?? " "}
        </p>

        {mode === "offer" ? (
          <div className="pin-offer">
            <motion.div className="pin-offer-icon" aria-hidden="true"
              initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 260, damping: 20 }}>
              <BioIcon />
            </motion.div>
            <button type="button" className="btn btn-primary" disabled={busy || done} onClick={turnOnBio}>
              {busy ? "Waiting for your phone…" : `Turn on ${bioWord()}`}
            </button>
            <button type="button" className="pin-link" disabled={busy || done} onClick={notNow}>Not now</button>
          </div>
        ) : mode === "error" ? (
          <button type="button" className="btn btn-primary" onClick={() => { setError(null); setMode("loading"); load(); }}>Try again</button>
        ) : (
          <div className="pin-pad" aria-disabled={disabled}>
            {KEYS.map((k, i) =>
              k === "" ? (
                showBio ? (
                  <motion.button key={i} type="button" className="pin-key bio" aria-label={`Unlock with ${bioWord()}`}
                    disabled={busy || done} onClick={() => unlockWithBio(false)}
                    whileTap={{ scale: 0.9 }} transition={{ type: "spring", stiffness: 600, damping: 30 }}>
                    <BioIcon aria-hidden="true" />
                  </motion.button>
                ) : <span key={i} />
              ) : (
                <motion.button
                  key={i}
                  type="button"
                  className={`pin-key${k === "back" ? " back" : ""}`}
                  aria-label={k === "back" ? "Delete" : k}
                  disabled={disabled || (k === "back" && !digits.length)}
                  onClick={() => press(k)}
                  whileTap={disabled ? undefined : { scale: 0.9 }}
                  transition={{ type: "spring", stiffness: 600, damping: 30 }}
                >
                  {k === "back" ? <Delete aria-hidden="true" /> : k}
                </motion.button>
              ),
            )}
          </div>
        )}

        <AnimatePresence initial={false}>
          {asking && (
            <motion.div className="pin-forgot" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.3, ease: EASE }}>
              <div className="pin-forgot-in">
                <p>To choose a new PIN, sign in again with <strong>your own Google email</strong>. Only your email can reset your PIN.</p>
                <div>
                  <button type="button" className="btn btn-primary" onClick={forgot}>Continue with Google</button>
                  <button type="button" className="pin-link" onClick={() => setAsking(false)}>Cancel</button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="pin-foot">
          {(mode === "enter" || mode === "error") && !asking && (
            <button type="button" className="pin-link" onClick={() => setAsking(true)}>Forgot PIN?</button>
          )}
          {mode === "confirm" && (
            <button type="button" className="pin-link" onClick={() => { setFirst(""); setDigits(""); setError(null); setMode("set"); }}>Start over</button>
          )}
          <form action="/api/auth/logout" method="post">
            <button type="submit" className="pin-link">Not {name || "you"}? Leave</button>
          </form>
        </div>
      </motion.div>
    </div>
  );
}
