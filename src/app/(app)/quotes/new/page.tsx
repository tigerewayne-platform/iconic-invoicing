import { DocumentEditor } from "@/components/DocumentEditor";
import { PageHeader } from "@/components/ui";
import { editorProps, type EditorPrefill } from "@/lib/editor-data";
import { getLead } from "@/lib/leads";

export const metadata = { title: "New quote" };

export default async function Page({ searchParams }: { searchParams: Promise<{ client?: string; lead?: string }> }) {
  const { client, lead: leadParam } = await searchParams;
  const lead = leadParam ? await getLead(Number(leadParam)) : null;
  const prefill: EditorPrefill | undefined = lead
    ? {
        leadId: lead.id,
        eventDate: lead.eventDate ?? "",
        eventType: lead.eventType,
        venue: lead.area,
        notes: lead.guests ? `For about ${lead.guests} guests.` : "",
        guests: lead.guests ?? undefined,
      }
    : undefined;
  const props = await editorProps("quote", undefined, client ? Number(client) : (lead?.clientId ?? undefined), prefill);
  return (
    <>
      <PageHeader back={lead ? { href: `/leads/${lead.id}`, label: "Lead" } : { href: "/quotes", label: "Quotes" }} eyebrow="New" title="New quote" />
      <DocumentEditor {...props} />
    </>
  );
}
