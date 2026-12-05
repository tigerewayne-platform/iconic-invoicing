import "server-only";
import { asc } from "drizzle-orm";
import { db } from "@/db";
import { clients, documents, leads, marketingConsents, type Lead, type MarketingConsent } from "@/db/schema";

/** Lower-case, trimmed email, or "" if it doesn't look like one. */
export function normEmail(v: string) {
  const e = v.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : "";
}

/** South African numbers to +27..., other numbers kept in international form. "" if too short. */
export function normPhone(v: string) {
  let d = v.replace(/[^\d+]/g, "");
  if (d.startsWith("+")) d = d.slice(1);
  else if (d.startsWith("00")) d = d.slice(2);
  else if (d.startsWith("0") && d.length === 10) d = "27" + d.slice(1);
  else if (d.length === 9 && /^[6-8]/.test(d)) d = "27" + d;
  d = d.replace(/\D/g, "");
  return d.length >= 10 && d.length <= 15 ? `+${d}` : "";
}

export type ContactStatus = "customer" | "quoted" | "enquiry" | "client";
export type Contact = {
  key: string;
  name: string;
  emails: string[];
  phones: string[];
  sources: string[];
  status: ContactStatus;
  firstSeen: Date;
  lastSeen: Date;
  leadIds: number[];
  clientIds: number[];
  /** Latest marketing choice for any of their emails or numbers, if they ever made one. */
  consent: MarketingConsent | null;
  /** May go into ad audiences and marketing: opted in, or a paying customer who hasn't opted out. */
  canMarket: boolean;
};

function leadSource(l: Lead) {
  const s = l.source ?? {};
  if (s.import) return "Imported";
  if (s.gclid || s.gbraid || s.wbraid) return "Google Ads";
  if (s.fbclid || /facebook|instagram|meta/i.test(s.utm_source ?? "")) return "Meta ads";
  if (s.utm_source) return s.utm_source;
  if (s.referrer && /google\./.test(s.referrer)) return "Google search";
  return "Website";
}

/** Everyone we have an email or number for, from leads and clients, merged when they share an email or phone. */
export async function listContacts(): Promise<Contact[]> {
  const [ls, cs, docs, consents] = await Promise.all([
    db.select().from(leads),
    db.select().from(clients),
    db
      .select({ clientId: documents.clientId, type: documents.type, status: documents.status, amountPaid: documents.amountPaid, createdAt: documents.createdAt })
      .from(documents),
    db.select().from(marketingConsents).orderBy(asc(marketingConsents.createdAt)),
  ]);

  type Rec = { name: string; email: string; phone: string; source: string; at: Date; leadId?: number; clientId?: number; status: ContactStatus };
  const recs: Rec[] = [];
  for (const l of ls) {
    if (l.status === "spam") continue;
    recs.push({
      name: l.name,
      email: normEmail(l.email),
      phone: normPhone(l.phone),
      source: leadSource(l),
      at: l.createdAt,
      leadId: l.id,
      status: l.status === "won" ? "customer" : l.status === "quoted" ? "quoted" : "enquiry",
    });
  }
  const byClient = new Map<number, typeof docs>();
  for (const d of docs) byClient.set(d.clientId, [...(byClient.get(d.clientId) ?? []), d]);
  for (const c of cs) {
    const ds = byClient.get(c.id) ?? [];
    const paid = ds.some((d) => d.type === "invoice" && d.amountPaid > 0);
    const quoted = ds.some((d) => d.type === "quote" && d.status !== "draft");
    recs.push({
      name: c.company ? `${c.name} (${c.company})` : c.name,
      email: normEmail(c.email),
      phone: normPhone(c.phone),
      source: paid ? "Invoice" : quoted ? "Quote" : "Client",
      at: c.createdAt,
      clientId: c.id,
      status: paid ? "customer" : quoted ? "quoted" : "client",
    });
  }

  // Merge records that share an email or phone (union-find).
  const parent = recs.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const seen = new Map<string, number>();
  recs.forEach((r, i) => {
    for (const k of [r.email && `e:${r.email}`, r.phone && `p:${r.phone}`]) {
      if (!k) continue;
      const j = seen.get(k);
      if (j === undefined) seen.set(k, i);
      else parent[find(i)] = find(j);
    }
  });
  const groups = new Map<number, Rec[]>();
  recs.forEach((r, i) => {
    if (!r.email && !r.phone) return;
    const g = find(i);
    groups.set(g, [...(groups.get(g) ?? []), r]);
  });

  const consentFor = (emails: string[], phones: string[]) => {
    let latest: MarketingConsent | null = null;
    for (const c of consents) {
      const e = normEmail(c.email);
      const p = normPhone(c.phone);
      if ((e && emails.includes(e)) || (p && phones.includes(p))) latest = c; // ordered oldest first, so the last match wins
    }
    return latest;
  };

  const rank: Record<ContactStatus, number> = { customer: 3, quoted: 2, client: 1, enquiry: 0 };
  const out: Contact[] = [];
  for (const rs of groups.values()) {
    rs.sort((a, b) => a.at.getTime() - b.at.getTime());
    const emails = [...new Set(rs.map((r) => r.email).filter(Boolean))];
    const phones = [...new Set(rs.map((r) => r.phone).filter(Boolean))];
    const status = rs.reduce<ContactStatus>((s, r) => (rank[r.status] > rank[s] ? r.status : s), "enquiry");
    const consent = consentFor(emails, phones);
    out.push({
      key: (emails[0] ?? phones[0])!,
      name: rs[rs.length - 1].name,
      emails,
      phones,
      sources: [...new Set(rs.map((r) => r.source))],
      status,
      firstSeen: rs[0].at,
      lastSeen: rs[rs.length - 1].at,
      leadIds: rs.flatMap((r) => (r.leadId ? [r.leadId] : [])),
      clientIds: rs.flatMap((r) => (r.clientId ? [r.clientId] : [])),
      consent,
      canMarket: consent ? consent.granted : status === "customer",
    });
  }
  return out.sort((a, b) => b.lastSeen.getTime() - a.lastSeen.getTime());
}

