import "server-only";
import { randomBytes } from "crypto";
import { and, asc, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  activity,
  catalogItems,
  clients,
  documentLines,
  documents,
  payments,
  settings,
  tents,
  type Document,
} from "@/db/schema";
import { DEFAULT_INVOICE_TERMS, DEFAULT_QUOTE_TERMS } from "./defaults";
import { addDays, todayISO } from "./dates";
import { leadSummary, unseenLeads } from "./leads";

export function newToken() {
  return randomBytes(18).toString("base64url");
}

export async function getSettings() {
  const [s] = await db.select().from(settings).where(eq(settings.id, 1));
  if (s) return s;
  const [created] = await db
    .insert(settings)
    .values({ id: 1, quoteTerms: DEFAULT_QUOTE_TERMS, invoiceTerms: DEFAULT_INVOICE_TERMS })
    .onConflictDoNothing()
    .returning();
  return created ?? (await db.select().from(settings).where(eq(settings.id, 1)))[0];
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Atomically take the next number for a document type. */
export async function nextNumber(tx: Tx, kind: "quote" | "invoice" | "receipt") {
  const col =
    kind === "quote" ? "next_quote_no" : kind === "invoice" ? "next_invoice_no" : "next_receipt_no";
  const prefixCol =
    kind === "quote" ? "quote_prefix" : kind === "invoice" ? "invoice_prefix" : "receipt_prefix";
  const rows = await tx.execute<{ n: number; prefix: string }>(
    sql.raw(`UPDATE settings SET ${col} = ${col} + 1 WHERE id = 1 RETURNING ${col} - 1 AS n, ${prefixCol} AS prefix`),
  );
  const r = rows[0];
  return `${r.prefix}-${r.n}`;
}

export async function logActivity(documentId: number | null, message: string, userName = "") {
  await db.insert(activity).values({ documentId, message, userName });
}

export async function getDocument(id: number) {
  return db.query.documents.findFirst({
    where: eq(documents.id, id),
    with: {
      client: true,
      lines: { orderBy: [asc(documentLines.position)] },
      payments: { orderBy: [asc(payments.paidAt), asc(payments.id)] },
      activity: { orderBy: [desc(activity.createdAt)] },
    },
  });
}
export type FullDocument = NonNullable<Awaited<ReturnType<typeof getDocument>>>;

/** Quotes clients accepted online that nobody has opened yet. */
export async function newAcceptances() {
  return db.query.documents.findMany({
    where: and(eq(documents.type, "quote"), isNotNull(documents.acceptedAt), isNull(documents.acceptedSeenAt)),
    with: { client: true },
    orderBy: [desc(documents.acceptedAt)],
  });
}

export async function markAcceptanceSeen(id: number) {
  await db
    .update(documents)
    .set({ acceptedSeenAt: new Date() })
    .where(and(eq(documents.id, id), isNotNull(documents.acceptedAt), isNull(documents.acceptedSeenAt)));
}

export async function getDocumentByToken(token: string) {
  const d = await db.query.documents.findFirst({ where: eq(documents.publicToken, token) });
  return d ? getDocument(d.id) : undefined;
}

export async function getPayment(id: number) {
  return db.query.payments.findFirst({
    where: eq(payments.id, id),
    with: { invoice: { with: { client: true, payments: true } } },
  });
}
export type FullPayment = NonNullable<Awaited<ReturnType<typeof getPayment>>>;

export async function listDocuments(type: "quote" | "invoice", status?: string, q?: string) {
  const rows = await db
    .select({ doc: documents, client: clients })
    .from(documents)
    .innerJoin(clients, eq(clients.id, documents.clientId))
    .where(
      and(
        eq(documents.type, type),
        q
          ? sql`(${documents.number} ilike ${"%" + q + "%"} or ${clients.name} ilike ${"%" + q + "%"} or ${clients.company} ilike ${"%" + q + "%"} or ${documents.venue} ilike ${"%" + q + "%"})`
          : undefined,
      ),
    )
    .orderBy(desc(documents.issueDate), desc(documents.id));
  const withState = rows.map((r) => ({ ...r, state: displayStatus(r.doc) }));
  if (status === "due-week" || status === "deposit-due") return withState.filter((r) => matchesMoneyFilter(status, r.doc));
  return status ? withState.filter((r) => r.state === status) : withState;
}

/** Status shown in the UI: adds computed "overdue" and "expired". */
export function displayStatus(d: Pick<Document, "type" | "status" | "dueDate" | "total" | "amountPaid">) {
  const today = todayISO();
  if (d.type === "quote") {
    if (d.status === "sent" && d.dueDate && d.dueDate < today) return "expired";
    return d.status;
  }
  if (["sent", "partially_paid"].includes(d.status) && d.dueDate && d.dueDate < today) return "overdue";
  return d.status;
}

export async function listClients(q?: string) {
  const rows = await db
    .select({
      client: clients,
      docCount: sql<number>`(select count(*)::int from documents d where d.client_id = ${clients.id})`,
      outstanding: sql<number>`coalesce((select sum(d.total - d.amount_paid)::int from documents d where d.client_id = ${clients.id} and d.type = 'invoice' and d.status in ('sent','partially_paid')), 0)`,
    })
    .from(clients)
    .where(
      q
        ? sql`(${clients.name} ilike ${"%" + q + "%"} or ${clients.company} ilike ${"%" + q + "%"} or ${clients.email} ilike ${"%" + q + "%"} or ${clients.phone} ilike ${"%" + q + "%"})`
        : undefined,
    )
    .orderBy(asc(clients.name));
  return rows;
}

export async function listTents(activeOnly = false) {
  return db
    .select()
    .from(tents)
    .where(activeOnly ? eq(tents.active, true) : undefined)
    .orderBy(sql`${tents.width} * ${tents.length}`, asc(tents.id));
}

export async function listCatalog(activeOnly = false) {
  return db
    .select()
    .from(catalogItems)
    .where(activeOnly ? eq(catalogItems.active, true) : undefined)
    .orderBy(asc(catalogItems.sortOrder), asc(catalogItems.id));
}

export async function dashboardStats() {
  const today = todayISO();
  const monthStart = today.slice(0, 8) + "01";
  const [r] = await db.execute<{
    outstanding: number;
    overdue: number;
    overdue_count: number;
    open_quotes: number;
    open_quotes_value: number;
    received_month: number;
    invoiced_month: number;
    accepted_month: number;
  }>(sql`
    select
      coalesce((select sum(total - amount_paid) from documents where type='invoice' and status in ('sent','partially_paid')),0)::int as outstanding,
      coalesce((select sum(total - amount_paid) from documents where type='invoice' and status in ('sent','partially_paid') and due_date < ${today}),0)::int as overdue,
      (select count(*) from documents where type='invoice' and status in ('sent','partially_paid') and due_date < ${today})::int as overdue_count,
      (select count(*) from documents where type='quote' and status = 'sent' and (due_date is null or due_date >= ${today}))::int as open_quotes,
      coalesce((select sum(total) from documents where type='quote' and status = 'sent' and (due_date is null or due_date >= ${today})),0)::int as open_quotes_value,
      coalesce((select sum(amount) from payments where paid_at >= ${monthStart}),0)::int as received_month,
      coalesce((select sum(total) from documents where type='invoice' and status <> 'void' and status <> 'draft' and issue_date >= ${monthStart}),0)::int as invoiced_month,
      (select count(*) from documents where type='quote' and accepted_at >= ${monthStart}::date)::int as accepted_month
  `);
  return r;
}

export async function upcomingEvents() {
  const today = todayISO();
  return db
    .select({ doc: documents, client: clients })
    .from(documents)
    .innerJoin(clients, eq(clients.id, documents.clientId))
    .where(
      and(
        sql`${documents.eventDate} >= ${today}`,
        sql`((${documents.type} = 'invoice' and ${documents.status} <> 'void') or (${documents.type} = 'quote' and ${documents.status} = 'accepted'))`,
      ),
    )
    .orderBy(asc(documents.eventDate))
    .limit(8);
}

const MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** First day of the month `offset` months from the month containing `iso`. */
function monthStartISO(iso: string, offset: number) {
  const [y, m] = iso.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + offset, 1));
  return d.toISOString().slice(0, 10);
}

