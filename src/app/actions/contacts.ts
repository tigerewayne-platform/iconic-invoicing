"use server";

import { revalidatePath } from "next/cache";
import { and, eq, or } from "drizzle-orm";
import { db } from "@/db";
import { leads } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { normEmail, normPhone, recordConsent } from "@/lib/contacts";
import { parseCsv } from "@/lib/csv";

export type ImportState = { error?: string; ok?: string } | undefined;

/** Staff records a marketing yes or no for a contact, with a note saying how they know. */
export async function setMarketing(fd: FormData) {
  const user = await requireUser();
  const granted = fd.get("granted") === "yes";
  const note = String(fd.get("note") ?? "").trim();
  await recordConsent({
    email: String(fd.get("email") ?? ""),
    phone: String(fd.get("phone") ?? ""),
    granted,
    source: "staff",
    wording: note || (granted ? "Said yes to marketing (recorded by staff)" : "Asked not to get marketing"),
    userName: user.name,
  });
  revalidatePath("/contacts");
}

const HEADERS: Record<string, string[]> = {
  name: ["name", "full name", "client", "contact"],
  email: ["email", "e-mail", "email address", "_replyto"],
  phone: ["phone", "cell", "mobile", "phone number", "number", "whatsapp"],
  area: ["area", "location", "venue", "suburb", "town"],
  event_date: ["event_date", "event date", "date of event"],
  guests: ["guest_count", "guests", "guest count", "people"],
  message: ["message", "notes", "comments", "details"],
  received: ["received", "submitted", "created", "created_at", "date received", "_date"],
  marketing: ["marketing", "marketing_consent", "opt in", "opt-in"],
};

/**
 * Adds old enquiries (for example a Formspree export) as leads, without alerts.
 * Skips anyone already saved with the same email or phone and event date.
 */
export async function importLeadsCsv(_: ImportState, fd: FormData): Promise<ImportState> {
  const user = await requireUser();
  const file = fd.get("file");
  const text = file instanceof File && file.size ? await file.text() : String(fd.get("csv") ?? "");
  if (!text.trim()) return { error: "Choose a CSV file first." };
  if (text.length > 2_000_000) return { error: "That file is too big (2 MB max)." };
  const rows = parseCsv(text);
  if (rows.length < 2) return { error: "The file needs a header row and at least one contact." };

  const head = rows[0].map((h) => h.trim().toLowerCase());
  const col = (k: string) => head.findIndex((h) => HEADERS[k].includes(h));
  const idx = Object.fromEntries(Object.keys(HEADERS).map((k) => [k, col(k)])) as Record<string, number>;
  if (idx.email < 0 && idx.phone < 0) return { error: "Couldn't find an email or phone column in the header row." };

  const get = (r: string[], k: string) => (idx[k] >= 0 ? (r[idx[k]] ?? "").trim() : "");
  let added = 0;
  let skipped = 0;
  for (const r of rows.slice(1)) {
    const email = normEmail(get(r, "email"));
    const phoneRaw = get(r, "phone");
    if (!email && !normPhone(phoneRaw)) {
      skipped++;
      continue;
    }
    const eventDate = /^\d{4}-\d{2}-\d{2}$/.test(get(r, "event_date")) ? get(r, "event_date") : null;
    const match = [email && eq(leads.email, email), phoneRaw && eq(leads.phone, phoneRaw)].filter(Boolean) as ReturnType<typeof eq>[];
    const [dup] = await db
      .select({ id: leads.id })
      .from(leads)
      .where(and(or(...match), eventDate ? eq(leads.eventDate, eventDate) : undefined))
      .limit(1);
    if (dup) {
      skipped++;
      continue;
    }
    const receivedRaw = get(r, "received");
    const received = receivedRaw && !Number.isNaN(Date.parse(receivedRaw)) ? new Date(receivedRaw) : new Date();
    const guests = parseInt(get(r, "guests"), 10);
    const [lead] = await db
      .insert(leads)
      .values({
        status: "contacted",
        name: get(r, "name") || "Imported contact",
        email,
        phone: phoneRaw,
        area: get(r, "area"),
        eventDate,
        guests: Number.isFinite(guests) && guests > 0 ? guests : null,
        message: get(r, "message"),
        source: { import: "csv" },
        seenAt: new Date(),
        createdAt: received,
      })
      .returning();
    if (/^(yes|true|1|y)$/i.test(get(r, "marketing"))) {
      await recordConsent({ email, phone: phoneRaw, granted: true, source: "import", wording: "Marked as opted in in the imported file", leadId: lead.id, userName: user.name });
    }
    added++;
  }
  revalidatePath("/contacts");
  revalidatePath("/leads");
  return { ok: `Added ${added} contact${added === 1 ? "" : "s"}${skipped ? `, skipped ${skipped} already saved or without an email or number` : ""}.` };
}
