import Link from "next/link";
import { Inbox } from "lucide-react";
import { Empty, PageHeader } from "@/components/ui";
import { LeadAlerts } from "@/components/LeadAlerts";
import { LeadStatusBadge, leadAge } from "@/components/LeadBits";
import { leadSummary, listLeads, replySpeed } from "@/lib/leads";
import { vapidPublicKey } from "@/lib/push";

export const metadata = { title: "Leads" };
export const dynamic = "force-dynamic";

const FILTERS = [
  { key: "open", label: "To do" },
  { key: "quoted", label: "Quoted" },
  { key: "won", label: "Won" },
  { key: "lost", label: "Lost" },
  { key: "all", label: "All" },
];

export default async function Leads({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status = "open" } = await searchParams;
  const [rows, speed] = await Promise.all([listLeads(status), replySpeed()]);
  return (
    <>
      <PageHeader eyebrow="Website and WhatsApp" title="Leads" />
      <LeadAlerts publicKey={vapidPublicKey()} />

      {speed.total > 0 ? (
        <p className="mb-4 text-sm text-mute">
          Last 30 days: <span className="font-medium text-ink">{speed.total}</span> lead{speed.total === 1 ? "" : "s"}
          {speed.median !== null ? (
            <>
              , replied in <span className="font-medium text-ink">{speed.median} min</span> on average,{" "}
              <span className="font-medium text-ink">{speed.within5}</span> within 5 minutes
            </>
          ) : null}
          {speed.total - speed.replied > 0 ? <>, {speed.total - speed.replied} not replied to yet</> : null}.
        </p>
      ) : null}

      <div className="mb-4 flex flex-wrap gap-1.5">
        {FILTERS.map((f) => (
          <Link
            key={f.key}
            href={`/leads?status=${f.key}`}
            className={`rounded-full px-3 py-1.5 text-xs font-medium ${status === f.key ? "bg-ink text-cream" : "bg-white text-mute ring-1 ring-line hover:text-ink"}`}
          >
            {f.label}
          </Link>
        ))}
      </div>

      {rows.length === 0 ? (
        <Empty
          title={status === "open" ? "Nothing waiting" : "No leads here"}
          body="Quote requests from iconicstretchtents.co.za land here the moment they are sent."
          action={<Inbox size={28} className="text-sand" />}
        />
      ) : (
        <ul className="card divide-y divide-line/70 overflow-hidden">
          {rows.map((l) => (
            <li key={l.id}>
              <Link href={`/leads/${l.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-paper sm:px-5">
                <span className={`h-2 w-2 shrink-0 rounded-full ${l.seenAt ? "bg-transparent" : "bg-brand"}`} aria-label={l.seenAt ? undefined : "New"} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-ink">
                    {l.name}
                    {l.waId ? (
                      <span className={`ml-2 rounded px-1.5 py-0.5 align-middle text-[10px] font-medium ${l.botMode === "auto" ? "bg-emerald-50 text-emerald-800" : "bg-paper text-mute"}`}>
                        {l.botMode === "auto" ? "Assistant on it" : l.handoffAt ? "Your turn" : "WhatsApp"}
                      </span>
                    ) : null}
                  </p>
                  <p className="truncate text-xs text-mute">{leadSummary(l) || l.phone || l.email}</p>
                </div>
                <div className="shrink-0 text-right">
                  <LeadStatusBadge status={l.status} />
                  <p className="mt-1 text-[11px] text-mute">{leadAge(l.createdAt)}</p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
