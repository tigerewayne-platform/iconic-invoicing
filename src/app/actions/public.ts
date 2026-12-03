"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { documents } from "@/db/schema";
import { getDocumentByToken, getSettings, logActivity } from "@/lib/data";
import { formatDate, todayISO } from "@/lib/dates";
import { appUrl, emailConfigured, sendEmail } from "@/lib/email";
import { formatZAR } from "@/lib/money";

export type FormState = { error?: string; ok?: string } | undefined;

export async function acceptQuote(_: FormState, fd: FormData): Promise<FormState> {
  const token = String(fd.get("token"));
  const name = String(fd.get("name") ?? "").trim();
  if (name.length < 2) return { error: "Please type your full name to accept." };
  if (fd.get("agree") !== "on") return { error: "Please tick the box to accept the terms." };
  const doc = await getDocumentByToken(token);
  if (!doc || doc.type !== "quote") return { error: "Quote not found." };
  if (doc.status !== "sent") return { error: "This quote can no longer be accepted online. Please contact us." };
  if (doc.dueDate && doc.dueDate < todayISO()) return { error: "This quote has expired. Please contact us for an updated quote." };
  const updated = await db
    .update(documents)
    .set({ status: "accepted", acceptedAt: new Date(), acceptedBy: name, acceptedSeenAt: null, updatedAt: new Date() })
    .where(and(eq(documents.id, doc.id), eq(documents.status, "sent")))
    .returning({ id: documents.id });
  if (updated.length === 0) return { error: "This quote can no longer be accepted online. Please contact us." };
  await logActivity(doc.id, `Accepted online by ${name}`, "Client");
  await notifyAccepted(doc, name);
  revalidatePath(`/p/${token}`);
  return { ok: "accepted" };
}

/** Emails the business inbox so the team knows straight away. Never blocks the client's acceptance. */
async function notifyAccepted(doc: NonNullable<Awaited<ReturnType<typeof getDocumentByToken>>>, name: string) {
  try {
    if (!emailConfigured()) return;
    const st = await getSettings();
    const from = process.env.EMAIL_FROM?.match(/<([^>]+)>/)?.[1];
    const to = process.env.EMAIL_BCC?.trim() || st.email || from;
    if (!to) return;
    const deposit = doc.depositPercent > 0 ? Math.round((doc.total * doc.depositPercent) / 100) : 0;
    const event = [doc.eventType, doc.eventDate ? formatDate(doc.eventDate) : "", doc.venue].filter(Boolean).join(", ");
    await sendEmail({
      to,
      subject: `Quote ${doc.number} accepted by ${doc.client.name}`,
      text: `${doc.client.name} accepted quote ${doc.number} online.

Signed as: ${name}
Total: ${formatZAR(doc.total)}${deposit ? `\nDeposit to request (${doc.depositPercent}%): ${formatZAR(deposit)}` : ""}${event ? `\nEvent: ${event}` : ""}${doc.client.phone ? `\nClient phone: ${doc.client.phone}` : ""}${doc.client.email ? `\nClient email: ${doc.client.email}` : ""}

Next step: open the quote and convert it to an invoice for the deposit.
${appUrl()}/quotes/${doc.id}`,
    });
  } catch (e) {
    console.error("[acceptQuote] notification email failed", e);
  }
}
