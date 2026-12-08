import Link from "next/link";
import { AlertTriangle, CheckCircle2, Clock, Hourglass, Plus } from "lucide-react";
import {
  bookedByEventMonth,
  cashByMonth,
  dashboardStats,
  displayStatus,
  listDocuments,
  getSettings,
  overviewActions,
  quoteConversion,
  receivablesAging,
} from "@/lib/data";
import { BarList, ChartCard, ColumnChart, rands } from "@/components/charts";
import { formatDate } from "@/lib/dates";
import { formatZAR } from "@/lib/money";
import { PageHeader, Stat, StatusBadge } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { emailConfigured } from "@/lib/email";
import { dueReviewAsks } from "@/lib/reviews";

const ALERT_CLS = {
  red: "bg-red-50 text-red-800 ring-1 ring-red-200",
  green: "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200",
  amber: "bg-amber-50 text-amber-900 ring-1 ring-amber-200",
  grey: "bg-white text-mute ring-1 ring-line",
} as const;
const ALERT_ICON = { red: AlertTriangle, green: CheckCircle2, amber: Clock, grey: Hourglass } as const;
const TAG_CLS = {
  red: "bg-red-50 text-red-700 ring-1 ring-red-200",
  amber: "bg-amber-50 text-amber-800 ring-1 ring-amber-200",
  green: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200",
} as const;

