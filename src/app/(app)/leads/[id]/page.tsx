import Link from "next/link";
import { notFound } from "next/navigation";
import { FileSignature } from "lucide-react";
import { PageHeader } from "@/components/ui";
import { LeadContact } from "@/components/LeadContact";
import { LEAD_STATUS_LABEL, LeadStatusBadge, leadAge, saDateTime } from "@/components/LeadBits";
import { requireUser } from "@/lib/auth";
import { formatDate } from "@/lib/dates";
import { firstReplyMessage, getLead, leadHistory, leadSummary, markLeadSeen, minutesToReply, siteVisitDraft, whatsappNumber } from "@/lib/leads";
import { emailConfigured } from "@/lib/email";
import { todayISO } from "@/lib/dates";
import { SiteVisitEmail } from "@/components/SiteVisitEmail";
import { latestConsent } from "@/lib/contacts";
import { deleteLead, quoteFromLead, setLeadStatus } from "@/app/actions/leads";
import { ConfirmButton } from "@/components/forms";
import type { Lead } from "@/db/schema";
import { WhatsAppChat } from "@/components/WhatsAppChat";
import { assistantReady, waHistory } from "@/lib/wa-assistant";
import { windowOpen } from "@/lib/whatsapp";
import { getSettings } from "@/lib/data";

export const metadata = { title: "Lead" };
export const dynamic = "force-dynamic";

/** Where the lead came from, in plain words. */
function channel(src: Record<string, string>) {
  if (src.gclid || src.gbraid || src.wbraid) return "Google Ads";
  if (src.fbclid || /facebook|instagram|meta/i.test(src.utm_source ?? "")) return "Meta (Facebook / Instagram)";
  if (src.utm_source) return [src.utm_source, src.utm_medium].filter(Boolean).join(" / ");
  if (src.referrer) {
    try {
      const host = new URL(src.referrer).hostname.replace(/^www\./, "");
      if (/google\./.test(host)) return "Google search";
      return host;
    } catch {
      return src.referrer;
    }
  }
  return "Direct / unknown";
}

const NEXT_STATUSES: Lead["status"][] = ["contacted", "quoted", "won", "lost", "spam"];