export type MonthPoint = { key: string; label: string; year: number; value: number; count: number; extra: number };

function monthSeries(fromISO: string, months: number) {
  return Array.from({ length: months }, (_, i) => {
    const start = monthStartISO(fromISO, i);
    const [y, m] = start.split("-").map(Number);
    return { key: start.slice(0, 7), label: MONTH_LABELS[m - 1], year: y, value: 0, count: 0, extra: 0 } as MonthPoint;
  });
}

/** Payments received per month (value) and amount invoiced per month (extra), last 12 months incl. this one. */
export async function cashByMonth(): Promise<MonthPoint[]> {
  const today = todayISO();
  const from = monthStartISO(today, -11);
  const series = monthSeries(from, 12);
  const byKey = new Map(series.map((p) => [p.key, p]));
  const paid = await db.execute<{ k: string; total: number; n: number }>(sql`
    select to_char(paid_at, 'YYYY-MM') as k, sum(amount)::int as total, count(*)::int as n
    from payments where paid_at >= ${from} group by 1`);
  for (const r of paid) {
    const p = byKey.get(r.k);
    if (p) { p.value = r.total; p.count = r.n; }
  }
  const invoiced = await db.execute<{ k: string; total: number }>(sql`
    select to_char(issue_date, 'YYYY-MM') as k, sum(total)::int as total
    from documents where type = 'invoice' and status not in ('draft', 'void') and issue_date >= ${from} group by 1`);
  for (const r of invoiced) {
    const p = byKey.get(r.k);
    if (p) p.extra = r.total;
  }
  return series;
}

