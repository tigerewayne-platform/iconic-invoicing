import "server-only";
import { z } from "zod";
import { and, desc, eq, gte, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { leadMessages, leads, type Lead } from "@/db/schema";
import { appUrl, emailConfigured, sendEmail } from "./email";
import { pushToAll } from "./push";
import { formatDate } from "./dates";

const str = (max: number) =>
  z
    .union([z.string(), z.number()])
    .optional()
    .transform((v) => (v == null ? "" : String(v).trim().slice(0, max)));

/** What the website form sends. Lenient on purpose: a messy lead is still a lead. */
export const leadInput = z.object({
  name: str(120),
  email: str(200),
  phone: str(40),
  area: str(200),
  event_date: str(20),
  event_type: str(80),
  guest_count: str(20),
  message: str(2000),
  page_url: str(500),
  source: z.record(z.string(), z.string()).optional(),
  marketing_consent: z.union([z.boolean(), z.string()]).optional().transform((v) => v === true || v === "true" || v === "yes" || v === "on"),
  consent_text: str(500),
  terms_accepted: z.union([z.boolean(), z.string()]).optional().transform((v) => v === true || v === "true" || v === "yes" || v === "on"),
  terms_version: str(40),
  _gotcha: str(200),
});
export type LeadInput = z.infer<typeof leadInput>;

const SOURCE_KEYS = ["gclid", "gbraid", "wbraid", "fbclid", "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "landing_page", "referrer"];

/** Saves a website lead. Returns the existing lead if the same person sent the same thing in the last 15 minutes (double taps, retries). */
export async function createLead(input: LeadInput): Promise<{ lead: Lead; duplicate: boolean }> {
  const eventDate = /^\d{4}-\d{2}-\d{2}$/.test(input.event_date) ? input.event_date : null;
  const guestsNum = parseInt(input.guest_count, 10);
  const guests = Number.isFinite(guestsNum) && guestsNum > 0 ? Math.min(guestsNum, 100000) : null;
  const source: Record<string, string> = {};
  for (const k of SOURCE_KEYS) {
    const v = input.source?.[k];
    if (v) source[k] = String(v).slice(0, 500);
  }

  const since = new Date(Date.now() - 15 * 60 * 1000);
  const match = [input.email && eq(leads.email, input.email), input.phone && eq(leads.phone, input.phone)].filter(Boolean) as ReturnType<typeof eq>[];
  if (match.length) {
    const [dup] = await db
      .select()
      .from(leads)
      .where(and(gte(leads.createdAt, since), or(...match)))
      .orderBy(desc(leads.createdAt))
      .limit(1);
    if (dup && dup.area === input.area && (dup.eventDate ?? "") === (eventDate ?? "")) return { lead: dup, duplicate: true };
  }

  const [lead] = await db
    .insert(leads)
    .values({
      name: input.name || "Website visitor",
      email: input.email,
      phone: input.phone,
      area: input.area,
      eventDate,
      eventType: input.event_type,
      guests,
      message: input.message,
      pageUrl: input.page_url,
      source,
      termsAcceptedAt: input.terms_accepted ? new Date() : null,
      termsVersion: input.terms_accepted ? input.terms_version : "",
    })
    .returning();
  return { lead, duplicate: false };
}

export function leadSummary(l: Pick<Lead, "area" | "eventDate" | "guests" | "eventType">) {
  return [
    l.eventType,
    l.area,
    l.eventDate ? formatDate(l.eventDate) : "",
    l.guests ? `${l.guests} guests` : "",
  ]
    .filter(Boolean)
    .join(", ");
}

/** Phone alert plus, if email is set up, a copy to the business inbox. Never throws: the lead is already saved. */
export async function notifyNewLead(lead: Lead) {
  const url = `/leads/${lead.id}`;
  const summary = leadSummary(lead) || "No details given";
  const results = await Promise.allSettled([
    pushToAll({ title: `New lead: ${lead.name}`, body: summary, url, tag: `lead-${lead.id}` }),
    (async () => {
      const inbox = process.env.EMAIL_BCC?.trim();
      if (!inbox || !emailConfigured()) return;
      await sendEmail({
        to: inbox,
        replyTo: lead.email || undefined,
        subject: `New lead: ${lead.name}, ${summary}`,
        text: [
          `${lead.name} just asked for a quote on the website.`,
          ``,
          `Phone: ${lead.phone || "-"}`,
          `Email: ${lead.email || "-"}`,
          `Where: ${lead.area || "-"}`,
          `Date: ${lead.eventDate ? formatDate(lead.eventDate) : "-"}`,
          `Guests: ${lead.guests ?? "Not sure yet"}`,
          lead.message ? `\n${lead.message}` : "",
          ``,
          `Open it in the app: ${appUrl()}${url}`,
        ].join("\n"),
      });
    })(),
  ]);
  for (const r of results) if (r.status === "rejected") console.error("[lead] alert failed", r.reason);
}

export async function listLeads(status?: string) {
  const where =
    status === "open"
      ? sql`${leads.status} in ('new','contacted')`
      : status && status !== "all"
        ? eq(leads.status, status as Lead["status"])
        : sql`${leads.status} <> 'spam'`;
  return db.select().from(leads).where(where).orderBy(desc(leads.createdAt)).limit(300);
}

export async function getLead(id: number) {
  const [l] = await db.select().from(leads).where(eq(leads.id, id));
  return l ?? null;
}

/** Leads nobody has opened yet. */
export async function unseenLeads() {
  return db
    .select()
    .from(leads)
    .where(and(isNull(leads.seenAt), sql`${leads.status} <> 'spam'`))
    .orderBy(desc(leads.createdAt));
}

/** "0821234567" or "+27 82 123 4567" to "27821234567" for wa.me links. */
export function whatsappNumber(phone: string) {
  let d = phone.replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("0") && d.length === 10) d = "27" + d.slice(1);
  return d.length >= 10 ? d : "";
}

export function firstReplyMessage(l: Lead, signature: string) {
  const first = l.name.split(" ")[0] || "there";
  const bits = [l.guests ? `${l.guests} guests` : "", l.area ? `in ${l.area}` : "", l.eventDate ? `on ${formatDate(l.eventDate)}` : ""]
    .filter(Boolean)
    .join(" ");
  return (
    `Hi ${first}, thanks for your stretch tent enquiry${bits ? ` for ${bits}` : ""}. ` +
    `This is ${signature} from Iconic Stretch Tents. I'm putting your quote together now. ` +
    `Is there anything else I should know about the venue or the setup?`
  );
}

/** How long it took to first reply, in minutes. */
export function minutesToReply(l: Pick<Lead, "createdAt" | "contactedAt">) {
  if (!l.contactedAt) return null;
  return Math.max(0, Math.round((l.contactedAt.getTime() - l.createdAt.getTime()) / 60000));
}

export async function markLeadSeen(id: number) {
  await db.update(leads).set({ seenAt: new Date() }).where(and(eq(leads.id, id), isNull(leads.seenAt)));
}

/** Median minutes from lead to first reply over the last 30 days, and how many got a reply within 5 minutes. */
export async function replySpeed() {
  const since = new Date(Date.now() - 30 * 86400000);
  const rows = await db
    .select({ createdAt: leads.createdAt, contactedAt: leads.contactedAt })
    .from(leads)
    .where(and(gte(leads.createdAt, since), sql`${leads.status} <> 'spam'`, sql`${leads.source}->>'import' is null`));
  const mins = rows.map(minutesToReply).filter((m): m is number => m !== null).sort((a, b) => a - b);
  const median = mins.length ? mins[Math.floor(mins.length / 2)] : null;
  return { total: rows.length, replied: mins.length, within5: mins.filter((m) => m <= 5).length, median };
}

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/**
 * Three site visit times: the next three working days (Mon to Sat) from tomorrow,
 * alternating 10:00 and 14:00, and before the event if there's room.
 */
export function siteVisitSlots(eventDate: string | null, fromISO: string) {
  const out: string[] = [];
  const d = new Date(fromISO + "T00:00:00Z");
  const times = ["10:00", "14:00", "11:00"];
  for (let i = 0; i < 14 && out.length < 3; i++) {
    d.setUTCDate(d.getUTCDate() + 1);
    if (d.getUTCDay() === 0) continue;
    const iso = d.toISOString().slice(0, 10);
    if (eventDate && iso >= eventDate && out.length > 0) break;
    out.push(`${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS_LONG[d.getUTCMonth()]} at ${times[out.length]}`);
  }
  return out;
}

/** Ready-to-send site visit email, written from what the lead told us. Staff can edit it before sending. */
export function siteVisitDraft(l: Lead, fromISO: string) {
  const first = l.name.split(" ")[0] || "there";
  const what = l.eventType ? l.eventType.toLowerCase() : "event";
  const details = [
    l.guests ? `about ${l.guests} guests` : "",
    l.area ? `in ${l.area}` : "",
    l.eventDate ? `on ${formatDate(l.eventDate)}` : "",
  ]
    .filter(Boolean)
    .join(" ");
  const slots = siteVisitSlots(l.eventDate, fromISO);
  const quoted = l.message.trim() ? `\n\nYou mentioned: "${l.message.trim().replace(/\s+/g, " ").slice(0, 300).replace(/[.!?]+$/, "")}". We'll take that into account when we plan the layout.` : "";

  const subject = `Site visit for your ${what}${l.area ? ` in ${l.area}` : ""}`;
  const body =
    `Hi ${first},\n\n` +
    `Thank you for your stretch tent enquiry${details ? ` for your ${what} with ${details}` : ""}.${quoted}\n\n` +
    `The best way to get you an accurate quote is a quick site visit. We check the ground, the space and where the anchors can go, ` +
    `and we can show you which tent size and layout will work best. It takes about 20 to 30 minutes and there is no charge.\n\n` +
    `Would one of these times suit you?\n` +
    slots.map((s) => `- ${s}`).join("\n") +
    `\n\nIf none of these work, just reply with a day and time that does. ` +
    `Please also send the address${l.area ? ` (or venue name in ${l.area})` : ""} so we can plan the trip.\n\n` +
    `Kind regards,`;
  return { subject, body };
}

export async function leadHistory(leadId: number) {
  return db.select().from(leadMessages).where(eq(leadMessages.leadId, leadId)).orderBy(desc(leadMessages.createdAt));
}