export async function recordConsent(v: { email?: string; phone?: string; granted: boolean; source: string; wording?: string; leadId?: number; userName?: string }) {
  const email = normEmail(v.email ?? "");
  const phone = normPhone(v.phone ?? "");
  if (!email && !phone) return;
  await db.insert(marketingConsents).values({
    email,
    phone,
    granted: v.granted,
    source: v.source,
    wording: (v.wording ?? "").slice(0, 500),
    leadId: v.leadId ?? null,
    userName: v.userName ?? "",
  });
}

const csvCell = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
export const toCsv = (rows: string[][]) => "﻿" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";

function splitName(full: string) {
  const clean = full.replace(/\s*\(.*\)\s*$/, "").trim();
  const parts = clean.split(/\s+/);
  return { first: parts[0] ?? "", last: parts.slice(1).join(" ") };
}

/** Every contact, for your own records. */
export function contactsCsv(list: Contact[]) {
  return toCsv([
    ["Name", "Email", "Phone", "Status", "Came from", "First contact", "Last contact", "Marketing", "Marketing source", "Marketing date"],
    ...list.map((c) => [
      c.name,
      c.emails.join("; "),
      c.phones.join("; "),
      c.status,
      c.sources.join("; "),
      c.firstSeen.toISOString().slice(0, 10),
      c.lastSeen.toISOString().slice(0, 10),
      c.canMarket ? "Yes" : "No",
      c.consent ? `${c.consent.granted ? "opted in" : "opted out"} (${c.consent.source})` : c.status === "customer" ? "paying customer" : "not asked",
      c.consent ? c.consent.createdAt.toISOString().slice(0, 10) : "",
    ]),
  ]);
}

/**
 * Google Ads / Meta Customer Match upload: only people we may market to.
 * One row per email and phone pair, emails lower-case, phones in +27 form.
 * Both platforms hash the data on upload.
 */
export function audienceCsv(list: Contact[]) {
  const rows: string[][] = [["Email", "Phone", "First Name", "Last Name", "Country"]];
  for (const c of list.filter((x) => x.canMarket)) {
    const { first, last } = splitName(c.name);
    const n = Math.max(c.emails.length, c.phones.length, 1);
    for (let i = 0; i < n; i++) rows.push([c.emails[i] ?? "", c.phones[i] ?? "", first, last, "ZA"]);
  }
  return toCsv(rows);
}

/** Latest marketing choice for this email or number, if any. */
export async function latestConsent(email: string, phone: string) {
  const e = normEmail(email);
  const p = normPhone(phone);
  if (!e && !p) return null;
  const rows = await db.select().from(marketingConsents).orderBy(asc(marketingConsents.createdAt));
  return rows.filter((c) => (e && normEmail(c.email) === e) || (p && normPhone(c.phone) === p)).at(-1) ?? null;
}
