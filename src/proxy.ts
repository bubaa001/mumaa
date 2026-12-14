import { NextResponse, type NextRequest } from "next/server";
import { isAllowedMumaaEmail } from "@/lib/auth/allowed-email";
import { readAuthSession } from "@/lib/auth/session";
import { createUnlock, readUnlock, UNLOCK_COOKIE, unlockCookie } from "@/lib/unlock";

const PRIVATE_PAGE = /^\/(home|diary|goals|memories|events|prayers|ideas|time-capsules|trading)(\/|$)/;
// Everything private behind /api, except signing in/out and the PIN itself.
const PRIVATE_API = /^\/api\/(content|goals|letters|memories|investors|trader)(\/|$)/;

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const isPrivatePage = PRIVATE_PAGE.test(pathname);
  const isPrivateApi = PRIVATE_API.test(pathname);
  const session = await readAuthSession(request.cookies.get("mumaa_session")?.value);

  if (session && !isAllowedMumaaEmail(session.email)) {
    const response = NextResponse.redirect(new URL("/login?error=not-allowed", request.url));
    response.cookies.delete("mumaa_session");
    return response;
  }

  if (!session && (isPrivatePage || pathname === "/lock")) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  if (session && request.nextUrl.pathname === "/login") {
    return NextResponse.redirect(new URL("/home", request.url));
  }

  // The app PIN: private pages and data need a fresh "unlocked" pass as well as the Google sign-in.
  if (session && (isPrivatePage || isPrivateApi)) {
    if (!(await readUnlock(request.cookies.get(UNLOCK_COOKIE)?.value, session.email))) {
      if (isPrivateApi) return NextResponse.json({ error: "Locked. Enter your PIN.", locked: true }, { status: 401 });
      const lock = new URL("/lock", request.url);
      lock.searchParams.set("next", pathname + search);
      return NextResponse.redirect(lock);
    }
    // Still in use: renew the pass so it only runs out after a few minutes away.
    const response = NextResponse.next();
    response.cookies.set(unlockCookie(await createUnlock(session.email), request.nextUrl.protocol === "https:"));
    return response;
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
