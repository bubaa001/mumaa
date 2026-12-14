import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { readAuthSession } from "@/lib/auth/session";
import { listGoals, type Goal } from "@/lib/goals";
import { GoalsBoard } from "@/components/goals-board";

export default async function GoalsPage() {
  const session = await readAuthSession((await cookies()).get("mumaa_session")?.value);
  if (!session) redirect("/login");
  let goals: Goal[] = [];
  let error: string | null = null;
  try {
    goals = await listGoals();
  } catch (e) {
    error = e instanceof Error ? e.message : "Goals could not be loaded.";
  }
  return <GoalsBoard initial={goals} error={error} me={session.email.toLowerCase()} />;
}
