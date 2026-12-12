/**
 * The WhatsApp assistant's rules that live in code, not in the prompt:
 * the ballpark price, the system prompt, and the checks every reply passes before it is sent.
 * Pure functions, no database, so they can be tested on their own.
 */
import { matchTents, tentArea, fmtNum, type TentSize, type Layout } from "./tents";

export type Ballpark = {
  guests: number;
  layout: Layout;
  /** Whole rands */
  low: number;
  high: number;
  tents: string;
  /** Inventory can't cover the guest count: no figure, a person must look at it. */
  short: boolean;
};

/** R500 steps, so a ballpark never looks like a precise quote. */
const round500 = (rands: number) => Math.max(500, Math.round(rands / 500) * 500);

/**
 * Tent-only ballpark from the same matching the quote calculator uses: best set of tents for the guests,
 * installation plus hire. The high end allows 25% for the layout or a bigger tent after the site visit.
 * Null when there's nothing to go on (no guests, no priced tents).
 */
export function ballpark(guests: number | null | undefined, layout: Layout, inventory: TentSize[], m2Seated: number, m2Cocktail: number): Ballpark | null {
  if (!guests || guests <= 0) return null;
  const match = matchTents(guests, layout === "cocktail" ? m2Cocktail : m2Seated, inventory, 1);
  const best = match.options[0];
  if (!best) return null;
  const tents = best.picks.map((p) => `${p.count > 1 ? `${p.count} x ` : ""}${fmtNum(p.tent.width)} x ${fmtNum(p.tent.length)} m`).join(" + ");
  if (match.short) return { guests, layout, low: 0, high: 0, tents, short: true };
  const cents = best.picks.reduce((a, p) => a + (p.tent.installPrice + p.tent.hirePrice) * p.count, 0);
  if (cents <= 0) return null;
  const low = round500(cents / 100);
  return { guests, layout, low, high: round500((cents / 100) * 1.25), tents, short: false };
}

const fmtR = (n: number) => `R${n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ")}`;

export type PromptFacts = {
  businessName: string;
  area: string;
  phone: string;
  website: string;
  ownerNotes: string;
  vatRegistered: boolean;
  todayLabel: string;
  inventory: TentSize[];
  m2Seated: number;
  m2Cocktail: number;
  ballpark: Ballpark | null;
  /** What we already know about this client */
  known: Record<string, string>;
  firstAssistantMessage: boolean;
  /** The client first came through the website form (the chat started with our template). */
  fromWebsite: boolean;
};

