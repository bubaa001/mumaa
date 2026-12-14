import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { readAuthSession } from "@/lib/auth/session";
import { addGoal, deleteGoal, listGoals, PERIOD_RE, updateGoal, type GoalPatch, type Horizon, type Step } from "@/lib/goals";

async function session() {
  return readAuthSession((await cookies()).get("mumaa_session")?.value);
}

const unauthorised = () => NextResponse.json({ error: "Authentication required." }, { status: 401 });
const fail = (error: unknown, fallback: string) =>
  NextResponse.json({ error: error instanceof Error ? error.message : fallback }, { status: 500 });
const isId = (id: unknown): id is string => typeof id === "string" && /^[0-9a-f-]{36}$/i.test(id);
const isHorizon = (h: unknown): h is Horizon => h === "day" || h === "week" || h === "month";
const validPeriod = (p: unknown): p is string => typeof p === "string" && Object.values(PERIOD_RE).some((re) => re.test(p));

function cleanSteps(value: unknown): Step[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value
    .slice(0, 12)
    .map((s) => ({ t: String((s as Step)?.t ?? "").trim().slice(0, 140), done: Boolean((s as Step)?.done) }))
    .filter((s) => s.t);
}

export async function GET() {
  if (!(await session())) return unauthorised();
  try {
    return NextResponse.json({ goals: await listGoals() });
  } catch (error) {
    return fail(error, "Goals could not be loaded.");
  }
}

export async function POST(request: Request) {
  const current = await session();
  if (!current) return unauthorised();
  const input = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const body = String(input.body ?? "").trim().slice(0, 280);
  const why = String(input.why ?? "").trim().slice(0, 500);
  if (!body) return NextResponse.json({ error: "Write the goal down first." }, { status: 400 });
  if (!isHorizon(input.horizon) || !validPeriod(input.period) || !PERIOD_RE[input.horizon].test(input.period)) {
    return NextResponse.json({ error: "Unknown day, week or month." }, { status: 400 });
  }
  try {
    const goal = await addGoal({
      authorEmail: current.email,
      authorName: (current.name.trim().split(/\s+/)[0] || current.email.split("@")[0]).slice(0, 80),
      horizon: input.horizon,
      period: input.period,
      body,
      why,
      shared: Boolean(input.shared),
    });
    return NextResponse.json({ goal }, { status: 201 });
  } catch (error) {
    console.error("Could not add goal", error);
    return fail(error, "The goal could not be saved right now.");
  }
}

export async function PATCH(request: Request) {
  const current = await session();
  if (!current) return unauthorised();
  const input = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  if (!isId(input.id)) return NextResponse.json({ error: "Unknown goal." }, { status: 400 });
  const raw = (input.patch ?? {}) as Record<string, unknown>;
  const patch: GoalPatch = {};
  if (typeof raw.body === "string") {
    const body = raw.body.trim().slice(0, 280);
    if (!body) return NextResponse.json({ error: "A goal can’t be empty." }, { status: 400 });
    patch.body = body;
  }
  if (typeof raw.why === "string") patch.why = raw.why.trim().slice(0, 500);
  const steps = cleanSteps(raw.steps);
  if (steps) patch.steps = steps;
  for (const k of ["shared", "frog", "done"] as const) if (typeof raw[k] === "boolean") patch[k] = raw[k] as boolean;
  if (raw.period !== undefined) {
    if (!validPeriod(raw.period)) return NextResponse.json({ error: "Unknown day, week or month." }, { status: 400 });
    patch.period = raw.period;
  }
  try {
    const goal = await updateGoal(input.id, current.email, patch);
    if (!goal) return NextResponse.json({ error: "This goal is gone." }, { status: 404 });
    return NextResponse.json({ goal });
  } catch (error) {
    return fail(error, "The goal could not be changed.");
  }
}

export async function DELETE(request: Request) {
  const current = await session();
  if (!current) return unauthorised();
  const id = new URL(request.url).searchParams.get("id");
  if (!isId(id)) return NextResponse.json({ error: "Unknown goal." }, { status: 400 });
  try {
    if (!(await deleteGoal(id, current.email))) {
      return NextResponse.json({ error: "Only the person who wrote this goal can remove it." }, { status: 403 });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return fail(error, "The goal could not be removed.");
  }
}
