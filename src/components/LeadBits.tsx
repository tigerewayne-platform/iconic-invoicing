import type { Lead } from "@/db/schema";

const STATUS: Record<Lead["status"], { label: string; cls: string }> = {
  new: { label: "New", cls: "bg-brand text-white" },
  contacted: { label: "Replied", cls: "bg-sky-50 text-sky-800 ring-1 ring-sky-200" },
  quoted: { label: "Quoted", cls: "bg-amber-50 text-amber-800 ring-1 ring-amber-200" },
  won: { label: "Won", cls: "bg-emerald-600 text-white" },
  lost: { label: "Lost", cls: "bg-zinc-100 text-zinc-500" },
  spam: { label: "Spam", cls: "bg-zinc-100 text-zinc-400 line-through" },
};

export const LEAD_STATUS_LABEL = Object.fromEntries(Object.entries(STATUS).map(([k, v]) => [k, v.label])) as Record<Lead["status"], string>;

export function LeadStatusBadge({ status }: { status: Lead["status"] }) {
  const s = STATUS[status];
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium ${s.cls}`}>{s.label}</span>;
}

/** "4 min ago", "3 h ago", or the date in SA time. */
export function leadAge(d: Date) {
  const mins = Math.round((Date.now() - d.getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  if (mins < 24 * 60) return `${Math.round(mins / 60)} h ago`;
  return saDateTime(d);
}

export function saDateTime(d: Date) {
  return d.toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}
