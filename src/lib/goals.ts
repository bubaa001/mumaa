/** Goals of the day, week and month, kept in Supabase (table goals, migration 0010), reached only from the server. */

export type Horizon = "day" | "week" | "month";
export type Step = { t: string; done: boolean };

export type Goal = {
  id: string;
  authorEmail: string;
  authorName: string;
  horizon: Horizon;
  /** '2026-12-15' for a day, '2026-W51' for a week, '2026-12' for a month. */
  period: string;
  body: string;
  why: string;
  steps: Step[];
  shared: boolean;
  frog: boolean;
  doneAt: string | null;
  doneBy: string | null;
  createdAt: string;
  updatedAt: string;
};

export type GoalPatch = Partial<{ body: string; why: string; steps: Step[]; shared: boolean; frog: boolean; done: boolean; period: string }>;

export const PERIOD_RE: Record<Horizon, RegExp> = {
  day: /^\d{4}-\d{2}-\d{2}$/,
  week: /^\d{4}-W\d{2}$/,
  month: /^\d{4}-\d{2}$/,
};

/** Calls a goal function in Supabase with the server-only read token. */
async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const token = process.env.TRADER_READ_TOKEN;
  if (!url || !key || !token) throw new Error("Goals are not configured yet.");
  const res = await fetch(`${url.replace(/\/$/, "")}/rest/v1/rpc/${name}`, {
    method: "POST",
    cache: "no-store",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ p_token: token, ...args }),
  });
  if (res.status === 404) throw new Error(SETUP_NEEDED);
  if (!res.ok) {
    let msg = `Request failed (${res.status}).`;
    try { msg = ((await res.json()) as { message?: string }).message ?? msg; } catch { /* keep default */ }
    throw new Error(msg);
  }
  const text = await res.text();
  return (text ? JSON.parse(text) : null) as T;
}

export const SETUP_NEEDED = "Goals are not set up in Supabase yet (run migration 0010_goals.sql once).";

export const listGoals = () => rpc<Goal[]>("goal_list", {});

export const addGoal = (g: { authorEmail: string; authorName: string; horizon: Horizon; period: string; body: string; why: string; shared: boolean }) =>
  rpc<Goal>("goal_add", {
    p_author_email: g.authorEmail, p_author_name: g.authorName, p_horizon: g.horizon, p_period: g.period,
    p_body: g.body, p_why: g.why, p_shared: g.shared,
  });

export const updateGoal = (id: string, actorEmail: string, patch: GoalPatch) =>
  rpc<Goal | null>("goal_update", { p_id: id, p_actor_email: actorEmail, p_patch: patch });

export const deleteGoal = (id: string, actorEmail: string) =>
  rpc<boolean>("goal_delete", { p_id: id, p_actor_email: actorEmail });
