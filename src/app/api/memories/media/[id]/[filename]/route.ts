import { get } from "@vercel/blob";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { readAuthSession } from "@/lib/auth/session";
import { readUnlock, UNLOCK_COOKIE } from "@/lib/unlock";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string; filename: string }> },
) {
  const store = await cookies();
  const session = await readAuthSession(store.get("mumaa_session")?.value);
  if (!session) return new NextResponse("Authentication required.", { status: 401 });
  // Photo files skip the proxy (it ignores image paths), so the app PIN is checked here too.
  if (!(await readUnlock(store.get(UNLOCK_COOKIE)?.value, session.email))) return new NextResponse("Locked.", { status: 401 });

  const { id, filename } = await params;
  if (filename.includes("/") || id.includes("/")) return new NextResponse("Invalid media path.", { status: 400 });

  const result = await get(`mumaa-memories/${id}/${filename}`, { access: "private" });
  if (!result) return new NextResponse("Media not found.", { status: 404 });

  return new NextResponse(result.stream, {
    headers: {
      "Cache-Control": "private, max-age=3600",
      "Content-Type": result.blob.contentType || "application/octet-stream",
    },
  });
}
