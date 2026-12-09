"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ease } from "./motion";

/** A bottom sheet on phones, a centred dialog on larger screens. */
export function Sheet({
  open,
  onClose,
  eyebrow,
  title,
  description,
  children,
}: {
  open: boolean;
  onClose: () => void;
  eyebrow: string;
  title: React.ReactNode;
  description?: string;
  children: React.ReactNode;
}) {
  const reduce = useReducedMotion();
  const titleId = useId();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  // The open/close effect below must depend on `open` alone. Parents pass a
  // fresh onClose on every render (page re-renders on the minute tick and on
  // toasts), and a dependency on it made the effect re-run mid-compose:
  // cleanup called history.back(), which fired a popstate the new listener
  // read as a back button press, closing the sheet and unmounting the form.
  // That is what wiped drafts while they were being written.
  const onCloseRef = useRef(onClose);
  const openRef = useRef(open);
  useEffect(() => {
    onCloseRef.current = onClose;
    openRef.current = open;
  }, [onClose, open]);

  useEffect(() => {
    if (!open) return;
    const close = () => onCloseRef.current();
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && close();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);

    // Push a history entry so the phone back button closes the sheet
    // instead of navigating away (which loses unsaved content). Reuse an
    // entry we already own so a development re-mount cannot stack them.
    if (history.state?.sheet !== true) history.pushState({ sheet: true }, "");
    const onBack = (event: PopStateEvent) => {
      if (event.state?.sheet !== true) close();
    };
    window.addEventListener("popstate", onBack);

    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("popstate", onBack);
      // Drop the entry we pushed if the sheet closes by other means (X button,
      // backdrop tap, Escape). Deferred a microtask so React Strict Mode's
      // development re-mount, which cleans up and re-runs one commit later,
      // does not fire a needless history.back() that closes the sheet.
      queueMicrotask(() => {
        if (openRef.current) return;
        if (history.state?.sheet === true) history.back();
      });
    };
  }, [open]);

  const content = (
    <AnimatePresence>
      {open && (
        <motion.div
          className="sheet-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25 }}
          onMouseDown={(event) => event.target === event.currentTarget && onClose()}
        >
          <motion.div
            className="sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            initial={reduce ? { opacity: 0 } : { y: 60, opacity: 0, scale: 0.98 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={reduce ? { opacity: 0 } : { y: 40, opacity: 0, scale: 0.98 }}
            transition={{ duration: 0.5, ease }}
          >
            <div className="sheet-head">
              <div>
                <span className="eyebrow">{eyebrow}</span>
                <h2 className="display" id={titleId}>{title}</h2>
                {description && <p>{description}</p>}
              </div>
              <button className="icon-btn" type="button" onClick={onClose} aria-label="Close">
                <X aria-hidden="true" />
              </button>
            </div>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  return mounted ? createPortal(content, document.body) : content;
}
