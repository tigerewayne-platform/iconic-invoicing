import "server-only";
import { createHmac, timingSafeEqual } from "crypto";

/**
 * WhatsApp Cloud API (Meta). Only what the lead assistant needs:
 * send text, send an approved template, mark read with a typing bubble, fetch media.
 */

const env = (k: string) => process.env[k]?.trim() || "";

/**
 * Two ways in: straight to Meta's Cloud API, or through 360dialog (a Meta partner, needed to keep the
 * number on the WhatsApp Business app at the same time: "coexistence"). 360dialog passes Meta's
 * webhooks and API through unchanged, apart from the address, the key header and webhook signing.
 */
export type WaProvider = "meta" | "360dialog";

export function waConfig() {
  const provider: WaProvider = env("WHATSAPP_PROVIDER") === "360dialog" || (env("D360_API_KEY") && !env("WHATSAPP_ACCESS_TOKEN")) ? "360dialog" : "meta";
  return {
    provider,
    d360Key: env("D360_API_KEY"),
    /** 360dialog doesn't sign webhooks: it sends this secret in a header we choose instead. */
    webhookSecret: env("WHATSAPP_WEBHOOK_SECRET"),
    d360Base: (env("D360_API_BASE") || "https://waba-v2.360dialog.io").replace(/\/$/, ""),
    token: env("WHATSAPP_ACCESS_TOKEN"),
    phoneNumberId: env("WHATSAPP_PHONE_NUMBER_ID"),
    appSecret: env("WHATSAPP_APP_SECRET"),
    verifyToken: env("WHATSAPP_VERIFY_TOKEN"),
    version: env("WHATSAPP_GRAPH_VERSION") || "v26.0",
    base: (env("WHATSAPP_API_BASE") || "https://graph.facebook.com").replace(/\/$/, ""),
    /** Approved template for the first message to a website lead, e.g. "lead_first_reply". Empty = don't message website leads first. */
    leadTemplate: env("WHATSAPP_LEAD_TEMPLATE"),
    leadTemplateLang: env("WHATSAPP_LEAD_TEMPLATE_LANG") || "en",
  };
}

export function waConfigured() {
  const c = waConfig();
  if (c.provider === "360dialog") return Boolean(c.d360Key && c.webhookSecret.length >= 16);
  return Boolean(c.token && c.phoneNumberId && c.appSecret && c.verifyToken);
}

export const WEBHOOK_SECRET_HEADER = "x-iconic-webhook-secret";

/** Is this webhook really from Meta (signed body) or 360dialog (our secret header)? */
export function validWebhook(rawBody: string, headers: Headers) {
  const c = waConfig();
  if (c.provider === "360dialog") {
    const got = Buffer.from(headers.get(WEBHOOK_SECRET_HEADER) ?? "");
    const want = Buffer.from(c.webhookSecret);
    return want.length >= 16 && got.length === want.length && timingSafeEqual(got, want);
  }
  return validSignature(rawBody, headers.get("x-hub-signature-256"));
}

/** Checks Meta's X-Hub-Signature-256 header against the raw request body. */
export function validSignature(rawBody: string, header: string | null) {
  const secret = waConfig().appSecret;
  if (!secret || !header?.startsWith("sha256=")) return false;
  const want = Buffer.from("sha256=" + createHmac("sha256", secret).update(rawBody, "utf8").digest("hex"));
  const got = Buffer.from(header);
  return got.length === want.length && timingSafeEqual(got, want);
}

/** Any phone format to WhatsApp's international digits: "082 123 4567" -> "27821234567". "" if it doesn't look like a number. */
export function toWaId(phone: string) {
  let d = phone.replace(/[^\d+]/g, "");
  if (d.startsWith("+")) d = d.slice(1);
  else if (d.startsWith("00")) d = d.slice(2);
  else if (d.startsWith("0") && d.length === 10) d = "27" + d.slice(1);
  else if (d.length === 9 && /^[6-8]/.test(d)) d = "27" + d;
  d = d.replace(/\D/g, "");
  return d.length >= 10 && d.length <= 15 ? d : "";
}

export class WaError extends Error {
  constructor(
    message: string,
    public code?: number,
    public details?: unknown,
  ) {
    super(message);
  }
}

function authHeaders(): Record<string, string> {
  const c = waConfig();
  return c.provider === "360dialog" ? { "D360-API-KEY": c.d360Key } : { Authorization: `Bearer ${c.token}` };
}

