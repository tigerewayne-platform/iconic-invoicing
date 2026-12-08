import { timingSafeEqual } from "crypto";
import { getSettings } from "@/lib/data";
import { runReviewAsks } from "@/lib/reviews";

/**
 * Daily Google review asks (Vercel Cron, see vercel.json).
 * Vercel sends "Authorization: Bearer <CRON_SECRET>" when CRON_SECRET is set on the project.
 */

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function authorised(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  return got.length === want.length && timingSafeEqual(got, want);
}

export async function GET(req: Request) {
  if (!authorised(req)) return new Response("Not allowed", { status: 401 });
  const result = await runReviewAsks(await getSettings());
  console.log("[reviews]", JSON.stringify(result));
  return Response.json(result);
}
