import { after } from "next/server";
import { timingSafeEqual } from "crypto";
import { validWebhook, waConfig } from "@/lib/whatsapp";
import { ingestWebhook, runAssistantTurn, type WebhookPayload } from "@/lib/wa-assistant";

/**
 * WhatsApp Cloud API webhook. Callback URL in Meta: https://<app>/api/public/whatsapp
 * GET: Meta's one-time verification. POST: messages, delivery receipts and (coexistence) messages sent from the phone app.
 * Messages are saved before we answer Meta; the assistant replies right after.
 */

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  const u = new URL(req.url);
  const token = Buffer.from(u.searchParams.get("hub.verify_token") ?? "");
  const want = Buffer.from(waConfig().verifyToken);
  const ok = u.searchParams.get("hub.mode") === "subscribe" && want.length > 0 && token.length === want.length && timingSafeEqual(token, want);
  if (!ok) return new Response("Forbidden", { status: 403 });
  return new Response(u.searchParams.get("hub.challenge") ?? "", { status: 200, headers: { "Content-Type": "text/plain" } });
}

export async function POST(req: Request) {
  const raw = await req.text();
  if (!validWebhook(raw, req.headers)) return new Response("Bad signature", { status: 401 });

  let payload: WebhookPayload;
  try {
    payload = JSON.parse(raw);
  } catch {
    return new Response("Bad JSON", { status: 400 });
  }
  if (payload.object !== "whatsapp_business_account") return new Response("ok");

  // 360dialog wants its answer within moments, so it gets one first and the saving happens right after.
  if (waConfig().provider === "360dialog") {
    after(async () => {
      try {
        const turns = await ingestWebhook(payload);
        await Promise.all(turns.map((t) => runAssistantTurn(t.leadId, t.messageId).then((r) => console.log("[wa] turn", t.leadId, JSON.stringify(r)))));
      } catch (e) {
        console.error("[wa] webhook handling failed", e);
      }
    });
    return new Response("ok");
  }

  let turns: Awaited<ReturnType<typeof ingestWebhook>>;
  try {
    turns = await ingestWebhook(payload);
  } catch (e) {
    // 500 makes Meta retry later, and saving is idempotent.
    console.error("[wa] webhook save failed", e);
    return new Response("error", { status: 500 });
  }
  if (turns.length) {
    after(() =>
      Promise.all(
        turns.map((t) =>
          runAssistantTurn(t.leadId, t.messageId)
            .then((r) => console.log("[wa] turn", t.leadId, JSON.stringify(r)))
            .catch((e) => console.error("[wa] turn failed", t.leadId, e)),
        ),
      ),
    );
  }
  return new Response("ok");
}