export default async function Dashboard() {
  const user = await requireUser();
  const [stats, actions, invoices, quotes, cash, booked, aging, conv] = await Promise.all([
    dashboardStats(),
    overviewActions(),
    listDocuments("invoice"),
    listDocuments("quote"),
    cashByMonth(),
    bookedByEventMonth(),
    receivablesAging(),
    quoteConversion(),
  ]);
  // Review asks the daily email can't cover (no email on file, or auto-send off): ask on WhatsApp from the invoice.
  const st = await getSettings();
  const autoEmail = st.reviewAutoSend && emailConfigured();
  const manualReviews = (await dueReviewAsks(st)).filter((r) => !autoEmail || !r.client.email.includes("@"));
  const alerts = [
    ...actions.alerts,
    ...manualReviews.slice(0, 3).map((r) => ({
      tone: "grey" as const,
      text: `Ask ${r.client.company || r.client.name} for a Google review`,
      href: `/invoices/${r.doc.id}#review`,
    })),
    ...(manualReviews.length > 3 ? [{ tone: "grey" as const, text: `${manualReviews.length - 3} more clients to ask for a review`, href: "/invoices?status=paid" }] : []),
  ];
  const cashTotal = cash.reduce((a, p) => a + p.value, 0);
  const bestCash = cash.reduce((a, p) => (p.value > a.value ? p : a), cash[0]);
  const bookedTotal = booked.reduce((a, p) => a + p.value, 0);
  const bookedUnpaid = booked.reduce((a, p) => a + p.extra, 0);
  const owedTotal = aging.reduce((a, b) => a + b.value, 0);
  const winRate = conv.sent > 0 ? Math.round((conv.won / conv.sent) * 100) : null;
  const attention = [
    ...invoices.filter((r) => r.state === "overdue"),
    ...quotes.filter((r) => r.state === "accepted"),
    ...invoices.filter((r) => r.state === "draft"),
    ...quotes.filter((r) => r.state === "draft"),
  ].slice(0, 8);

  return (
    <>
      <PageHeader
        eyebrow="Overview"
        title={`Hello, ${user.name.split(" ")[0]}`}
        actions={
          <>
            <Link href="/quotes/new" className="btn-primary">
              <Plus size={16} /> New quote
            </Link>
            <Link href="/invoices/new" className="btn-ghost">
              New invoice
            </Link>
          </>
        }
      />
      {alerts.length > 0 ? (
        <div className="mb-6 flex flex-wrap gap-2" role="list" aria-label="Alerts">
          {alerts.map((al, i) => {
            const Icon = ALERT_ICON[al.tone];
            return (
              <Link key={i} href={al.href} role="listitem" className={`inline-flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition hover:brightness-95 ${ALERT_CLS[al.tone]}`}>
                <Icon size={15} className="shrink-0" />
                {al.text}
              </Link>
            );
          })}
        </div>
      ) : null}

      <div className="mb-8 grid gap-6 lg:grid-cols-5">
        <section className="card lg:col-span-3">
          <div className="flex items-baseline justify-between border-b border-line px-5 py-4">
            <h2 className="font-serif text-xl font-semibold text-ink">Next 14 days</h2>
            <span className="text-xs text-mute">
              {actions.events.length} event{actions.events.length === 1 ? "" : "s"}
            </span>
          </div>
          {actions.events.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-mute">No events booked in the next two weeks.</p>
          ) : (
            <ul className="divide-y divide-line/70">
              {actions.events.map(({ doc, client, tag }) => {
                const d = new Date(doc.eventDate + "T00:00:00Z");
                return (
                  <li key={doc.id}>
                    <Link href={`/${doc.type === "quote" ? "quotes" : "invoices"}/${doc.id}`} className="flex items-center gap-4 px-5 py-3 hover:bg-paper">
                      <div className="w-11 shrink-0 rounded-md bg-ink py-1.5 text-center text-cream">
                        <p className="text-[9px] uppercase tracking-widest text-brand">{d.toLocaleString("en-ZA", { month: "short", timeZone: "UTC" })}</p>
                        <p className="font-serif text-lg font-semibold leading-none">{d.getUTCDate()}</p>
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-ink">{client.company || client.name}</p>
                        <p className="truncate text-xs text-mute">{[doc.eventType, doc.venue].filter(Boolean).join(" · ") || doc.number}</p>
                      </div>
                      <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${TAG_CLS[tag.tone]}`}>{tag.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="card lg:col-span-2">
          <div className="border-b border-line px-5 py-4">
            <h2 className="font-serif text-xl font-semibold text-ink">Money to collect</h2>
          </div>
          <ul className="divide-y divide-line/70">
            {[
              { label: "Overdue", m: actions.money.overdue, href: "/invoices?status=overdue", red: true },
              { label: "Due this week", m: actions.money.dueWeek, href: "/invoices?status=due-week" },
              { label: "Deposits not paid", m: actions.money.depositsUnpaid, href: "/invoices?status=deposit-due" },
              { label: "Accepted, not invoiced", m: actions.money.acceptedNotInvoiced, href: "/quotes?status=accepted" },
            ].map((row) => (
              <li key={row.label}>
                <Link href={row.href} className="flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-paper">
                  <span className={`text-sm ${row.red && row.m.value > 0 ? "font-medium text-brand" : "text-ink"}`}>
                    {row.label}
                    {row.m.count > 0 ? <span className="ml-1.5 text-xs font-normal text-mute">({row.m.count})</span> : null}
                  </span>
                  <span className={`text-sm font-medium ${row.m.value > 0 ? "text-ink" : "text-mute"}`}>{formatZAR(row.m.value)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <Stat label="Outstanding" value={rands(stats.outstanding)} sub="Unpaid on sent invoices" />
        <Stat
          label="Overdue"
          value={rands(stats.overdue)}
          sub={`${stats.overdue_count} invoice${stats.overdue_count === 1 ? "" : "s"} past due`}
          tone={stats.overdue > 0 ? "red" : undefined}
        />
        <Stat label="Open quotes" value={stats.open_quotes} sub={`${rands(stats.open_quotes_value)} waiting on clients`} />
        <Stat label="Received this month" value={rands(stats.received_month)} sub={`${rands(stats.invoiced_month)} invoiced`} />
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <ChartCard
          title="Cash received"
          sub={`Last 12 months · ${rands(cashTotal)} in total`}
          className="lg:col-span-2"
        >
          <ColumnChart
            tableCaption="Cash received per month, last 12 months"
            columns={cash.map((p, i) => ({
              key: p.key,
              label: p.label,
              value: p.value,
              callout: i === cash.length - 1 || (p === bestCash && p.value > 0),
              title: `${p.label} ${p.year}`,
              tip: [
                `${p.count} payment${p.count === 1 ? "" : "s"}`,
                `${rands(p.extra)} invoiced`,
              ],
            }))}
          />
        </ChartCard>

        <ChartCard title="Booked events ahead" sub={`Next 6 months by event date · ${rands(bookedUnpaid)} of ${rands(bookedTotal)} still unpaid`}>
          <ColumnChart
            tableCaption="Booked event value per month, next 6 months"
            columns={booked.map((p, i) => ({
              key: p.key,
              label: p.label,
              value: p.value,
              callout: i === 0,
              title: `${p.label} ${p.year}`,
              tip: [
                `${p.count} event${p.count === 1 ? "" : "s"}`,
                `${rands(p.extra)} still unpaid`,
              ],
            }))}
          />
        </ChartCard>

        <ChartCard
          title="Money owed"
          sub={`${rands(owedTotal)} unpaid on sent invoices`}
          aside={
            <div className="text-right">
              <p className="font-serif text-2xl font-semibold leading-none text-ink">{winRate === null ? "–" : `${winRate}%`}</p>
              <p className="mt-1 text-[10px] uppercase tracking-[0.16em] text-mute">Quotes won, 90 days</p>
              <p className="text-[11px] text-mute">
                {conv.won} of {conv.sent} · {rands(conv.won_value)}
              </p>
            </div>
          }
        >
          <BarList
            tableCaption="Unpaid invoice balance by how late it is"
            bars={aging.map((b) => ({
              key: b.key,
              label: b.label,
              value: b.value,
              tone: b.key === "current" ? "soft" : "strong",
              note: `${b.count} invoice${b.count === 1 ? "" : "s"}`,
            }))}
          />
        </ChartCard>
      </div>

      <div className="mt-6">
        <section className="card">
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <h2 className="font-serif text-xl font-semibold text-ink">Needs attention</h2>
          </div>
          {attention.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-mute">Nothing waiting on you. Nice.</p>
          ) : (
            <ul className="divide-y divide-line/70">
              {attention.map(({ doc, client }) => {
                const st = displayStatus(doc);
                const hint =
                  st === "overdue"
                    ? `Due ${formatDate(doc.dueDate)}, chase payment`
                    : st === "accepted"
                      ? "Accepted, ready to invoice"
                      : "Draft, not sent yet";
                return (
                  <li key={doc.id}>
                    <Link
                      href={`/${doc.type === "quote" ? "quotes" : "invoices"}/${doc.id}`}
                      className="flex items-center gap-4 px-5 py-3.5 hover:bg-paper"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-ink">
                          {client.company || client.name}{" "}
                          <span className="font-normal text-mute">· {doc.number}</span>
                        </p>
                        <p className="text-xs text-mute">{hint}</p>
                      </div>
                      <span className="text-sm text-ink">{formatZAR(doc.total - doc.amountPaid)}</span>
                      <StatusBadge status={st} />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

      </div>
    </>
  );
}
