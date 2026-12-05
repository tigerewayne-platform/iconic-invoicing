"use client";

import { Mail, MessageCircle, Phone } from "lucide-react";
import { markLeadContacted } from "@/app/actions/leads";

/** WhatsApp / Call / Email buttons. Tapping one records the first reply time. */
export function LeadContact({ id, waHref, phone, email, emailSubject }: { id: number; waHref: string; phone: string; email: string; emailSubject: string }) {
  const mark = () => {
    markLeadContacted(id).catch(() => {});
  };
  return (
    <div className="flex flex-wrap gap-2">
      {waHref ? (
        <a href={waHref} target="_blank" rel="noopener" onClick={mark} className="btn bg-[#25D366] text-white hover:brightness-95">
          <MessageCircle size={16} /> WhatsApp now
        </a>
      ) : null}
      {phone ? (
        <a href={`tel:${phone.replace(/\s/g, "")}`} onClick={mark} className="btn-dark">
          <Phone size={16} /> Call
        </a>
      ) : null}
      {email ? (
        <a href={`mailto:${email}?subject=${encodeURIComponent(emailSubject)}`} onClick={mark} className="btn-ghost">
          <Mail size={16} /> Email
        </a>
      ) : null}
    </div>
  );
}
