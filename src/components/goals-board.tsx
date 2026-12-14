"use client";

import { AnimatePresence, motion, MotionConfig } from "motion/react";
import { ArrowRight, BookOpenText, Check, ChevronLeft, ChevronRight, Flame, ListChecks, Plus, Trash2, Undo2, Users, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Goal, GoalPatch, Horizon, Step } from "@/lib/goals";
import { FROG, quoteOfTheDay, ROHN_RULES, TRACY_STEPS } from "@/lib/goal-method";
import { addDays, dayKey, keyFor, periodDates, periodName, startOfDay, timeLeft, weekStart } from "@/lib/goal-periods";
import { PageHead } from "./mumaa-shell";
import { useToast } from "./toast";

const EASE = [0.16, 1, 0.3, 1] as const;
const VIEW_KEY = "mumaa.goals.view.v1";

const HORIZONS: { id: Horizon; empty: string; hint: string; placeholder: string }[] = [
  {
    id: "day",
    empty: "Today isn’t on paper yet.",
    hint: "Write the few things that would make it a good day, then mark the frog — the one to do first.",
    placeholder: "I finish the report before lunch",
  },
  {
    id: "week",
    empty: "What would make this a great week?",
    hint: "Three to five goals is plenty. Give each one a reason.",
    placeholder: "I train three times this week",
  },
  {
    id: "month",
    empty: "Decide what this month is for.",
    hint: "The big ones. Break each into steps, then let the weeks and days carry them.",
    placeholder: "I read two books this month",
  },
];

type Api = <T>(method: "POST" | "PATCH" | "DELETE", body?: unknown, id?: string) => Promise<T>;

const api: Api = async (method, body, id) => {
  const res = await fetch(`/api/goals${id ? `?id=${id}` : ""}`, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? "Something went wrong.");
  return data as never;
};

/** Days in a row, ending today (or yesterday, so the streak survives until tonight), with a goal finished. */
function streak(goals: Goal[], me: string, now: Date) {
  const days = new Set(
    goals.filter((g) => g.doneAt && (g.doneBy === me || g.authorEmail === me)).map((g) => dayKey(new Date(g.doneAt!))),
  );
  let d = startOfDay(now);
  if (!days.has(dayKey(d))) d = addDays(d, -1);
  let n = 0;
  while (days.has(dayKey(d))) { n++; d = addDays(d, -1); }
  return { n, today: days.has(dayKey(now)) };
}

const order = (a: Goal, b: Goal) =>
  Number(Boolean(a.doneAt)) - Number(Boolean(b.doneAt)) || Number(b.frog) - Number(a.frog) || a.createdAt.localeCompare(b.createdAt);

