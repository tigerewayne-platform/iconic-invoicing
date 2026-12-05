"use client";

import { useActionState } from "react";
import { CalendarCheck } from "lucide-react";
import { sendLeadEmail } from "@/app/actions/leads";
import { FormMessage, SubmitButton } from "./forms";

/** Pre-written site visit email. Edit anything, then send with one tap. */
export function SiteVisitEmail({ id, to, subject, body, sentBefore, emailReady }: { id: number; to: string; subject: string; body: string; sentBefore: boolean; emailReady: boolean }) {
  const [state, action] = useActionState(sendLeadEmail, undefined);
  return (
    <section className="card p-5">
      <div className="mb-3 flex items-center gap-2">
        <CalendarCheck size={17} className="text-brand" />
        <h3 className="font-serif text-lg font-semibold text-ink">Offer a site visit</h3>
      </div>
      {!to ? (
        <p className="text-sm text-mute">No email address on this lead. Use WhatsApp or call to book the visit.</p>
      ) : (
        <form action={action} className="space-y-3">
          <input type="hidden" name="id" value={id} />
          <label className="block">
            <span className="label">To</span>
            <input name="to" defaultValue={to} className="input" />
          </label>
          <label className="block">
            <span className="label">Subject</span>
            <input name="subject" defaultValue={subject} className="input" />
          </label>
          <label className="block">
            <span className="label">Message</span>
            <textarea name="body" defaultValue={body} rows={14} className="input font-sans text-sm leading-relaxed" />
          </label>
          <p className="text-xs text-mute">Your signature and logo are added underneath. Replies come to your bookings inbox.</p>
          <FormMessage state={state} />
          {emailReady ? (
            <SubmitButton className="btn-primary w-full sm:w-auto" pendingText="Sending…">
              {sentBefore ? "Send again" : "Send site visit email"}
            </SubmitButton>
          ) : (
            <p className="text-xs text-brand">Email isn&apos;t set up in the app, so this can&apos;t send yet.</p>
          )}
        </form>
      )}
    </section>
  );
}
