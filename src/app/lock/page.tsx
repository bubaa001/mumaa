import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { readAuthSession } from "@/lib/auth/session";
import { safeNext } from "@/lib/unlock";
import { LockScreen } from "./lock-screen";

export const metadata = { title: "mumaa · locked" };

export default async function LockPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const session = await readAuthSession((await cookies()).get("mumaa_session")?.value);
  if (!session) redirect("/login");
  return <LockScreen next={safeNext((await searchParams).next)} />;
}