export function GoalsBoard({ initial, error, me }: { initial: Goal[]; error: string | null; me: string }) {
  const [mounted, setMounted] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [cursor, setCursor] = useState(() => startOfDay(new Date()));
  const [goals, setGoals] = useState(initial);
  const [view, setView] = useState<"mine" | "both">("mine");
  const toast = useToast();

  useEffect(() => {
    setMounted(true);
    const fresh = new Date();
    setNow(fresh);
    setCursor(startOfDay(fresh));
    try { if (localStorage.getItem(VIEW_KEY) === "both") setView("both"); } catch { /* ignore */ }
    const t = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(t);
  }, []);

  const chooseView = (v: "mine" | "both") => {
    setView(v);
    try { localStorage.setItem(VIEW_KEY, v); } catch { /* ignore */ }
  };

  const visible = useMemo(
    () => goals.filter((g) => view === "both" || g.authorEmail === me || g.shared),
    [goals, view, me],
  );

  // Optimistic changes: show at once, put back if the server says no.
  const change = useCallback(async (goal: Goal, patch: GoalPatch, optimistic: Partial<Goal>) => {
    setGoals((all) => all.map((g) => {
      if (g.id === goal.id) return { ...g, ...optimistic };
      // One frog per person per day.
      if (optimistic.frog && g.frog && g.authorEmail === goal.authorEmail && g.horizon === goal.horizon && g.period === goal.period) return { ...g, frog: false };
      return g;
    }));
    try {
      const { goal: saved } = await api<{ goal: Goal }>("PATCH", { id: goal.id, patch });
      setGoals((all) => all.map((g) => (g.id === saved.id ? saved : g)));
      return true;
    } catch (e) {
      setGoals((all) => all.map((g) => (g.id === goal.id ? goal : g)));
      toast(e instanceof Error ? e.message : "That didn’t save.");
      return false;
    }
  }, [toast]);

  const add = useCallback(async (input: { horizon: Horizon; period: string; body: string; why: string; shared: boolean }) => {
    try {
      const { goal } = await api<{ goal: Goal }>("POST", input);
      setGoals((all) => [...all, goal]);
      return true;
    } catch (e) {
      toast(e instanceof Error ? e.message : "That didn’t save.");
      return false;
    }
  }, [toast]);

  const remove = useCallback(async (goal: Goal) => {
    setGoals((all) => all.filter((g) => g.id !== goal.id));
    try {
      await api("DELETE", undefined, goal.id);
      toast("Let go");
    } catch (e) {
      setGoals((all) => [...all, goal]);
      toast(e instanceof Error ? e.message : "That couldn’t be removed.");
    }
  }, [toast]);

  const s = streak(goals, me, now);
  const quote = quoteOfTheDay(now);
  const isToday = dayKey(cursor) === dayKey(now);

  return (
    <MotionConfig reducedMotion="user">
      <PageHead
        eyebrow="Goals"
        title={<>Finish it on <em>paper</em> first.</>}
        description="Goals for the day, the week and the month, the Jim Rohn and Brian Tracy way: written down, with a reason, a deadline, and the frog first."
      >
        <div className="gl-head-side">
          <div className={`gl-streak${s.n ? " on" : ""}`} title="Brian Tracy: do something every day toward your goals">
            <Flame aria-hidden="true" />
            <span>{!mounted ? " " : s.n ? `${s.n}-day streak${s.today ? "" : " · keep it today"}` : "Finish a goal to start a streak"}</span>
          </div>
          <div className="gl-seg" role="group" aria-label="Whose goals">
            {(["mine", "both"] as const).map((v) => (
              <button key={v} type="button" aria-pressed={view === v} onClick={() => chooseView(v)}>
                {view === v && <motion.span layoutId="gl-seg-pill" className="gl-seg-pill" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
                <span>{v === "mine" ? "Mine" : "Both of us"}</span>
              </button>
            ))}
          </div>
        </div>
      </PageHead>

      {error && (
        <div className="gl-setup" role="alert">
          <strong>Goals aren’t switched on yet.</strong>
          <span>{error}</span>
        </div>
      )}

      {mounted && (
        <motion.figure className="gl-quote" key={quote.text} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: EASE }}>
          <blockquote>“{quote.text}”</blockquote>
          <figcaption>— {quote.by}</figcaption>
        </motion.figure>
      )}

      {mounted && <Nudge goals={visible} me={me} now={now} cursor={cursor} go={setCursor} />}

      <div className="gl-datebar">
        <button type="button" className="icon-btn gl-step" aria-label="Previous day" onClick={() => setCursor((c) => addDays(c, -1))}>
          <ChevronLeft aria-hidden="true" />
        </button>
        <div className="gl-date" aria-live="polite">
          <strong>{mounted ? periodName("day", cursor, now) : " "}</strong>
          <span>{mounted ? periodDates("day", cursor) : " "}</span>
        </div>
        <button type="button" className="icon-btn gl-step" aria-label="Next day" onClick={() => setCursor((c) => addDays(c, 1))}>
          <ChevronRight aria-hidden="true" />
        </button>
        {mounted && !isToday && (
          <button type="button" className="btn btn-ghost gl-today" onClick={() => setCursor(startOfDay(new Date()))}>
            <Undo2 aria-hidden="true" /> Today
          </button>
        )}
      </div>

      {!mounted ? (
        <div className="gl-grid" aria-busy="true">
          {HORIZONS.map((h) => <div key={h.id} className={`gl-card gl-${h.id} gl-skel`} />)}
        </div>
      ) : (
        <div className="gl-grid">
          {HORIZONS.map((h) => (
            <HorizonCard
              key={h.id}
              meta={h}
              cursor={cursor}
              now={now}
              me={me}
              view={view}
              goals={visible}
              disabled={Boolean(error)}
              onAdd={add}
              onChange={change}
              onRemove={remove}
            />
          ))}
        </div>
      )}

      <Method />
    </MotionConfig>
  );
}

