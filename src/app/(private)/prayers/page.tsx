import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { SharedModule } from "@/components/shared-module";
import { listSharedContent } from "@/lib/shared-content";
import { readAuthSession } from "@/lib/auth/session";
import { PrayerCompass } from "@/components/prayer-compass";

export default async function PrayersPage() {
  const session = await readAuthSession((await cookies()).get("mumaa_session")?.value);
  if (!session) redirect("/login");
  return (
    <>
      <SharedModule type="prayer" entries={await listSharedContent("prayer", session.email)} currentEmail={session.email} />
      <PrayerCompass />
    </>
  );
}