export default async function LeadPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser({ leads: true });
  const leadsOnly = user.role === "leads";
  const lead = await getLead(Number((await params).id));
  if (!lead) notFound();
  if (!lead.seenAt) await markLeadSeen(lead.id);

  const wa = whatsappNumber(lead.phone);
  const waHref = wa ? `https://wa.me/${wa}?text=${encodeURIComponent(firstReplyMessage(lead, user.name.split(" ")[0]))}` : "";
  const replied = minutesToReply(lead);
  const [history, consent, chat, st] = await Promise.all([leadHistory(lead.id), latestConsent(lead.email, lead.phone), waHistory(lead.id), getSettings()]);
  const notes = lead.botNotes ?? {};
  const chatLines = chat.map((m) => {
    const meta = m.meta as { summary?: string; blocked?: string; error?: string };
    return {
      id: m.id,
      direction: m.direction,
      author: m.author,
      kind: m.kind,
      body: m.body,
      status: m.status,
      at: saDateTime(m.createdAt),
      userName: m.userName,
      note: [meta.summary, meta.blocked ? `Held back: ${meta.blocked}` : "", meta.error ? `Error: ${meta.error}` : ""].filter(Boolean).join(" · "),
    };
  });
  const draft = siteVisitDraft(lead, todayISO());
  const src = lead.source ?? {};

  const rows: [string, React.ReactNode][] = [
    ["Phone", lead.phone || "Not given"],
    ["Email", lead.email || "Not given"],
    ["Where", lead.area || "Not given"],
    ["Event date", lead.eventDate ? formatDate(lead.eventDate) : "Not given"],
    ["Guests", lead.guests ?? "Not sure yet"],
    ...(notes.layout ? [["Layout", notes.layout] as [string, React.ReactNode]] : []),
    ...(notes.ground ? [["Ground", notes.ground] as [string, React.ReactNode]] : []),
    ...(notes.venue ? [["Venue (chat)", notes.venue] as [string, React.ReactNode]] : []),
    ...(notes.extras ? [["Extras", notes.extras] as [string, React.ReactNode]] : []),
    ...(notes.site_visit ? [["Site visit", `${notes.site_visit} (asked for, not confirmed)`] as [string, React.ReactNode]] : []),
    ...(lead.eventType ? [["Event", lead.eventType] as [string, React.ReactNode]] : []),
    ["Sent", `${saDateTime(lead.createdAt)} (${leadAge(lead.createdAt)})`],
    ["First reply", replied === null ? "Not yet" : replied === 0 ? "Under a minute" : `${replied} min after it came in`],
    ["Came from", src.import ? "Imported" : lead.channel === "whatsapp" ? "WhatsApp message" : channel(src)],
    ["Marketing", consent ? (consent.granted ? `Yes, ${consent.source === "website_form" ? "ticked the box on the website" : "recorded"} ${saDateTime(consent.createdAt)}` : "No, opted out") : "Not asked: reply about their enquiry only"],
    ["Terms", lead.termsAcceptedAt ? `Accepted on the website ${saDateTime(lead.termsAcceptedAt)}${lead.termsVersion ? ` (version ${lead.termsVersion})` : ""}` : "Not recorded"],
    ...(src.utm_campaign ? [["Campaign", src.utm_campaign] as [string, React.ReactNode]] : []),
    ...(lead.pageUrl ? [["Page", lead.pageUrl.replace(/^https?:\/\/(www\.)?/, "")] as [string, React.ReactNode]] : []),
  ];

  return (
    <>
      <PageHeader
        back={{ href: "/leads", label: "Leads" }}
        eyebrow={leadSummary(lead) || "Website lead"}
        title={
          <>
            {lead.name} <LeadStatusBadge status={lead.status} />
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {lead.message ? (
            <section className="card border-l-4 border-l-brand p-5">
              <p className="label">Their message</p>
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-ink">{lead.message}</p>
            </section>
          ) : null}

          <section className="card p-5">
            <p className="label">Reply first</p>
            <LeadContact id={lead.id} waHref={waHref} phone={lead.phone} email={lead.email} emailSubject="Your stretch tent quote" />
            {waHref ? <p className="mt-3 text-xs text-mute">WhatsApp opens with a short hello ready to send, so they know you&apos;re on it while you build the quote.</p> : null}
          </section>

          {lead.waId ? (
            <WhatsAppChat
              id={lead.id}
              name={lead.name}
              lines={chatLines}
              mode={lead.botMode}
              handoffReason={lead.handoffReason}
              canReply={windowOpen(lead.waLastInboundAt)}
              assistantOn={assistantReady(st)}
            />
          ) : null}

          <section className="card overflow-hidden">
            <dl className="divide-y divide-line/70 text-sm">
              {rows.map(([k, v]) => (
                <div key={k} className="grid grid-cols-3 gap-3 px-5 py-3">
                  <dt className="text-mute">{k}</dt>
                  <dd className="col-span-2 break-words text-ink">{v}</dd>
                </div>
              ))}
            </dl>
          </section>

          <SiteVisitEmail id={lead.id} to={lead.email} subject={draft.subject} body={draft.body} sentBefore={history.length > 0} emailReady={emailConfigured()} />

          {history.length ? (
            <section className="card overflow-hidden">
              <p className="label border-b border-line px-5 pb-3 pt-4">Sent to {lead.name.split(" ")[0]}</p>
              <ul className="divide-y divide-line/70">
                {history.map((m) => (
                  <li key={m.id} className="px-5 py-4">
                    <details>
                      <summary className="cursor-pointer list-none text-sm">
                        <span className="font-medium text-ink">{m.subject || "Message"}</span>
                        <span className="block text-xs text-mute">
                          {m.channel === "email" ? "Email" : m.channel} to {m.toAddress} · {saDateTime(m.createdAt)}
                          {m.userName ? ` · by ${m.userName}` : ""}
                        </span>
                      </summary>
                      <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-ink">{m.body}</p>
                    </details>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>

        <div className="space-y-6">
          {leadsOnly ? null : (
            <section className="card p-5">
              <p className="label">Quote</p>
            {lead.quoteId ? (
              <Link href={`/quotes/${lead.quoteId}`} className="btn-dark w-full">
                <FileSignature size={16} /> Open the quote
              </Link>
            ) : (
              <form action={quoteFromLead}>
                <input type="hidden" name="id" value={lead.id} />
                <button className="btn-primary w-full">
                  <FileSignature size={16} /> Make a quote
                </button>
              </form>
            )}
              <p className="mt-2 text-xs text-mute">Adds them as a client and fills in the date, venue and guests.</p>
            </section>
          )}

          <section className="card p-5">
            <p className="label">Mark as</p>
            <div className="flex flex-wrap gap-2">
              {NEXT_STATUSES.filter((s) => s !== lead.status).map((s) => (
                <form key={s} action={setLeadStatus}>
                  <input type="hidden" name="id" value={lead.id} />
                  <input type="hidden" name="status" value={s} />
                  <button className="btn-ghost py-1.5 text-xs">{LEAD_STATUS_LABEL[s]}</button>
                </form>
              ))}
            </div>
          </section>

          {user.role === "admin" ? (
            <section className="card p-5">
              <p className="label">Delete</p>
              <form action={deleteLead}>
                <input type="hidden" name="id" value={lead.id} />
                <ConfirmButton className="btn-ghost w-full py-1.5 text-xs hover:text-brand" message={`Delete ${lead.name}'s lead for good? This can't be undone.`}>
                  Delete this lead
                </ConfirmButton>
              </form>
              <p className="mt-2 text-xs text-mute">For tests, duplicates and spam. Any client or quote made from it stays.</p>
            </section>
          ) : null}
        </div>
      </div>
    </>
  );
}