/** Jim Rohn: finish the day (week, month) on paper before it starts. One gentle nudge at a time. */
function Nudge({ goals, me, now, cursor, go }: { goals: Goal[]; me: string; now: Date; cursor: Date; go: (d: Date) => void }) {
  const mineIn = (h: Horizon, d: Date) => goals.some((g) => g.horizon === h && g.period === keyFor(h, d) && (g.authorEmail === me || g.shared));
  if (dayKey(cursor) !== dayKey(now)) return null;
  const tomorrow = addDays(startOfDay(now), 1);
  const nextMonday = addDays(weekStart(now), 7);
  const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const daysLeftInMonth = Math.round((nextMonth.getTime() - startOfDay(now).getTime()) / 864e5);

  let nudge: { text: string; action: string; to: Date } | null = null;
  if (now.getHours() >= 17 && !mineIn("day", tomorrow)) {
    nudge = { text: "Finish tomorrow on paper tonight, and it starts already won.", action: "Plan tomorrow", to: tomorrow };
  } else if ((now.getDay() === 0 || (now.getDay() === 6 && now.getHours() >= 17)) && !mineIn("week", nextMonday)) {
    nudge = { text: "Don’t start the week until it’s finished on paper.", action: "Plan next week", to: nextMonday };
  } else if (daysLeftInMonth <= 3 && !mineIn("month", nextMonth)) {
    nudge = { text: "A new month is close. Decide what it’s for before it begins.", action: "Plan next month", to: nextMonth };
  }
  if (!nudge) return null;
  return (
    <motion.div className="gl-nudge" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: EASE, delay: 0.15 }}>
      <BookOpenText aria-hidden="true" />
      <p>{nudge.text} <span>— after Jim Rohn</span></p>
      <button type="button" className="btn btn-primary" onClick={() => go(startOfDay(nudge.to))}>
        {nudge.action} <ArrowRight aria-hidden="true" />
      </button>
    </motion.div>
  );
}

function Ring({ done, total }: { done: number; total: number }) {
  const r = 17;
  const c = 2 * Math.PI * r;
  const p = total ? done / total : 0;
  return (
    <div className={`gl-ring${total && done === total ? " full" : ""}`} aria-label={`${done} of ${total} done`} role="img">
      <svg viewBox="0 0 40 40" aria-hidden="true">
        <circle cx="20" cy="20" r={r} className="gl-ring-track" />
        <motion.circle
          cx="20" cy="20" r={r} className="gl-ring-fill"
          strokeDasharray={c}
          initial={false}
          animate={{ strokeDashoffset: c * (1 - p) }}
          transition={{ type: "spring", stiffness: 120, damping: 20 }}
        />
      </svg>
      <span>{done}/{total}</span>
    </div>
  );
}

type CardProps = {
  meta: (typeof HORIZONS)[number];
  cursor: Date;
  now: Date;
  me: string;
  view: "mine" | "both";
  goals: Goal[];
  disabled: boolean;
  onAdd: (input: { horizon: Horizon; period: string; body: string; why: string; shared: boolean }) => Promise<boolean>;
  onChange: (goal: Goal, patch: GoalPatch, optimistic: Partial<Goal>) => Promise<boolean>;
  onRemove: (goal: Goal) => void;
};

