"use client";

import { AnimatePresence, motion } from "motion/react";
import { Download } from "lucide-react";
import { useEffect, useState } from "react";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

/**
 * Registers the service worker (so the site can be installed as an app) and, where the browser
 * offers it (Chrome on Android and computers), shows an "Install app" button. Once installed, or
 * when already opened as the app, the button stays hidden.
 */
export function AppInstall() {
  const [prompt, setPrompt] = useState<InstallEvent | null>(null);

  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => { /* the site still works without it */ });
    }
    const offer = (e: Event) => {
      e.preventDefault();
      setPrompt(e as InstallEvent);
    };
    const installed = () => setPrompt(null);
    window.addEventListener("beforeinstallprompt", offer);
    window.addEventListener("appinstalled", installed);
    return () => {
      window.removeEventListener("beforeinstallprompt", offer);
      window.removeEventListener("appinstalled", installed);
    };
  }, []);

  const install = async () => {
    if (!prompt) return;
    await prompt.prompt();
    await prompt.userChoice.catch(() => null);
    setPrompt(null);
  };

  return (
    <AnimatePresence>
      {prompt && (
        <motion.button
          type="button"
          className="btn btn-ghost app-install"
          onClick={install}
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.9 }}
          transition={{ duration: 0.25 }}
        >
          <Download aria-hidden="true" />
          <span>Install app</span>
        </motion.button>
      )}
    </AnimatePresence>
  );
}