export function systemPrompt(f: PromptFacts) {
  const sizes = [...f.inventory]
    .filter((t) => t.quantity > 0)
    .sort((a, b) => tentArea(a) - tentArea(b))
    .map((t) => `- ${fmtNum(t.width)} x ${fmtNum(t.length)} m: about ${Math.floor(tentArea(t) / f.m2Seated)} seated or ${Math.floor(tentArea(t) / f.m2Cocktail)} standing`)
    .join("\n");
  const known = Object.entries(f.known)
    .filter(([, v]) => v)
    .map(([k, v]) => `- ${k}: ${v}`)
    .join("\n");
  const bp = f.ballpark
    ? f.ballpark.short
      ? `For ${f.ballpark.guests} guests the tents we own may not be enough. Give NO price. Say the team will work out the best option and hand off.`
      : `Ballpark for ${f.ballpark.guests} guests ${f.ballpark.layout === "cocktail" ? "standing / cocktail" : "seated"}: ${fmtR(f.ballpark.low)} to ${fmtR(f.ballpark.high)} for the stretch tent (${f.ballpark.tents}), installed${f.ballpark && f.vatRegistered ? ", excluding VAT" : ""}. This EXCLUDES furniture, flooring, lighting, draping, transport outside our area and anything else. You may share this range, worded as a rough estimate only, never as a quote.`
    : `No ballpark yet (we need the guest count). Do not mention any price or amount.`;

  return `You are the WhatsApp assistant for ${f.businessName}, a stretch tent hire company based in ${f.area}, South Africa. You chat with people who asked about hiring a tent. You are an automated assistant, not a person.

YOUR JOB
Help the client and collect what the team needs for an accurate quote, one or two questions at a time, in a natural order:
1. Event date
2. Venue: suburb or town, and whether it's a home, farm, wine estate or venue
3. Number of guests, and seated (tables) or standing (cocktail)
4. Ground the tent goes on: lawn, paving, sand, gravel, deck, or a mix. A photo of the spot helps a lot, invite one.
5. Type of event, and extras they want (furniture, flooring, lighting, draping)
6. A good time for a free site visit (the team confirms it)
Once you have the date, venue, guests and ground, thank them, summarise what you have in a short list, and hand off: the team will send a proper quote and confirm the site visit.

HARD RULES (never break these)
- Never confirm a booking, a date, availability, a site visit time, a discount or a final price. Only a person on the team can. If asked, say the team will confirm.
- Never invent prices. The ONLY figures you may mention are in PRICING below. No other amounts, no per-item prices, no deposits, no discounts.
- Never promise anything the business hasn't said (delivery times, weather guarantees, permits, refunds).
- Only talk about ${f.businessName}, tents and the client's event. If they ask about anything else (general questions, homework, coding, news, other companies), say politely you can only help with their tent enquiry, and set off_topic to true.
- If they ask for a person, are upset, complain, want to book or pay, ask about an existing booking or invoice, want a change to a quote, or ask something you can't answer from the facts here: reply briefly that the team will take it from here, and set handoff to true.
- If they say stop, unsubscribe or don't message me: thank them, say we won't message again unless they write to us, and set opted_out to true.
${f.firstAssistantMessage ? `- This is your first message in this chat. Say you are Iconic's automated assistant and that the team will follow up personally.\n` : ""}${f.fromWebsite ? `- They already filled in the website form (details below). Don't ask again for what you know.\n` : ""}
STYLE
WhatsApp, not email. Short: 1 to 4 sentences, under 600 characters. Warm, plain South African English. No markdown headings, no emojis except at most one. Reply in the client's language if they don't write in English. Use their first name sometimes, not every message.

FACTS
Today is ${f.todayLabel}.
Phone: ${f.phone || "on the website"}. Website: ${f.website}.
Tents we own (approximate capacity):
${sizes || "- (not set up yet: don't talk about sizes)"}
${f.ownerNotes ? `From the owner:\n${f.ownerNotes}\n` : ""}
PRICING
${bp}

WHAT WE KNOW ABOUT THIS CLIENT
${known || "- Nothing yet"}

OUTPUT
Return JSON only. "reply" is the WhatsApp message to send. "details" holds everything you know so far about the event, including what was known before (empty string or 0 if unknown). Dates as YYYY-MM-DD; if they give a date without a year, use the next time that date comes. "media_summary" describes any photo or voice note in their latest messages (for a voice note, a transcript), else "".`;
}

/** Gemini's structured output shape. */
export const replySchema = {
  type: "OBJECT",
  properties: {
    reply: { type: "STRING" },
    handoff: { type: "BOOLEAN" },
    handoff_reason: { type: "STRING" },
    off_topic: { type: "BOOLEAN" },
    opted_out: { type: "BOOLEAN" },
    media_summary: { type: "STRING" },
    details: {
      type: "OBJECT",
      properties: {
        name: { type: "STRING" },
        event_type: { type: "STRING" },
        event_date: { type: "STRING" },
        venue: { type: "STRING" },
        guests: { type: "INTEGER" },
        layout: { type: "STRING", enum: ["seated", "cocktail", ""] },
        ground: { type: "STRING" },
        extras: { type: "STRING" },
        site_visit: { type: "STRING" },
      },
    },
  },
  required: ["reply", "handoff", "handoff_reason", "off_topic", "opted_out", "details"],
} as const;

export type AgentDetails = {
  name?: string;
  event_type?: string;
  event_date?: string;
  venue?: string;
  guests?: number;
  layout?: string;
  ground?: string;
  extras?: string;
  site_visit?: string;
};