function HorizonCard({ meta, cursor, now, me, view, goals, disabled, onAdd, onChange, onRemove }: CardProps) {
  const h = meta.id;
  const period = keyFor(h, cursor);
  const current = period === keyFor(h, now);
  const list = goals.filter((g) => g.horizon === h && g.period === period).sort(order);
  const done = list.filter((g) => g.doneAt).length;
  const left = timeLeft(h, cursor, now);
  // Jim Rohn: review, and carry forward what still matters. Only offered on the current period.
  const leftover = current
    ? goals.filter((g) => g.horizon === h && !g.doneAt && g.period < period && (g.authorEmail === me || g.shared))
    : [];
  const name = periodName(h, cursor, now);
  const nextName = h === "day" ? "today" : h === "week" ? "this week" : "this month";
  const allDone = list.length > 0 && done === list.length;

  return (
    <section className={`gl-card gl-${h}${allDone ? " gl-all" : ""}`} aria-label={`${name} goals`}>
      <header className="gl-card-head">
        <div>
          <span className="gl-kicker">{h === "day" ? "The day" : h === "week" ? "The week" : "The month"}</span>
          <h2>{name}</h2>
          <p>{periodDates(h, cursor)}{left && <span className={`gl-left${left === "Over" ? " over" : ""}`}>{left}</span>}</p>
        </div>
        <Ring done={done} total={list.length} />
      </header>

      <AnimatePresence initial={false}>
        {leftover.length > 0 && (
          <motion.div className="gl-carry" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.35, ease: EASE }}>
            <div className="gl-carry-in">
              <p><strong>{leftover.length} unfinished</strong> from before. Carry forward what still matters, let go of the rest.</p>
              <ul>
                {leftover.slice(0, 5).map((g) => (
                  <li key={g.id}>
                    <span>{g.body}</span>
                    <button type="button" className="gl-mini" onClick={() => onChange(g, { period }, { period, frog: false })}>Carry</button>
                    <button type="button" className="gl-mini ghost" onClick={() => onRemove(g)}>Let go</button>
                  </li>
                ))}
              </ul>
              {leftover.length > 1 && (
                <button type="button" className="gl-mini all" onClick={() => leftover.forEach((g) => onChange(g, { period }, { period, frog: false }))}>
                  Carry all {leftover.length} to {nextName}
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {list.length === 0 ? (
        <div className="gl-empty">
          <strong>{meta.empty}</strong>
          <span>{meta.hint}</span>
        </div>
      ) : (
        <motion.ul className="gl-list" layout>
          <AnimatePresence initial={false}>
            {list.map((g) => (
              <GoalItem key={g.id} goal={g} me={me} view={view} onChange={onChange} onRemove={onRemove} />
            ))}
          </AnimatePresence>
        </motion.ul>
      )}

      <AnimatePresence>
        {allDone && (
          <motion.p className="gl-alldone" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.5, ease: EASE }}>
            <Check aria-hidden="true" /> All done. That’s discipline — the bridge between goals and accomplishment.
          </motion.p>
        )}
      </AnimatePresence>

      <Composer horizon={h} period={period} placeholder={meta.placeholder} disabled={disabled} onAdd={onAdd} />
    </section>
  );
}

function Frog() {
  // A small frog for Brian Tracy's "eat that frog".
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="gl-frog-icon">
      <circle cx="7.5" cy="7.5" r="3.2" />
      <circle cx="16.5" cy="7.5" r="3.2" />
      <path d="M3.5 13.5c0-3 3.8-4.6 8.5-4.6s8.5 1.6 8.5 4.6c0 3.6-3.8 6-8.5 6s-8.5-2.4-8.5-6Z" />
      <circle cx="7.5" cy="7.3" r="1.1" className="eye" />
      <circle cx="16.5" cy="7.3" r="1.1" className="eye" />
      <path d="M8.5 14.6c1 .9 2.2 1.3 3.5 1.3s2.5-.4 3.5-1.3" className="smile" />
    </svg>
  );
}