/** Where a Graph path goes: Meta wants /{version}/{phone id}/messages, 360dialog just /messages. */
function apiUrl(path: string) {
  const c = waConfig();
  if (c.provider === "360dialog") return `${c.d360Base}/${path.replace(/^[^/]*\/messages$/, "messages")}`;
  return `${c.base}/${c.version}/${path}`;
}

async function call(path: string, body: unknown) {
  const res = await fetch(apiUrl(path), {
    method: "POST",
    headers: { ...authHeaders(), "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  const json = (await res.json().catch(() => ({}))) as { messages?: { id: string }[]; error?: { message?: string; code?: number } };
  if (!res.ok || json.error) throw new WaError(json.error?.message || `WhatsApp API ${res.status}`, json.error?.code, json.error);
  return json;
}

/** Free-form text. Only works within 24 hours of the client's last message. Returns the WhatsApp message id. */
export async function sendText(to: string, text: string, replyTo?: string) {
  const json = await call(`${waConfig().phoneNumberId}/messages`, {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to,
    type: "text",
    text: { body: text.slice(0, 4000), preview_url: false },
    ...(replyTo ? { context: { message_id: replyTo } } : {}),
  });
  return json.messages?.[0]?.id ?? "";
}

/** An approved template (needed to message someone first, or after the 24 hour window). Body variables in order. */
export async function sendTemplate(to: string, name: string, lang: string, bodyParams: string[]) {
  const json = await call(`${waConfig().phoneNumberId}/messages`, {
    messaging_product: "whatsapp",
    to,
    type: "template",
    template: {
      name,
      language: { code: lang },
      ...(bodyParams.length ? { components: [{ type: "body", parameters: bodyParams.map((t) => ({ type: "text", text: t.slice(0, 60) })) }] } : {}),
    },
  });
  return json.messages?.[0]?.id ?? "";
}

/** Blue ticks plus the "typing..." bubble while the assistant thinks. Best effort. */
export async function markReadTyping(messageId: string) {
  try {
    await call(`${waConfig().phoneNumberId}/messages`, {
      messaging_product: "whatsapp",
      status: "read",
      message_id: messageId,
      typing_indicator: { type: "text" },
    });
  } catch (e) {
    console.error("[wa] mark read failed", (e as Error).message);
  }
}

/** Downloads a voice note, photo or document the client sent. Null if it's too big or fails. */
export async function fetchMedia(mediaId: string, maxBytes = 15 * 1024 * 1024): Promise<{ mime: string; data: Buffer } | null> {
  const c = waConfig();
  try {
    const metaRes = await fetch(apiUrl(mediaId), { headers: authHeaders(), signal: AbortSignal.timeout(10000) });
    const meta = (await metaRes.json()) as { url?: string; mime_type?: string; file_size?: number };
    if (!meta.url || (meta.file_size ?? 0) > maxBytes) return null;
    // 360dialog serves Meta's media through its own host.
    const fileUrl = c.provider === "360dialog" ? meta.url.replace(/^https:\/\/lookaside\.fbsbx\.com/, c.d360Base) : meta.url;
    const file = await fetch(fileUrl, { headers: authHeaders(), signal: AbortSignal.timeout(20000) });
    if (!file.ok) return null;
    const data = Buffer.from(await file.arrayBuffer());
    if (data.length > maxBytes) return null;
    return { mime: (meta.mime_type || file.headers.get("content-type") || "application/octet-stream").split(";")[0], data };
  } catch (e) {
    console.error("[wa] media fetch failed", (e as Error).message);
    return null;
  }
}

/** True while free-form replies are allowed (24 hours after the client's last message). */
export function windowOpen(lastInbound: Date | null | undefined, now = Date.now()) {
  return Boolean(lastInbound && now - lastInbound.getTime() < 24 * 3600 * 1000 - 60 * 1000);
}

/** 360dialog only: points the number's webhooks at this app, with our secret header. */
export async function register360Webhook(url: string) {
  const c = waConfig();
  const res = await fetch(`${c.d360Base}/v1/configs/webhook`, {
    method: "POST",
    headers: { "D360-API-KEY": c.d360Key, "Content-Type": "application/json" },
    body: JSON.stringify({ url, headers: { [WEBHOOK_SECRET_HEADER]: c.webhookSecret } }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new WaError(`360dialog said ${res.status}: ${(await res.text()).slice(0, 200)}`);
}
