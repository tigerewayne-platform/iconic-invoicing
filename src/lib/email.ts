import "server-only";
import { Resend } from "resend";
import type { Settings } from "@/db/schema";
import { LOGO_CID, buildEmailHtml, emailLogo, signatureText, stripSignoffName } from "./emailHtml";

export function emailConfigured() {
  return Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
}

export function appUrl() {
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;
  return (process.env.APP_URL || (vercel ? `https://${vercel}` : "http://localhost:3000")).replace(/\/$/, "");
}

export async function sendEmail(opts: {
  to: string;
  cc?: string;
  /** Send a hidden copy to the business inbox (EMAIL_BCC) so sent documents show up there. */
  copyToInbox?: boolean;
  replyTo?: string;
  subject: string;
  text: string;
  attachment?: { filename: string; content: Buffer };
  /** When given, sends a branded HTML email with the logo and signature from Settings. */
  settings?: Settings;
}) {
  if (!emailConfigured()) throw new Error("Email isn't set up yet. Add RESEND_API_KEY and EMAIL_FROM.");
  const resend = new Resend(process.env.RESEND_API_KEY);
  const to = opts.to.split(/[,;]\s*/).filter(Boolean);
  const inbox = process.env.EMAIL_BCC?.trim();
  const bcc = opts.copyToInbox && inbox && !to.some((t) => t.toLowerCase() === inbox.toLowerCase()) ? [inbox] : undefined;
  const logo = opts.settings ? emailLogo() : null;
  const body = opts.settings ? stripSignoffName(opts.text, opts.settings) : opts.text;
  const attachments: { filename: string; content: Buffer; contentId?: string }[] = [];
  if (opts.attachment) attachments.push({ filename: opts.attachment.filename, content: opts.attachment.content });
  if (logo) attachments.push({ filename: "logo.png", content: logo, contentId: LOGO_CID });
  const { error } = await resend.emails.send({
    from: process.env.EMAIL_FROM!,
    to,
    cc: opts.cc ? opts.cc.split(/[,;]\s*/).filter(Boolean) : undefined,
    bcc,
    replyTo: opts.replyTo || undefined,
    subject: opts.subject,
    text: opts.settings ? `${body}\n\n${signatureText(opts.settings)}` : opts.text,
    html: opts.settings ? buildEmailHtml(body, opts.settings, Boolean(logo)) : undefined,
    attachments: attachments.length ? attachments : undefined,
  });
  if (error) throw new Error(error.message);
}