function GoalItem({ goal, me, view, onChange, onRemove }: {
  goal: Goal; me: string; view: "mine" | "both";
  onChange: CardProps["onChange"]; onRemove: (goal: Goal) => void;
}) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [body, setBody] = useState(goal.body);
  const [why, setWhy] = useState(goal.why);
  const [step, setStep] = useState("");
  useEffect(() => { setBody(goal.body); setWhy(goal.why); }, [goal.body, goal.why]);

  const mine = goal.authorEmail === me;
  const canEdit = mine || goal.shared;
  const done = Boolean(goal.doneAt);
  const stepsDone = goal.steps.filter((s) => s.done).length;

  const toggle = () => canEdit && onChange(goal, { done: !done }, { doneAt: done ? null : new Date().toISOString(), doneBy: done ? null : me });
  const saveText = () => {
    const b = body.trim();
    const w = why.trim();
    if (!b) { setBody(goal.body); return; }
    const patch: GoalPatch = {};
    if (b !== goal.body) patch.body = b;
    if (w !== goal.why) patch.why = w;
    if (Object.keys(patch).length) onChange(goal, patch, patch as Partial<Goal>);
  };
  const setSteps = (steps: Step[]) => onChange(goal, { steps }, { steps });
  const addStep = (e: React.FormEvent) => {
    e.preventDefault();
    const t = step.trim();
    if (!t) return;
    setSteps([...goal.steps, { t, done: false }]);
    setStep("");
  };

  return (
    <motion.li
      layout
      className={`gl-item${done ? " done" : ""}${goal.frog ? " frog" : ""}${open ? " open" : ""}`}
      initial={{ opacity: 0, y: 10, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, x: -16, transition: { duration: 0.2 } }}
      transition={{ duration: 0.45, ease: EASE }}
    >
      {goal.frog && !done && <span className="gl-frog-tag"><Frog /> Eat this frog first</span>}
      <div className="gl-row">
        <button type="button" className="gl-check" aria-pressed={done} disabled={!canEdit}
          aria-label={done ? `Mark “${goal.body}” not done` : `Mark “${goal.body}” done`} onClick={toggle}>
          <motion.svg viewBox="0 0 24 24" aria-hidden="true">
            <motion.path d="M6 12.5l4 4 8-9" initial={false} animate={{ pathLength: done ? 1 : 0 }} transition={{ duration: 0.35, ease: EASE }} />
          </motion.svg>
        </button>
        <button type="button" className="gl-text" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          <span className="gl-body">{goal.body}</span>
          {goal.why && <span className="gl-why">because {goal.why.replace(/^because\s+/i, "")}</span>}
          <span className="gl-meta">
            {goal.shared && <span className="gl-chip"><Users aria-hidden="true" /> Ours</span>}
            {(view === "both" || goal.shared) && !mine && <span className="gl-chip">{goal.authorName}</span>}
            {goal.steps.length > 0 && <span className="gl-chip"><ListChecks aria-hidden="true" /> {stepsDone}/{goal.steps.length} steps</span>}
          </span>
        </button>
      </div>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div className="gl-detail" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.35, ease: EASE }}>
            <div className="gl-detail-in">
              {canEdit ? (
                <>
                  <label className="gl-field">
                    <span>The goal</span>
                    <input value={body} maxLength={280} onChange={(e) => setBody(e.target.value)} onBlur={saveText} />
                  </label>
                  <label className="gl-field">
                    <span>Why it matters</span>
                    <input value={why} maxLength={500} placeholder="Reasons come first" onChange={(e) => setWhy(e.target.value)} onBlur={saveText} />
                  </label>
                </>
              ) : (
                <p className="gl-readonly">{goal.authorName}’s goal. You can cheer it on; only {goal.authorName} can change it.</p>
              )}

              <div className="gl-steps">
                <span className="gl-steps-label">Steps <em>— list everything it takes, then put it in order</em></span>
                <ul>
                  {goal.steps.map((s, i) => (
                    <li key={i} className={s.done ? "done" : undefined}>
                      <button type="button" className="gl-step-check" aria-pressed={s.done} disabled={!canEdit}
                        onClick={() => setSteps(goal.steps.map((x, j) => (j === i ? { ...x, done: !x.done } : x)))}>
                        {s.done && <Check aria-hidden="true" />}
                      </button>
                      <span>{s.t}</span>
                      {canEdit && (
                        <button type="button" className="gl-x" aria-label={`Remove step ${s.t}`} onClick={() => setSteps(goal.steps.filter((_, j) => j !== i))}>
                          <X aria-hidden="true" />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
                {canEdit && goal.steps.length < 12 && (
                  <form onSubmit={addStep} className="gl-step-add">
                    <input value={step} maxLength={140} placeholder="Add a step" onChange={(e) => setStep(e.target.value)} />
                    <button type="submit" className="gl-mini" disabled={!step.trim()}>Add</button>
                  </form>
                )}
              </div>

              {canEdit && (
                <div className="gl-actions">
                  {goal.horizon === "day" && !done && mine && (
                    <button type="button" className={`gl-mini${goal.frog ? " on" : ""}`} onClick={() => onChange(goal, { frog: !goal.frog }, { frog: !goal.frog })}>
                      <Frog /> {goal.frog ? "The frog" : "Make it the frog"}
                    </button>
                  )}
                  {mine && (
                    <button type="button" className={`gl-mini${goal.shared ? " on" : ""}`} onClick={() => onChange(goal, { shared: !goal.shared }, { shared: !goal.shared })}>
                      <Users aria-hidden="true" /> {goal.shared ? "Ours" : "Make it ours"}
                    </button>
                  )}
                  <span className="gl-spacer" />
                  {confirm ? (
                    <span className="gl-confirm">
                      Let it go?
                      <button type="button" className="gl-mini danger" onClick={() => onRemove(goal)}>Yes, remove</button>
                      <button type="button" className="gl-mini ghost" onClick={() => setConfirm(false)}>Keep</button>
                    </span>
                  ) : (
                    <button type="button" className="gl-mini ghost" onClick={() => setConfirm(true)}>
                      <Trash2 aria-hidden="true" /> Remove
                    </button>
                  )}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.li>
  );
}

function Composer({ horizon, period, placeholder, disabled, onAdd }: {
  horizon: Horizon; period: string; placeholder: string; disabled: boolean; onAdd: CardProps["onAdd"];
}) {
  const [body, setBody] = useState("");
  const [why, setWhy] = useState("");
  const [shared, setShared] = useState(false);
  const [busy, setBusy] = useState(false);
  const [focus, setFocus] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const expanded = focus || body.length > 0;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim() || busy) return;
    setBusy(true);
    const ok = await onAdd({ horizon, period, body: body.trim(), why: why.trim(), shared });
    setBusy(false);
    if (ok) {
      setBody(""); setWhy(""); setShared(false);
      input.current?.focus();
    }
  };

  return (
    <form className={`gl-composer${expanded ? " open" : ""}`} onSubmit={submit}
      onFocus={() => setFocus(true)}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setFocus(false); }}>
      <div className="gl-composer-row">
        <Plus aria-hidden="true" />
        <input ref={input} value={body} maxLength={280} disabled={disabled}
          aria-label={`New goal for ${horizon === "day" ? "the day" : `the ${horizon}`}`}
          placeholder={placeholder} onChange={(e) => setBody(e.target.value)} />
      </div>
      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div className="gl-composer-more" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.3, ease: EASE }}>
            <div className="gl-composer-in">
              <p className="gl-tip">Write it as if it’s already true: “I …”, present tense, positive, personal.</p>
              <input value={why} maxLength={500} disabled={disabled} className="gl-why-input"
                placeholder="Why does it matter? Reasons come first" onChange={(e) => setWhy(e.target.value)} />
              <div className="gl-composer-actions">
                <button type="button" className={`gl-mini${shared ? " on" : ""}`} aria-pressed={shared} onClick={() => setShared((v) => !v)}>
                  <Users aria-hidden="true" /> {shared ? "Ours" : "Just mine"}
                </button>
                <button type="submit" className="btn btn-primary gl-add" disabled={disabled || busy || !body.trim()}>
                  {busy ? "Writing…" : "Write it down"}
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </form>
  );
}

function Method() {
  return (
    <details className="gl-method">
      <summary>
        <span className="eyebrow">The method</span>
        <strong>How Jim Rohn and Brian Tracy set goals</strong>
        <ChevronRight aria-hidden="true" className="gl-method-chev" />
      </summary>
      <div className="gl-method-grid">
        <section>
          <h3>Brian Tracy’s seven steps</h3>
          <ol>
            {TRACY_STEPS.map((s) => (
              <li key={s.title}><strong>{s.title}.</strong> {s.how}</li>
            ))}
          </ol>
          <div className="gl-method-frog">
            <Frog />
            <p><strong>{FROG.title}.</strong> {FROG.how}</p>
          </div>
        </section>
        <section>
          <h3>Jim Rohn’s rules</h3>
          <ul>
            {ROHN_RULES.map((s) => (
              <li key={s.title}><strong>{s.title}.</strong> {s.how}</li>
            ))}
          </ul>
        </section>
      </div>
    </details>
  );
}
