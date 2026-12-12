import { after } from "next/server";
import { createLead, leadInput, notifyNewLead } from "@/lib/leads";
import { recordConsent } from "@/lib/contacts";
import { startWebsiteLeadChat } from "@/lib/wa-assistant";

/**
 * Website quote form posts here (iconicstretchtents.co.za -> this app).
 * The lead is saved first, the response goes back straight away, and the
 * phone alert and inbox copy are sent right after.
 */

export const maxDuration = 30;

const DEFAULT_ORIGINS = ["https://iconicstretchtents.co.za", "https://www.iconicstretchtents.co.za", "http://localhost:3000"];

function allowedOrigins() {
  const extra = (process.env.LEAD_ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((s) => s.trim().replace(/\/$/, ""))
    .filter(Boolean);
  return [...DEFAULT_ORIGINS, ...extra];
}

function cors(origin: string | null) {
  const h = new Headers({
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Accept",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
    "Cache-Control": "no-store",
  });
  if (origin && allowedOrigins().includes(origin)) h.set("Access-Control-Allow-Origin", origin);
  return h;
}

const json = (body: unknown, status: number, headers: Headers) => {
  headers.set("Content-Type", "application/json");
  return new Response(JSON.stringify(body), { status, headers });
};

export async function OPTIONS(req: Request) {
  return new Response(null, { status: 204, headers: cors(req.headers.get("origin")) });
}

export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  const headers = cors(origin);
  if (origin && !allowedOrigins().includes(origin)) return json({ ok: false, error: "Origin not allowed" }, 403, headers);

  let raw: unknown;
  try {
    const text = await req.text();
    if (text.length > 20000) return json({ ok: false, error: "Too large" }, 413, headers);
    raw = JSON.parse(text);
  } catch {
    return json({ ok: false, error: "Invalid request" }, 400, headers);
  }
  const parsed = leadInput.safeParse(raw);
  if (!parsed.success) return json({ ok: false, error: "Invalid request" }, 400, headers);
  const input = parsed.data;

  // Honeypot filled in: a bot. Pretend it worked so it moves on.
  if (input._gotcha) return json({ ok: true }, 200, headers);
  if (!input.name && !input.phone && !input.email) return json({ ok: false, error: "Please add your name and a phone number or email." }, 422, headers);

  try {
    const { lead, duplicate } = await createLead(input);
    // Only a ticked box is recorded. An unticked box is not an opt-out: it just means they weren't asked again.
    if (input.marketing_consent && !duplicate) {
      await recordConsent({
        email: input.email,
        phone: input.phone,
        granted: true,
        source: "website_form",
        wording: input.consent_text || "Ticked the marketing box on the website quote form",
        leadId: lead.id,
      }).catch((e) => console.error("[lead] consent save failed", e));
    }
    if (!duplicate) {
      after(() => notifyNewLead(lead));
      // WhatsApp assistant (if switched on): first message to their cell within seconds.
      after(() => startWebsiteLeadChat(lead).catch((e) => console.error("[lead] whatsapp start failed", e)));
    }
    return json({ ok: true, id: lead.id }, 200, headers);
  } catch (e) {
    console.error("[lead] save failed", e);
    return json({ ok: false, error: "Could not save your request" }, 500, headers);
  }
}
