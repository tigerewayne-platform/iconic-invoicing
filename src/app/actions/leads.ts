"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { eq, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { clients, leadMessages, leads, type Lead } from "@/db/schema";
import { requireAdmin, requireUser } from "@/lib/auth";
import { getLead } from "@/lib/leads";
import { getSettings } from "@/lib/data";
import { emailConfigured, sendEmail } from "@/lib/email";
import { pushConfigured, pushToAll, removeSubscription, saveSubscription } from "@/lib/push";

const STATUSES: Lead["status"][] = ["new", "contacted", "quoted", "won", "lost", "spam"];

export async function setLeadStatus(fd: FormData) {
  await requireUser({ leads: true });
  const id = Number(fd.get("id"));
  const status = String(fd.get("status")) as Lead["status"];
  if (!STATUSES.includes(status)) return;
  await db
    .update(leads)
    .set({
      status,
      ...(status === "contacted" || status === "quoted" ? { contactedAt: sql`coalesce(${leads.contactedAt}, now())` } : {}),
    })
    .where(eq(leads.id, id));
  revalidatePath("/leads");
  revalidatePath(`/leads/${id}`);
}

/**
 * Removes a lead for good (test entries, duplicates, spam). Admins only.
 * Its sent-message history goes with it. Any client or quote made from it stays.
 */
export async function deleteLead(fd: FormData) {
  await requireAdmin();
  const id = Number(fd.get("id"));
  if (!Number.isInteger(id) || id <= 0) return;
  await db.delete(leads).where(eq(leads.id, id));
  revalidatePath("/leads");
  revalidatePath("/");
  redirect("/leads");
}

/** Called when someone taps WhatsApp, Call or Email on a lead: starts the speed-to-lead clock. */
export async function markLeadContacted(id: number) {
  await requireUser({ leads: true });
  await db
    .update(leads)
    .set({ contactedAt: sql`coalesce(${leads.contactedAt}, now())`, status: sql`case when ${leads.status} = 'new' then 'contacted'::lead_status else ${leads.status} end` })
    .where(eq(leads.id, id));
  revalidatePath("/leads");
  revalidatePath(`/leads/${id}`);
}

/** Finds the client by email or phone, or adds them, then opens a new quote filled in from the lead. */
export async function quoteFromLead(fd: FormData) {
  await requireUser();
  const lead = await getLead(Number(fd.get("id")));
  if (!lead) redirect("/leads");
  if (lead.quoteId) redirect(`/quotes/${lead.quoteId}`);

  let clientId = lead.clientId;
  if (!clientId) {
    const match = [lead.email && eq(clients.email, lead.email), lead.phone && eq(clients.phone, lead.phone)].filter(Boolean) as ReturnType<typeof eq>[];
    const [found] = match.length ? await db.select().from(clients).where(or(...match)).limit(1) : [];
    clientId =
      found?.id ??
      (
        await db
          .insert(clients)
          .values({ name: lead.name, email: lead.email, phone: lead.phone, address: lead.area, notes: "From the website quote form" })
          .returning()
      )[0].id;
    await db.update(leads).set({ clientId }).where(eq(leads.id, lead.id));
  }
  redirect(`/quotes/new?client=${clientId}&lead=${lead.id}`);
}

export async function subscribePush(sub: { endpoint: string; p256dh: string; auth: string }) {
  const user = await requireUser({ leads: true });
  if (!sub.endpoint.startsWith("https://")) return { error: "That browser gave an invalid alert address." };
  const ua = (await headers()).get("user-agent") ?? "";
  await saveSubscription(user.id, sub, ua.slice(0, 300));
  return { ok: true };
}

export async function unsubscribePush(endpoint: string) {
  await requireUser({ leads: true });
  await removeSubscription(endpoint);
  return { ok: true };
}

export async function sendTestAlert() {
  await requireUser({ leads: true });
  if (!pushConfigured()) return { error: "Alerts aren't switched on for the app yet (VAPID keys missing)." };
  const r = await pushToAll({ title: "Test alert", body: "This is what a new website lead will look like.", url: "/leads", tag: "test" });
  return r.sent ? { ok: `Sent to ${r.sent} device${r.sent === 1 ? "" : "s"}.` } : { error: "No devices are signed up for alerts yet." };
}

export async function sendLeadEmail(_: { error?: string; ok?: string } | undefined, fd: FormData): Promise<{ error?: string; ok?: string }> {
  const user = await requireUser({ leads: true });
  const lead = await getLead(Number(fd.get("id")));
  if (!lead) return { error: "Lead not found." };
  const to = String(fd.get("to") ?? "").trim();
  const subject = String(fd.get("subject") ?? "").trim();
  const body = String(fd.get("body") ?? "").trim();
  if (!to.includes("@")) return { error: "This lead has no email address. Use WhatsApp or call instead." };
  if (!subject || !body) return { error: "Add a subject and a message." };
  if (!emailConfigured()) return { error: "Email isn't set up in the app yet." };
  const st = await getSettings();
  try {
    await sendEmail({ to, subject, text: body, settings: st, copyToInbox: true, replyTo: st.email || undefined });
  } catch (e) {
    return { error: (e as Error).message };
  }
  await db.insert(leadMessages).values({ leadId: lead.id, channel: "email", toAddress: to, subject, body, userName: user.name });
  await db
    .update(leads)
    .set({ contactedAt: sql`coalesce(${leads.contactedAt}, now())`, status: sql`case when ${leads.status} = 'new' then 'contacted'::lead_status else ${leads.status} end` })
    .where(eq(leads.id, lead.id));
  revalidatePath(`/leads/${lead.id}`);
  revalidatePath("/leads");
  return { ok: `Sent to ${to}.` };
}
