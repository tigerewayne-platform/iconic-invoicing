"use client";

import { useActionState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { Bot, Hand, Send } from "lucide-react";
import { handBackChat, sendWhatsAppReply, takeOverChat } from "@/app/actions/whatsapp";
import { FormMessage, SubmitButton } from "./forms";

export type ChatLine = {
  id: number;
  direction: string;
  author: string;
  kind: string;
  body: string;
  status: string;
  at: string;
  userName: string;
  note: string;
};

const WHO: Record<string, string> = { client: "", assistant: "Assistant", staff: "You", phone: "From your phone", system: "Note" };

/** The WhatsApp conversation on a lead, with who has the chat and a reply box. Refreshes every 15 seconds. */
export function WhatsAppChat({
  id,
  name,
  lines,
  mode,
  handoffReason,
  canReply,
  assistantOn,
}: {
  id: number;
  name: string;
  lines: ChatLine[];
  mode: string;
  handoffReason: string;
  canReply: boolean;
  assistantOn: boolean;
}) {
  const router = useRouter();
  const [state, action] = useActionState(sendWhatsAppReply, undefined);
  const form = useRef<HTMLFormElement>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = setInterval(() => router.refresh(), 15000);
    return () => clearInterval(t);
  }, [router]);
  useEffect(() => {
    if (state?.ok) form.current?.reset();
  }, [state]);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [lines.length]);

  const auto = mode === "auto";
  return (
    <section className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3">
        <p className="label m-0">WhatsApp with {name.split(" ")[0]}</p>
        {auto ? (
          <form action={takeOverChat}>
            <input type="hidden" name="id" value={id} />
            <button className="btn-dark py-1.5 text-xs">
              <Hand size={14} /> Take over
            </button>
          </form>
        ) : assistantOn ? (
          <form action={handBackChat}>
            <input type="hidden" name="id" value={id} />
            <button className="btn-ghost py-1.5 text-xs">
              <Bot size={14} /> Hand back to assistant
            </button>
          </form>
        ) : null}
      </div>
      <p className={`px-5 py-2 text-xs ${auto ? "bg-emerald-50 text-emerald-800" : "bg-paper text-mute"}`}>
        {auto ? "The assistant is answering. Take over to reply yourself." : handoffReason ? `You have the chat. ${handoffReason}.` : "You have the chat. The assistant won't reply."}
      </p>
      <div className="max-h-[28rem] space-y-2 overflow-y-auto bg-[#efeae2] px-4 py-4">
        {lines.length === 0 ? <p className="text-center text-xs text-mute">No WhatsApp messages yet.</p> : null}
        {lines.map((m) => {
          const out = m.direction === "out";
          return (
            <div key={m.id} className={`flex ${out ? "justify-end" : "justify-start"}`}>
              <div className={`max-w-[85%] rounded-lg px-3 py-2 text-sm shadow-sm ${out ? (m.author === "assistant" ? "bg-[#d9fdd3]" : "bg-[#cfe9ff]") : "bg-white"}`}>
                {out ? <p className="mb-0.5 text-[11px] font-medium text-mute">{m.author === "staff" && m.userName ? m.userName : WHO[m.author] ?? m.author}</p> : null}
                {m.kind !== "text" ? <p className="text-[11px] uppercase tracking-wide text-mute">{m.kind === "audio" ? "Voice note" : m.kind}</p> : null}
                {m.body ? <p className="whitespace-pre-wrap leading-snug text-ink">{m.body}</p> : null}
                {m.note ? <p className="mt-1 text-xs italic text-mute">{m.note}</p> : null}
                <p className={`mt-1 text-right text-[10px] ${m.status === "failed" ? "text-brand" : "text-mute"}`}>
                  {m.at}
                  {out && m.status ? ` · ${m.status}` : ""}
                </p>
              </div>
            </div>
          );
        })}
        <div ref={end} />
      </div>
      <form ref={form} action={action} className="flex items-end gap-2 border-t border-line p-3">
        <input type="hidden" name="id" value={id} />
        <textarea
          name="text"
          rows={2}
          className="input flex-1 text-sm"
          disabled={!canReply}
          placeholder={canReply ? (auto ? "Typing here takes over from the assistant" : "Reply on WhatsApp") : "Over 24 hours since their last message: use WhatsApp now above"}
        />
        <SubmitButton className="btn-primary" pendingText="…">
          <Send size={15} />
        </SubmitButton>
      </form>
      <div className="px-3 pb-3">
        <FormMessage state={state} />
      </div>
    </section>
  );
}
