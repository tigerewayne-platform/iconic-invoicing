import "server-only";
import { and, eq, gte, inArray, isNotNull, isNull, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import { clients, documents, type Client, type Document, type Settings } from "@/db/schema";
import { addDays, todayISO } from "./dates";
import { emailConfigured, sendEmail } from "./email";
import { logActivity } from "./data";

/** Events older than this are never asked automatically, so switching this on doesn't email the whole back book. */
export const REVIEW_LOOKBACK_DAYS = 30;

/** Turns a pasted review link or a bare Place ID into a link that opens Google's review box. */
export function reviewUrl(st: Pick<Settings, "reviewLink">) {
  const v = st.reviewLink.trim();
  if (!v) return "";
  if (/^https?:\/\//i.test(v)) return v;
  if (/^[\w-]{10,}$/.test(v)) return `https://search.google.com/local/writereview?placeid=${encodeURIComponent(v)}`;
  return `https://${v}`;
}

function firstName(name: string) {
  return name.trim().split(/\s+/)[0] || "there";
}

/**
 * Every client gets the same ask with the same link, happy or not.
 * Google treats asking only happy clients ("review gating") as a policy breach.
 */
export function reviewMessage(client: Pick<Client, "name">, doc: Pick<Document, "eventType"> | null, st: Settings) {
  const name = firstName(client.name);
  const event = doc?.eventType?.trim().toLowerCase() || "event";
  const link = reviewUrl(st);
  return {
    subject: `How was your ${event}, ${name}?`,
    text: `Hi ${name},

Thank you for choosing ${st.businessName} for your ${event}. We hope the day went exactly the way you pictured it.

We're a small team, and most people choosing a tent company start with the Google reviews. If you have a minute, would you leave us an honest review? It makes a real difference.

${link}

And if anything wasn't right, please reply and tell us. We read every message.

Kind regards,
${st.businessName}`,
    whatsapp: `Hi ${name}, thank you for choosing ${st.businessName} for your ${event}! If you have a minute, an honest Google review would help us a lot: ${link}`,
  };
}

/** Invoiced events that are over, paid or part paid, from clients we haven't asked yet. One row per client. */
export async function dueReviewAsks(st: Settings) {
  if (!reviewUrl(st)) return [];
  const today = todayISO();
  const rows = await db
    .select({ doc: documents, client: clients })
    .from(documents)
    .innerJoin(clients, eq(clients.id, documents.clientId))
    .where(
      and(
        eq(documents.type, "invoice"),
        inArray(documents.status, ["partially_paid", "paid"]),
        isNotNull(documents.eventDate),
        lte(documents.eventDate, addDays(today, -Math.max(0, st.reviewDelayDays))),
        gte(documents.eventDate, addDays(today, -REVIEW_LOOKBACK_DAYS)),
        isNull(clients.reviewRequestedAt),
        eq(clients.reviewOptOut, false),
      ),
    )
    .orderBy(sql`${documents.eventDate} desc`);
  const seen = new Set<number>();
  return rows.filter((r) => (seen.has(r.client.id) ? false : (seen.add(r.client.id), true)));
}

/** Claims the one ask for this client. False if someone (or the daily run) already asked. */
async function claim(clientId: number) {
  const rows = await db
    .update(clients)
    .set({ reviewRequestedAt: new Date() })
    .where(and(eq(clients.id, clientId), isNull(clients.reviewRequestedAt)))
    .returning({ id: clients.id });
  return rows.length > 0;
}

async function release(clientId: number) {
  await db.update(clients).set({ reviewRequestedAt: null }).where(eq(clients.id, clientId));
}

/** Emails the review ask. Throws with a readable reason when it can't. */
export async function emailReviewAsk(opts: { client: Client; doc: Document | null; st: Settings; userName: string; to?: string; subject?: string; text?: string; force?: boolean }) {
  const { client, doc, st } = opts;
  if (!reviewUrl(st)) throw new Error("Add your Google review link in Settings first.");
  if (!emailConfigured()) throw new Error("Email isn't set up yet. Use WhatsApp instead.");
  const to = (opts.to ?? client.email).trim();
  if (!to.includes("@")) throw new Error("This client has no email address.");
  if (client.reviewOptOut) throw new Error("This client asked not to be asked for reviews.");
  // A manual resend (force) skips the once-only check but still records the date.
  if (opts.force) await db.update(clients).set({ reviewRequestedAt: new Date() }).where(eq(clients.id, client.id));
  else if (!(await claim(client.id))) throw new Error("Already asked for a review.");
  const msg = reviewMessage(client, doc, st);
  try {
    await sendEmail({ to, settings: st, replyTo: st.email, copyToInbox: false, subject: opts.subject || msg.subject, text: opts.text || msg.text });
  } catch (e) {
    if (!opts.force) await release(client.id);
    throw e;
  }
  if (doc) await logActivity(doc.id, `Google review ask emailed to ${to}`, opts.userName);
}

/** Records an ask sent another way (WhatsApp), so the daily run won't email them too. */
export async function markReviewAsked(client: Client, doc: Document | null, via: string, userName: string) {
  await db.update(clients).set({ reviewRequestedAt: new Date() }).where(eq(clients.id, client.id));
  if (doc) await logActivity(doc.id, `Google review ask sent via ${via}`, userName);
}

/** The daily run: emails everyone due who has an email address. The rest show on the Overview for a WhatsApp ask. */
export async function runReviewAsks(st: Settings) {
  const result = { sent: [] as string[], skipped: [] as string[], failed: [] as string[] };
  if (!st.reviewAutoSend || !reviewUrl(st) || !emailConfigured()) return result;
  for (const { client, doc } of await dueReviewAsks(st)) {
    if (!client.email.includes("@")) {
      result.skipped.push(`${client.name}: no email`);
      continue;
    }
    try {
      await emailReviewAsk({ client, doc, st, userName: "Automatic" });
      result.sent.push(client.name);
    } catch (e) {
      result.failed.push(`${client.name}: ${(e as Error).message}`);
    }
  }
  return result;
}
