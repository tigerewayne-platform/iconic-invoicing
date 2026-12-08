import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySession } from "@/lib/session";

const PUBLIC = ["/login", "/setup", "/forgot-password", "/reset-password", "/p/", "/api/public/", "/api/cron/"];

const LEADS_ONLY = ["/leads", "/settings", "/change-password"];

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC.some((p) => pathname === p || pathname.startsWith(p))) return NextResponse.next();
  const session = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);
  if (!session) {
    const url = new URL("/login", req.url);
    if (pathname !== "/") url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }
  // Leads-only logins see the Leads screens and their own password, nothing else.
  if (session.role === "leads" && !LEADS_ONLY.some((p) => pathname === p || pathname.startsWith(p + "/"))) {
    if (pathname.startsWith("/api/")) return new NextResponse("Not allowed", { status: 403 });
    return NextResponse.redirect(new URL("/leads", req.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|brand/|icons/|sw.js|offline.html|manifest.webmanifest|icon.png|apple-icon.png).*)"],
};
