"use server";

import { revalidatePath } from "next/cache";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { leads, waMessages } from "@/db/schema";
import { requireAdmin, requireUser } from "@/lib/auth";
import { appUrl } from "@/lib/email";
import { getLead } from "@/lib/leads";
import { getSettings } from "@/lib/data";
import { register360Webhook, waConfig, windowOpen } from "@/lib/whatsapp";
import { assistantReady, runAssistantTurn, sendAndLog } from "@/lib/wa-assistant";

type State = { error?: string; ok?: string } | undefined;

/** You take the chat: the assistant stops replying to this lead. */
export async function takeOverChat(fd: FormData) {
  await requireUser({ leads: true });
  const id = Number(fd.get("id"));
  await db.update(leads).set({ botMode: "human" }).where(eq(leads.id, id));
  revalidatePath(`/leads/${id}`);
}

/** Give the chat back to the assistant. If the client is waiting on an answer, it replies straight away. */
export async function handBackChat(fd: FormData) {
  await requireUser({ leads: true });
  const id = Number(fd.get("id"));
  const lead = await getLead(id);
  if (!lead?.waId || !assistantReady(await getSettings())) return;
  await db.update(leads).set({ botMode: "auto", handoffAt: null, handoffReason: "" }).where(eq(leads.id, id));
  const [last] = await db.select().from(waMessages).where(eq(waMessages.leadId, id)).orderBy(desc(waMessages.createdAt), desc(waMessages.id)).limit(1);
  if (last?.direction === "in" && last.waMessageId) await runAssistantTurn(id, last.waMessageId, { debounceMs: 0 }).catch((e) => console.error("[wa] hand back turn failed", e));
  revalidatePath(`/leads/${id}`);
}

/** Reply on WhatsApp from the app, as a person. Takes the chat over from the assistant. */
export async function sendWhatsAppReply(_: State, fd: FormData): Promise<State> {
  const user = await requireUser({ leads: true });
  const id = Number(fd.get("id"));
  const text = String(fd.get("text") ?? "").trim();
  if (!text) return { error: "Type a message first." };
  const lead = await getLead(id);
  if (!lead?.waId) return { error: "This lead has no WhatsApp chat." };
  if (!windowOpen(lead.waLastInboundAt)) return { error: "Their last message was over 24 hours ago, so WhatsApp only allows a template now. Use the WhatsApp now button instead." };
  await db.update(leads).set({ botMode: "human" }).where(and(eq(leads.id, id)));
  const r = await sendAndLog(lead, text, "staff", { userName: user.name });
  revalidatePath(`/leads/${id}`);
  return r.error ? { error: `WhatsApp didn't take it: ${r.error}` } : { ok: "Sent." };
}

/** Settings button (360dialog only): tells 360dialog to send this number's messages to this app. */
export async function connect360Webhook(_: State, _fd: FormData): Promise<State> {
  await requireAdmin();
  const c = waConfig();
  if (c.provider !== "360dialog" || !c.d360Key) return { error: "Add D360_API_KEY in Vercel first, then redeploy." };
  if (c.webhookSecret.length < 16) return { error: "Add WHATSAPP_WEBHOOK_SECRET (16+ random characters) in Vercel first, then redeploy." };
  try {
    await register360Webhook(`${appUrl()}/api/public/whatsapp`);
  } catch (e) {
    return { error: (e as Error).message };
  }
  return { ok: "Connected. Send a WhatsApp to the number from another phone: it should show on Leads within a few seconds." };
}