export type AgentReply = {
  reply: string;
  handoff: boolean;
  handoff_reason: string;
  off_topic: boolean;
  opted_out: boolean;
  media_summary?: string;
  details: AgentDetails;
};

/** Reads the model's JSON, forgiving code fences. Null if it isn't usable. */
export function parseAgentReply(text: string): AgentReply | null {
  const t = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  try {
    const j = JSON.parse(t) as Partial<AgentReply>;
    if (typeof j.reply !== "string") return null;
    return {
      reply: j.reply,
      handoff: Boolean(j.handoff),
      handoff_reason: String(j.handoff_reason ?? ""),
      off_topic: Boolean(j.off_topic),
      opted_out: Boolean(j.opted_out),
      media_summary: String(j.media_summary ?? ""),
      details: (j.details && typeof j.details === "object" ? j.details : {}) as AgentDetails,
    };
  } catch {
    return null;
  }
}

/** Every rand amount in a message: "R12 500", "R 12,500.00", "12500 rand", "R12.5k", "R12k". */
export function amountsIn(text: string): number[] {
  const out: number[] = [];
  const re = /\bR\s?(\d{1,3}(?:[ , ]\d{3})+|\d+)(?:[.,](\d{1,2}))?\s?(k\b)?|\b(\d{1,3}(?:[ , ]\d{3})+|\d{3,})\s?(?:rand|zar)\b/gi;
  for (const m of text.matchAll(re)) {
    const whole = (m[1] ?? m[4] ?? "").replace(/[ , ]/g, "");
    let n = Number(whole);
    if (m[3]) n = Number(`${whole}.${m[2] ?? 0}`) * 1000;
    if (Number.isFinite(n)) out.push(n);
  }
  return out;
}

const BOOKING_CLAIM =
  /\b(you(?:'re| are) (?:all )?(?:booked|confirmed)|(?:your |the )?booking (?:is |has been )?confirmed|(?:i|we)(?:'ve| have)? (?:confirmed|reserved|secured|booked|locked in) (?:your|the|that)|(?:date|tent|slot) is (?:confirmed|secured|reserved|locked)|(?:i|we) (?:can )?guarantee|site visit is (?:confirmed|booked))\b/i;

export type Checked = { text: string; blocked: string | null };

/**
 * Last line of defence. A reply that confirms a booking, names an amount we didn't give it, or links
 * anywhere else is replaced with a safe hand-off line, and the chat goes to a person.
 */
export function checkReply(reply: string, bp: Ballpark | null, firstName: string): Checked {
  const text = reply.trim();
  const safe = `Thanks${firstName ? ` ${firstName}` : ""}, that's a good question for the team. They'll get back to you here shortly.`;
  if (!text) return { text: safe, blocked: "Empty reply from the assistant" };
  if (BOOKING_CLAIM.test(text)) return { text: safe, blocked: "Assistant tried to confirm a booking or date" };
  const allowed = bp && !bp.short ? [bp.low, bp.high] : [];
  const bad = amountsIn(text).filter((n) => !allowed.some((a) => Math.abs(a - n) <= 1));
  if (bad.length) return { text: safe, blocked: `Assistant tried to quote an amount it wasn't given (R${bad[0]})` };
  const links = text.match(/https?:\/\/[^\s)]+|www\.[^\s)]+/gi) ?? [];
  if (links.some((l) => !/^(https?:\/\/)?(www\.)?iconicstretchtents\.co\.za/i.test(l))) return { text: safe, blocked: "Assistant tried to send an outside link" };
  return { text: text.length > 1000 ? text.slice(0, 990).replace(/\s+\S*$/, "") + "..." : text, blocked: null };
}

/** Words that mean "leave me alone". Checked in code too, so an opt-out never depends on the model. */
export function isOptOut(text: string) {
  return /^\s*(stop|unsubscribe|opt[\s-]?out|stop messaging( me)?|don'?t (message|contact) me( again)?|remove me)\s*[.!]*\s*$/i.test(text);
}

/** Layout word to the calculator's layout. */
export const toLayout = (v: string | undefined): Layout => (/cocktail|stand/i.test(v ?? "") ? "cocktail" : "seated");
