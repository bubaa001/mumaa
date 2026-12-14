"use client";

import { AnimatePresence, motion, useMotionValueEvent, useScroll } from "motion/react";
import { BookOpen, ChartCandlestick, Goal, HandHeart, Heart, Hourglass, House, Images, Lightbulb, Sprout } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ToastProvider } from "./toast";
import { ThemeToggle } from "./theme-toggle";
import { AppInstall } from "./app-install";
import { LockButton, LockGuard } from "./lock-guard";

type Section = { label: string; short?: string; href: string; icon: typeof House };
type Group = { id: string; label: string; icon: typeof House; about?: string; sections: Section[] };

/**
 * Four places instead of eight: what we keep (Us), who we're becoming (Grow), and the money (Trading).
 * Inside a group a small bar switches between its sections, and each group remembers the last one used.
 */
const groups: Group[] = [
  { id: "home", label: "Home", icon: House, sections: [{ label: "Home", href: "/home", icon: House }] },
  {
    id: "us", label: "Us", icon: Heart, about: "What we keep",
    sections: [
      { label: "Memories", href: "/memories", icon: Images },
      { label: "Diary", href: "/diary", icon: BookOpen },
      { label: "Letters & capsules", short: "Letters", href: "/time-capsules", icon: Hourglass },
    ],
  },
  {
    id: "grow", label: "Grow", icon: Sprout, about: "Who we’re becoming",
    sections: [
      { label: "Goals", href: "/goals", icon: Goal },
      { label: "Prayers", href: "/prayers", icon: HandHeart },
      { label: "Ideas", href: "/ideas", icon: Lightbulb },
    ],
  },
  { id: "trading", label: "Trading", icon: ChartCandlestick, sections: [{ label: "Trading", href: "/trading", icon: ChartCandlestick }] },
];

const LAST_KEY = "mumaa.nav.last.v1";

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

function groupOf(pathname: string) {
  return groups.find((g) => g.sections.some((s) => isActive(pathname, s.href))) ?? null;
}

export function MummaaShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  // The tapped place lights up immediately, before the new page has arrived.
  const [pending, setPending] = useState<string | null>(null);
  useEffect(() => setPending(null), [pathname]);
  const current = pending ?? pathname;
  const activeGroup = groupOf(current);

  // Each group opens on the section last used in it.
  const [last, setLast] = useState<Record<string, string>>({});
  useEffect(() => {
    try { setLast(JSON.parse(localStorage.getItem(LAST_KEY) ?? "{}")); } catch { /* ignore */ }
  }, []);
  useEffect(() => {
    const g = groupOf(pathname);
    if (!g || g.sections.length < 2) return;
    const s = g.sections.find((x) => isActive(pathname, x.href));
    if (!s) return;
    setLast((prev) => {
      if (prev[g.id] === s.href) return prev;
      const next = { ...prev, [g.id]: s.href };
      try { localStorage.setItem(LAST_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  }, [pathname]);
  const hrefFor = (g: Group) => last[g.id] && g.sections.some((s) => s.href === last[g.id]) ? last[g.id] : g.sections[0].href;

  const go = (href: string) => () => {
    if (!isActive(pathname, href)) setPending(href);
  };
  const { scrollY } = useScroll();
  const [scrolled, setScrolled] = useState(false);
  useMotionValueEvent(scrollY, "change", (value) => setScrolled(value > 8));

  return (
    <div className="app">
      <header className="app-header" data-scrolled={scrolled}>
        <div className="app-header-inner">
          <Link className="wordmark" href="/home">mumaa<b>.</b></Link>
          <nav className="app-nav" aria-label="Primary">
            {groups.map((g) => {
              const active = activeGroup?.id === g.id;
              const href = hrefFor(g);
              return (
                <Link aria-current={active ? "page" : undefined} href={href} key={g.id} onClick={go(href)}>
                  {active && (
                    <motion.span
                      className="app-nav-pill"
                      layoutId="nav-pill"
                      transition={{ type: "spring", stiffness: 420, damping: 34 }}
                    />
                  )}
                  <span>{g.label}</span>
                </Link>
              );
            })}
          </nav>
          <div className="app-header-actions">
            <AppInstall />
            <ThemeToggle />
            <LockButton />
            <form action="/api/auth/logout" method="post">
              <button className="btn btn-ghost leave-btn" type="submit">Leave</button>
            </form>
          </div>
        </div>
      </header>

      <div className="nav-progress" data-active={pending !== null} aria-hidden="true" />

      <AnimatePresence initial={false} mode="popLayout">
        {activeGroup && activeGroup.sections.length > 1 && (
          <motion.nav
            key={activeGroup.id}
            className="subnav"
            aria-label={activeGroup.label}
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
          >
            <div className="subnav-inner">
              <span className="subnav-group">
                <b>{activeGroup.label}</b>
                {activeGroup.about && <span>{activeGroup.about}</span>}
              </span>
              <div className="subnav-items">
                {activeGroup.sections.map((s) => {
                  const active = isActive(current, s.href);
                  const Icon = s.icon;
                  return (
                    <Link key={s.href} href={s.href} onClick={go(s.href)} aria-current={active ? "page" : undefined}>
                      {active && (
                        <motion.span className="subnav-pill" layoutId={`subnav-pill-${activeGroup.id}`}
                          transition={{ type: "spring", stiffness: 420, damping: 34 }} />
                      )}
                      <Icon aria-hidden="true" />
                      {s.short ? (
                        <><span className="subnav-long">{s.label}</span><span className="subnav-short">{s.short}</span></>
                      ) : <span>{s.label}</span>}
                    </Link>
                  );
                })}
              </div>
            </div>
          </motion.nav>
        )}
      </AnimatePresence>

      <ToastProvider>
        <main className="app-main page-enter" key={pathname}>
          {children}
        </main>
      </ToastProvider>

      <nav className="tabbar" aria-label="Sections">
        {groups.map((g) => {
          const active = activeGroup?.id === g.id;
          const Icon = g.icon;
          const href = hrefFor(g);
          return (
            <Link aria-current={active ? "page" : undefined} href={href} key={g.id} onClick={go(href)}>
              {active && (
                <motion.span
                  className="tabbar-pill"
                  layoutId="tab-pill"
                  transition={{ type: "spring", stiffness: 420, damping: 34 }}
                />
              )}
              <Icon aria-hidden="true" />
              <span>{g.label}</span>
            </Link>
          );
        })}
      </nav>

      <LockGuard />
    </div>
  );
}

export function PageHead({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow: string;
  title: React.ReactNode;
  description?: string;
  children?: React.ReactNode;
}) {
  const delay = (seconds: number) => ({ "--d": `${seconds}s` }) as React.CSSProperties;
  return (
    <header className="page-head">
      <div>
        <span className="eyebrow enter" style={delay(0.05)}>{eyebrow}</span>
        <h1 className="display enter" style={delay(0.12)}>{title}</h1>
        {description && <p className="enter" style={delay(0.2)}>{description}</p>}
      </div>
      {children && <div className="page-head-side enter" style={delay(0.28)}>{children}</div>}
    </header>
  );
}
