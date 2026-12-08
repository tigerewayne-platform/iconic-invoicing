"use client";

import { useActionState, useState } from "react";
import { Mail, MessageCircle, Star } from "lucide-react";
import { emailReview, reviewSentByWhatsApp, setReviewOptOut } from "@/app/actions/reviews";
import { FormMessage, SubmitButton } from "./forms";

/** Google review ask for one client, shown on the invoice. */
export function ReviewPanel({
  clientId,
  docId,
  askedOn,
  optOut,
  eventDone,
  autoOn,
  to,
  subject,
  body,
  whatsapp,
  emailReady,
}: {
  clientId: number;
  docId?: number;
  /** Formatted date of the earlier ask, if any */
  askedOn: string | null;
  optOut: boolean;
  eventDone: boolean;
  autoOn: boolean;
  to: string;
  subject: string;
  body: string;
  whatsapp: string | null;
  emailReady: boolean;
}) {
  const [state, action] = useActionState(emailReview, undefined);
  const [open, setOpen] = useState(false);

  const recordWhatsApp = () => {
    const fd = new FormData();
    fd.set("clientId", String(clientId));
    if (docId) fd.set("docId", String(docId));
    void reviewSentByWhatsApp(fd);
  };

  let status: string;
  if (optOut) status = "This client asked not to be asked for reviews.";
  else if (askedOn) status = `Asked on ${askedOn}. Each client is only asked once automatically.`;
  else if (autoOn && emailReady && to)
    status = eventDone ? "Will be emailed in the next daily run." : "Emailed automatically the day after the event once the invoice is paid or part paid.";
  else if (autoOn && !to) status = "No email for this client, so it won't go automatically. Ask on WhatsApp.";
  else status = "Not asked yet.";

  return (
    <section id="review" className="card scroll-mt-20 p-5">
      <h3 className="mb-1 flex items-center gap-2 font-serif text-lg font-semibold text-ink">
        <Star size={16} className="text-amber-500" /> Google review
      </h3>
      <p className="mb-3 text-xs text-mute">{status}</p>
      {!optOut ? (
        <div className="grid grid-cols-1 gap-2">
          {whatsapp ? (
            <a href={whatsapp} target="_blank" rel="noreferrer" className="btn-ghost w-full" onClick={recordWhatsApp}>
              <MessageCircle size={15} className="text-emerald-600" /> {askedOn ? "Ask again on WhatsApp" : "Ask on WhatsApp"}
            </a>
          ) : null}
          <button type="button" className="btn-ghost w-full" onClick={() => setOpen((o) => !o)}>
            <Mail size={15} /> {askedOn ? "Email the ask again" : "Email the ask now"}
          </button>
        </div>
      ) : null}
      {open && !optOut ? (
        <form action={action} className="mt-4 space-y-3 border-t border-line pt-4">
          <input type="hidden" name="clientId" value={clientId} />
          {docId ? <input type="hidden" name="docId" value={docId} /> : null}
          {!emailReady ? (
            <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-900 ring-1 ring-amber-200">
              Email sending isn&apos;t switched on yet (needs a Resend key). Use WhatsApp for now.
            </p>
          ) : null}
          <label className="block">
            <span className="label">To</span>
            <input name="to" className="input" defaultValue={to} required />
          </label>
          <label className="block">
            <span className="label">Subject</span>
            <input name="subject" className="input" defaultValue={subject} />
          </label>
          <label className="block">
            <span className="label">Message</span>
            <textarea name="body" className="input text-xs" rows={10} defaultValue={body} />
          </label>
          <FormMessage state={state} />
          <SubmitButton className="btn-primary w-full" pendingText="Sending…">
            Send review ask
          </SubmitButton>
        </form>
      ) : null}
      <form action={setReviewOptOut} className="mt-3 border-t border-line pt-3">
        <input type="hidden" name="clientId" value={clientId} />
        {docId ? <input type="hidden" name="docId" value={docId} /> : null}
        <input type="hidden" name="optOut" value={optOut ? "0" : "1"} />
        <SubmitButton className="btn-quiet px-0 text-xs hover:text-brand" pendingText="…">
          {optOut ? "Allow review asks again" : "Client opted out? Stop review asks"}
        </SubmitButton>
      </form>
    </section>
  );
}