/**
 * Confirmed work by event month for this month and the next 5: live invoices plus accepted
 * quotes that haven't been invoiced yet (converted quotes are counted through their invoice).
 * value = total booked, extra = still unpaid on those bookings, count = number of events.
 */
export async function bookedByEventMonth(): Promise<MonthPoint[]> {
  const today = todayISO();
  const from = monthStartISO(today, 0);
  const to = monthStartISO(today, 6);
  const series = monthSeries(from, 6);
  const byKey = new Map(series.map((p) => [p.key, p]));
  const rows = await db.execute<{ k: string; total: number; unpaid: number; n: number }>(sql`
    select to_char(event_date, 'YYYY-MM') as k,
           sum(total)::int as total,
           sum(greatest(total - amount_paid, 0))::int as unpaid,
           count(*)::int as n
    from documents
    where event_date >= ${from} and event_date < ${to}
      and ((type = 'invoice' and status not in ('draft', 'void')) or (type = 'quote' and status = 'accepted'))
    group by 1`);
  for (const r of rows) {
    const p = byKey.get(r.k);
    if (p) { p.value = r.total; p.extra = r.unpaid; p.count = r.n; }
  }
  return series;
}

export type AgingBucket = { key: string; label: string; value: number; count: number };

/** Unpaid balance on sent invoices, grouped by how late it is. */
export async function receivablesAging(): Promise<AgingBucket[]> {
  const today = todayISO();
  const [r] = await db.execute<Record<string, number>>(sql`
    with o as (
      select total - amount_paid as owed, (${today}::date - due_date) as late
      from documents where type = 'invoice' and status in ('sent', 'partially_paid') and total > amount_paid
    )
    select
      coalesce(sum(owed) filter (where late is null or late <= 0), 0)::int as current_v,
      count(*) filter (where late is null or late <= 0)::int as current_n,
      coalesce(sum(owed) filter (where late between 1 and 30), 0)::int as d30_v,
      count(*) filter (where late between 1 and 30)::int as d30_n,
      coalesce(sum(owed) filter (where late between 31 and 60), 0)::int as d60_v,
      count(*) filter (where late between 31 and 60)::int as d60_n,
      coalesce(sum(owed) filter (where late > 60), 0)::int as d90_v,
      count(*) filter (where late > 60)::int as d90_n
    from o`);
  return [
    { key: "current", label: "Not due yet", value: r.current_v, count: r.current_n },
    { key: "d30", label: "1 to 30 days late", value: r.d30_v, count: r.d30_n },
    { key: "d60", label: "31 to 60 days late", value: r.d60_v, count: r.d60_n },
    { key: "d90", label: "Over 60 days late", value: r.d90_v, count: r.d90_n },
  ];
}

