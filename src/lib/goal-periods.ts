import type { Horizon } from "./goals";

/** Local-time keys: a day '2026-12-15', an ISO week '2026-W51' (Monday to Sunday), a month '2026-12'. */

const pad = (n: number) => String(n).padStart(2, "0");

export function startOfDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function addDays(d: Date, n: number) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

export function dayKey(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function monthKey(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

/** Monday of the week that holds `d`. */
export function weekStart(d: Date) {
  return addDays(startOfDay(d), -((d.getDay() + 6) % 7));
}

export function weekKey(d: Date) {
  // ISO 8601: the week belongs to the year that holds its Thursday.
  const thursday = addDays(weekStart(d), 3);
  const jan4 = new Date(thursday.getFullYear(), 0, 4);
  const week = 1 + Math.round((startOfDay(thursday).getTime() - weekStart(jan4).getTime()) / (7 * 864e5));
  return `${thursday.getFullYear()}-W${pad(week)}`;
}

export function keyFor(horizon: Horizon, d: Date) {
  return horizon === "day" ? dayKey(d) : horizon === "week" ? weekKey(d) : monthKey(d);
}

/** The date one period earlier or later, for carrying goals over and planning ahead. */
export function shift(horizon: Horizon, d: Date, n: number) {
  if (horizon === "day") return addDays(d, n);
  if (horizon === "week") return addDays(d, 7 * n);
  return new Date(d.getFullYear(), d.getMonth() + n, Math.min(d.getDate(), 28));
}

/** When the period ends (its deadline): the next midnight after the day, the Sunday, or the month. */
export function periodEnd(horizon: Horizon, d: Date) {
  if (horizon === "day") return addDays(startOfDay(d), 1);
  if (horizon === "week") return addDays(weekStart(d), 7);
  return new Date(d.getFullYear(), d.getMonth() + 1, 1);
}

const short = (d: Date) => d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
const dm = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });

export function periodName(horizon: Horizon, d: Date, now: Date) {
  const diff = (a: string, b: string) => a === b;
  if (horizon === "day") {
    if (diff(dayKey(d), dayKey(now))) return "Today";
    if (diff(dayKey(d), dayKey(addDays(now, 1)))) return "Tomorrow";
    if (diff(dayKey(d), dayKey(addDays(now, -1)))) return "Yesterday";
    return short(d);
  }
  if (horizon === "week") {
    if (diff(weekKey(d), weekKey(now))) return "This week";
    if (diff(weekKey(d), weekKey(addDays(now, 7)))) return "Next week";
    if (diff(weekKey(d), weekKey(addDays(now, -7)))) return "Last week";
    const s = weekStart(d);
    return `${dm(s)} – ${dm(addDays(s, 6))}`;
  }
  if (diff(monthKey(d), monthKey(now))) return "This month";
  return d.toLocaleDateString("en-GB", { month: "long", year: d.getFullYear() === now.getFullYear() ? undefined : "numeric" });
}

/** The small line under a period's name: the dates it covers. */
export function periodDates(horizon: Horizon, d: Date) {
  if (horizon === "day") return d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
  if (horizon === "week") {
    const s = weekStart(d);
    return `${dm(s)} – ${dm(addDays(s, 6))}`;
  }
  return d.toLocaleDateString("en-GB", { month: "long", year: "numeric" });
}

/** "6 h left", "3 days left" — Brian Tracy: every goal has a deadline. */
export function timeLeft(horizon: Horizon, d: Date, now: Date) {
  const ms = periodEnd(horizon, d).getTime() - now.getTime();
  if (ms <= 0) return "Over";
  const start = horizon === "day" ? startOfDay(d) : horizon === "week" ? weekStart(d) : new Date(d.getFullYear(), d.getMonth(), 1);
  if (start.getTime() > now.getTime()) return "Planned ahead";
  const hours = ms / 36e5;
  if (hours < 1) return `${Math.max(1, Math.round(ms / 6e4))} min left`;
  if (hours < 24) return `${Math.floor(hours)} h left`;
  const days = Math.ceil(hours / 24);
  return `${days} days left`;
}
