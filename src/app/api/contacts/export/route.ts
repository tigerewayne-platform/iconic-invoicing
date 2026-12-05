import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { audienceCsv, contactsCsv, listContacts } from "@/lib/contacts";
import { todayISO } from "@/lib/dates";

/** CSV downloads: ?type=all (everyone) or ?type=audience (Google / Meta Customer Match, marketing-safe only). */
export async function GET(req: Request) {
  const s = await getSession();
  if (s?.role === "leads") return new Response("Not allowed", { status: 403 });
  const [u] = s ? await db.select({ id: users.id }).from(users).where(eq(users.id, s.uid)) : [];
  if (!u) return new Response("Sign in first", { status: 401 });
  const type = new URL(req.url).searchParams.get("type") === "audience" ? "audience" : "all";
  const list = await listContacts();
  const body = type === "audience" ? audienceCsv(list) : contactsCsv(list);
  const name = type === "audience" ? `iconic-ad-audience-${todayISO()}.csv` : `iconic-contacts-${todayISO()}.csv`;
  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "no-store",
    },
  });
}
