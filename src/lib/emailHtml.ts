import "server-only";
import fs from "fs";
import path from "path";
import type { Settings } from "@/db/schema";

const RED = "#FC0101";
const INK = "#2D2A26";
const MUTED = "#7A756C";
const LINE = "#E6E1D8";
const FONT = "Helvetica, Arial, sans-serif";

export const LOGO_CID = "iconic-logo";
const ICONS = { chat: "icon-chat", mail: "icon-mail", web: "icon-web" } as const;
type IconKey = keyof typeof ICONS;

const cache = new Map<string, Buffer | null>();
function readAsset(file: string) {
  if (!cache.has(file)) {
    try {
      cache.set(file, fs.readFileSync(path.join(process.cwd(), "assets/brand", file)));
    } catch {
      cache.set(file, null);
    }
  }
  return cache.get(file) ?? null;
}

/** Logo and contact icons, embedded in the email so they show without "load images". */
export function emailImages(): { filename: string; content: Buffer; contentId: string }[] {
  const files: [string, string][] = [
    ["logo-email.png", LOGO_CID],
    ...Object.values(ICONS).map((id): [string, string] => [`${id}.png`, id]),
  ];
  return files.flatMap(([file, contentId]) => {
    const content = readAsset(file);
    return content ? [{ filename: file, content, contentId }] : [];
  });
}

function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Escapes a line of plain text and turns bare links into clickable ones. */
function linkify(line: string) {
  return esc(line).replace(/https?:\/\/[^\s<]+/g, (url) => `<a href="${url}" style="color:${RED};">${url}</a>`);
}

function websiteHref(site: string) {
  return /^https?:\/\//i.test(site) ? site : `https://${site}`;
}

function digits(n: string) {
  const d = n.replace(/\D/g, "");
  return d.startsWith("0") ? "27" + d.slice(1) : d;
}

function contactLines(st: Settings) {
  const out: { text: string; href: string; icon: IconKey }[] = [];
  const wa = st.whatsapp?.trim() ?? "";
  if (wa) out.push({ text: wa, href: `https://wa.me/${digits(wa)}`, icon: "chat" });
  if (st.phone && (!wa || digits(st.phone) !== digits(wa))) out.push({ text: st.phone, href: `tel:${st.phone.replace(/[^\d+]/g, "")}`, icon: "chat" });
  const email = st.email || process.env.EMAIL_FROM?.match(/<([^>]+)>/)?.[1] || "";
  if (email) out.push({ text: email, href: `mailto:${email}`, icon: "mail" });
  if (st.website) out.push({ text: st.website.replace(/^https?:\/\//i, ""), href: websiteHref(st.website), icon: "web" });
  return out;
}

/** The signature already names the business, so drop it from a "Kind regards," sign-off. */
export function stripSignoffName(text: string, st: Settings) {
  const name = st.businessName.trim();
  if (!name) return text.trim();
  return text.trim().replace(new RegExp(`(regards,?\\s*)\\n\\s*${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`, "i"), "$1");
}

/** Plain-text version of the signature, for email apps that don't show HTML. */
export function signatureText(st: Settings) {
  const lines = [
    ...st.emailSignature.split("\n").map((l) => l.trim()).filter(Boolean),
    st.businessName,
    ...contactLines(st).map((c) => (c.href.startsWith("https://wa.me") ? `WhatsApp: ${c.text}` : c.text)),
    st.address.replace(/\s*\n\s*/g, ", "),
  ].filter(Boolean);
  return `-- \n${lines.join("\n")}`;
}

function signatureHtml(st: Settings, withLogo: boolean) {
  const personal = st.emailSignature
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l, i) => `<div style="font-size:${i === 0 ? 15 : 13}px;${i === 0 ? "font-weight:bold;" : ""}color:${i === 0 ? INK : MUTED};line-height:1.4;">${esc(l)}</div>`)
    .join("");
  const contacts = contactLines(st)
    .map((c) => {
      const icon = withLogo
        ? `<td width="24" style="width:24px;padding:3px 8px 3px 0;vertical-align:middle;"><img src="cid:${ICONS[c.icon]}" width="16" height="16" alt="" style="display:block;width:16px;height:16px;border:0;" /></td>`
        : "";
      return `<tr>${icon}<td style="padding:3px 0;vertical-align:middle;font-family:${FONT};font-size:13px;line-height:16px;"><a href="${esc(c.href)}" style="color:${INK};text-decoration:none;">${esc(c.text)}</a></td></tr>`;
    })
    .join("");
  const address = st.address ? `<div style="font-size:12px;color:${MUTED};margin-top:4px;">${esc(st.address.replace(/\s*\n\s*/g, ", "))}</div>` : "";
  const logo = withLogo
    ? `<td style="padding-right:18px;vertical-align:middle;border-right:3px solid ${RED};"><img src="cid:${LOGO_CID}" width="150" height="90" alt="${esc(st.businessName)}" style="display:block;width:150px;height:auto;border:0;" /></td>`
    : "";
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:28px;border-top:1px solid ${LINE};padding-top:20px;font-family:${FONT};">
  <tr>
    ${logo}
    <td style="padding-left:${withLogo ? 18 : 0}px;vertical-align:middle;font-family:${FONT};">
      ${personal}
      <div style="font-size:14px;font-weight:bold;color:${RED};margin-top:${personal ? 6 : 0}px;">${esc(st.businessName)}</div>
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:8px;">${contacts}</table>
      ${address}
    </td>
  </tr>
</table>`;
}

/** Wraps the plain message the user typed in a simple branded layout with the signature below. */
export function buildEmailHtml(text: string, st: Settings, withLogo: boolean) {
  const paragraphs = text
    .trim()
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 14px;">${p.split("\n").map(linkify).join("<br />")}</p>`)
    .join("\n");
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /></head>
<body style="margin:0;padding:0;background:#ffffff;">
  <div style="max-width:600px;padding:24px 20px;font-family:${FONT};font-size:14px;line-height:1.6;color:${INK};">
${paragraphs}
${signatureHtml(st, withLogo)}
  </div>
</body></html>`;
}
