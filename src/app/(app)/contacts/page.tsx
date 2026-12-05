import Link from "next/link";
import { Download, Search } from "lucide-react";
import { Empty, PageHeader, Stat } from "@/components/ui";
import { ImportContacts } from "@/components/ImportContacts";
import { listContacts, type Contact } from "@/lib/contacts";
import { setMarketing } from "@/app/actions/contacts";
import { formatDate } from "@/lib/dates";

export const metadata = { title: "Contacts" };
export const dynamic = "force-dynamic";

const STATUS: Record<Contact["status"], { label: string; cls: string }> = {
  customer: { label: "Customer", cls: "bg-emerald-600 text-white" },
  quoted: { label: "Quoted", cls: "bg-amber-50 text-amber-800 ring-1 ring-amber-200" },
  client: { label: "Client", cls: "bg-line/60 text-mute" },
  enquiry: { label: "Enquiry", cls: "bg-sky-50 text-sky-800 ring-1 ring-sky-200" },
};

const FILTERS = [
  { key: "all", label: "Everyone" },
  { key: "market", label: "OK to market" },
  { key: "customer", label: "Customers" },
  { key: "enquiry", label: "Enquiries" },
];

function marketingLabel(c: Contact) {
  if (c.consent) return c.consent.granted ? `Yes, ${c.consent.source === "website_form" ? "ticked on website" : c.consent.source === "staff" ? `recorded by ${c.consent.userName || "staff"}` : "imported"}` : "No, opted out";
  return c.status === "customer" ? "Yes, paying customer" : "Not asked";
}

export default async function Contacts({ searchParams }: { searchParams: Promise<{ q?: string; f?: string }> }) {
  const { q = "", f = "all" } = await searchParams;
  const all = await listContacts();
  const needle = q.trim().toLowerCase();
  const rows = all.filter((c) => {
    if (f === "market" && !c.canMarket) return false;
    if (f === "customer" && c.status !== "customer") return false;
    if (f === "enquiry" && c.status !== "enquiry") return false;
    if (!needle) return true;
    return [c.name, ...c.emails, ...c.phones].join(" ").toLowerCase().includes(needle) || c.phones.some((p) => p.replace(/\D/g, "").includes(needle.replace(/\D/g, "") || "~"));
  });
  const canMarket = all.filter((c) => c.canMarket).length;
  const customers = all.filter((c) => c.status === "customer").length;

  return (
    <>
      <PageHeader
        eyebrow="Everyone who got in touch"
        title="Contacts"
        actions={
          <>
            <a href="/api/contacts/export?type=all" className="btn-ghost">
              <Download size={15} /> All contacts CSV
            </a>
            <a href="/api/contacts/export?type=audience" className="btn-dark" title="Only people who opted in or are paying customers">
              <Download size={15} /> Ad audience CSV
            </a>
          </>
        }
      />

      <div className="mb-6 grid grid-cols-3 gap-3 sm:gap-4">
        <Stat label="Contacts" value={all.length} />
        <Stat label="OK to market" value={canMarket} sub="Opted in, or paying customers" />
        <Stat label="Customers" value={customers} />
      </div>

      <p className="mb-4 text-xs leading-relaxed text-mute">
        The ad audience file is for Google Ads and Meta Customer Match. It only holds people who ticked the marketing box, said yes, or have paid you, and
        leaves out anyone who opted out. Under POPIA, people who only enquired can be answered about their enquiry, but not marketed to without their yes.
      </p>

      <ImportContacts />

      <form className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative sm:w-72">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-sand" />
          <input name="q" defaultValue={q} placeholder="Search name, email, number" className="input pl-9" />
          <input type="hidden" name="f" value={f} />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map((x) => (
            <Link
              key={x.key}
              href={`/contacts?f=${x.key}${q ? `&q=${encodeURIComponent(q)}` : ""}`}
              className={`rounded-full px-3 py-1.5 text-xs font-medium ${f === x.key ? "bg-ink text-cream" : "bg-white text-mute ring-1 ring-line hover:text-ink"}`}
            >
              {x.label}
            </Link>
          ))}
        </div>
      </form>

      {rows.length === 0 ? (
        <Empty title={q ? "Nothing matches" : "No contacts yet"} body="Website enquiries and clients on quotes and invoices show up here." />
      ) : (
        <ul className="card divide-y divide-line/70 overflow-hidden">
          {rows.map((c) => {
            const href = c.clientIds.length ? `/clients/${c.clientIds[0]}` : `/leads/${c.leadIds[c.leadIds.length - 1]}`;
            const st = STATUS[c.status];
            return (
              <li key={c.key} className="grid gap-2 px-4 py-3 sm:grid-cols-12 sm:items-center sm:px-5">
                <div className="min-w-0 sm:col-span-5">
                  <Link href={href} className="font-medium text-ink hover:text-brand">
                    {c.name}
                  </Link>{" "}
                  <span className={`ml-1 inline-flex rounded-full px-2 py-0.5 align-middle text-[10px] font-medium ${st.cls}`}>{st.label}</span>
                  <p className="truncate text-xs text-mute">{[...c.emails, ...c.phones].join(" · ")}</p>
                </div>
                <div className="text-xs text-mute sm:col-span-3">
                  {c.sources.join(", ")}
                  <span className="block">Last: {formatDate(c.lastSeen.toISOString())}</span>
                </div>
                <div className="flex items-center justify-between gap-2 sm:col-span-4 sm:justify-end">
                  <span className={`text-xs ${c.canMarket ? "text-emerald-700" : "text-mute"}`}>{marketingLabel(c)}</span>
                  <form action={setMarketing}>
                    <input type="hidden" name="email" value={c.emails[0] ?? ""} />
                    <input type="hidden" name="phone" value={c.phones[0] ?? ""} />
                    <input type="hidden" name="granted" value={c.canMarket ? "no" : "yes"} />
                    <button className="btn-quiet py-1 text-xs underline" title={c.canMarket ? "Record that they don't want marketing" : "Record that they said yes to marketing"}>
                      {c.canMarket ? "Opt out" : "They said yes"}
                    </button>
                  </form>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