/** Quotes sent in the last 90 days and what happened to them. */
export async function quoteConversion() {
  const from = addDays(todayISO(), -90);
  const [r] = await db.execute<{ sent: number; won: number; won_value: number; sent_value: number }>(sql`
    select count(*)::int as sent,
           count(*) filter (where status in ('accepted', 'converted'))::int as won,
           coalesce(sum(total) filter (where status in ('accepted', 'converted')), 0)::int as won_value,
           coalesce(sum(total), 0)::int as sent_value
    from documents where type = 'quote' and status <> 'draft' and issue_date >= ${from}`);
  return r;
}

/** What the client must have paid before the event: the deposit if one was asked for, otherwise the full total. */
export function requiredBeforeEvent(d: Pick<Document, "total" | "depositPercent">) {
  return d.depositPercent > 0 ? Math.round((d.total * d.depositPercent) / 100) : d.total;
}

export type EventTag = { tone: "red" | "amber" | "green"; label: string };
export type OverviewAlert = { tone: "green" | "red" | "amber" | "grey"; text: string; href: string };

/** Everything the Overview shows above the charts: alerts, the next 14 days and money to collect. */
export async function overviewActions() {
  const today = todayISO();
  const in2 = addDays(today, 2);
  const in7 = addDays(today, 7);
  const in14 = addDays(today, 14);

  const [rows, accepted, freshLeads] = await Promise.all([
    db
      .select({ doc: documents, client: clients })
      .from(documents)
      .innerJoin(clients, eq(clients.id, documents.clientId))
      .where(
        sql`(${documents.type} = 'invoice' and ${documents.status} in ('draft','sent','partially_paid','paid'))
          or (${documents.type} = 'quote' and ${documents.status} in ('sent','accepted'))`,
      ),
    newAcceptances(),
    unseenLeads(),
  ]);

  const invoices = rows.filter((r) => r.doc.type === "invoice");
  const quotes = rows.filter((r) => r.doc.type === "quote");
  const open = invoices.filter((r) => ["sent", "partially_paid"].includes(r.doc.status));
  const balance = (d: Document) => d.total - d.amountPaid;
  const name = (c: { name: string; company: string }) => c.company || c.name;

  // Next 14 days: invoiced events plus accepted quotes not yet invoiced.
  const events = rows
    .filter(
      (r) =>
        r.doc.eventDate &&
        r.doc.eventDate >= today &&
        r.doc.eventDate <= in14 &&
        (r.doc.type === "invoice" || r.doc.status === "accepted"),
    )
    .sort((a, b) => (a.doc.eventDate! < b.doc.eventDate! ? -1 : 1))
    .map((r) => {
      let tag: EventTag;
      if (r.doc.type === "quote") tag = { tone: "red", label: "Not invoiced" };
      else if (r.doc.amountPaid >= r.doc.total) tag = { tone: "green", label: "Paid" };
      else if (r.doc.amountPaid === 0) tag = { tone: "red", label: r.doc.depositPercent > 0 ? "Deposit due" : "Not paid" };
      else if (r.doc.depositPercent > 0 && r.doc.amountPaid < requiredBeforeEvent(r.doc)) tag = { tone: "red", label: "Deposit due" };
      else tag = { tone: "amber", label: `${formatRands(balance(r.doc))} balance` };
      return { ...r, tag };
    });

  // Money to collect.
  const overdue = open.filter((r) => r.doc.dueDate && r.doc.dueDate < today);
  const dueWeek = open.filter((r) => r.doc.dueDate && r.doc.dueDate >= today && r.doc.dueDate <= in7);
  const depositsUnpaid = open.filter((r) => r.doc.depositPercent > 0 && r.doc.amountPaid < requiredBeforeEvent(r.doc));
  const acceptedQuotes = quotes.filter((r) => r.doc.status === "accepted");
  const sum = (list: typeof rows, f: (d: Document) => number) => list.reduce((a, r) => a + f(r.doc), 0);
  const money = {
    overdue: { value: sum(overdue, balance), count: overdue.length },
    dueWeek: { value: sum(dueWeek, balance), count: dueWeek.length },
    depositsUnpaid: { value: sum(depositsUnpaid, (d) => requiredBeforeEvent(d) - d.amountPaid), count: depositsUnpaid.length },
    acceptedNotInvoiced: { value: sum(acceptedQuotes, (d) => d.total), count: acceptedQuotes.length },
  };

  // Alerts, most urgent first. Each opens the one document, or a filtered list when there are several.
  const alerts: OverviewAlert[] = [];
  const href = (r: (typeof rows)[number]) => `/${r.doc.type === "quote" ? "quotes" : "invoices"}/${r.doc.id}`;

  // New website leads first: speed of reply wins the job.
  if (freshLeads.length === 1) {
    const l = freshLeads[0];
    alerts.push({ tone: "red", text: `New lead: ${l.name}${leadSummary(l) ? `, ${leadSummary(l)}` : ""}`, href: `/leads/${l.id}` });
  } else if (freshLeads.length > 1) {
    alerts.push({ tone: "red", text: `${freshLeads.length} new leads waiting for a reply`, href: "/leads" });
  }

  const atRisk = events.filter((e) => e.doc.eventDate! <= in7 && e.tag.tone === "red");
  for (const e of atRisk) {
    const days = Math.round((Date.parse(e.doc.eventDate!) - Date.parse(today)) / 86400000);
    const when = days === 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`;
    const what = e.doc.type === "quote" ? "quote accepted but not invoiced" : e.tag.label === "Deposit due" ? "deposit not paid" : "not paid";
    alerts.push({ tone: "red", text: `${name(e.client)}: event ${when}, ${what}`, href: href(e) });
  }
  for (const q of accepted) {
    alerts.push({ tone: "green", text: `${q.client.company || q.client.name} accepted ${q.number} · ${formatRands(q.total)}`, href: `/quotes/${q.id}` });
  }
  if (overdue.length === 1) {
    alerts.push({ tone: "amber", text: `${name(overdue[0].client)} is overdue · ${formatRands(money.overdue.value)}`, href: href(overdue[0]) });
  } else if (overdue.length > 1) {
    alerts.push({ tone: "amber", text: `${overdue.length} invoices overdue · ${formatRands(money.overdue.value)}`, href: "/invoices?status=overdue" });
  }
  const expiring = quotes.filter((r) => r.doc.status === "sent" && r.doc.dueDate && r.doc.dueDate >= today && r.doc.dueDate <= in2);
  if (expiring.length === 1) {
    const d = expiring[0].doc.dueDate === today ? "today" : expiring[0].doc.dueDate === addDays(today, 1) ? "tomorrow" : "in 2 days";
    alerts.push({ tone: "grey", text: `${expiring[0].doc.number} for ${name(expiring[0].client)} expires ${d}`, href: href(expiring[0]) });
  } else if (expiring.length > 1) {
    alerts.push({ tone: "grey", text: `${expiring.length} quotes expire in the next 2 days`, href: "/quotes?status=sent" });
  }

  return { alerts, events, money };
}

/** Whole rands for compact labels, e.g. "R 2 522". */
function formatRands(cents: number) {
  return "R " + Math.round(cents / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

/** Extra invoice list filters used by the Overview's money links. */
export function matchesMoneyFilter(filter: string, d: Document) {
  const today = todayISO();
  const isOpen = ["sent", "partially_paid"].includes(d.status);
  if (filter === "due-week") return isOpen && !!d.dueDate && d.dueDate >= today && d.dueDate <= addDays(today, 7);
  if (filter === "deposit-due") return isOpen && d.depositPercent > 0 && d.amountPaid < requiredBeforeEvent(d);
  return false;
}
