import "server-only";
import { and, asc, desc, eq, gte, sql } from "drizzle-orm";
import { db } from "@/db";
import { leads, waMessages, type Lead, type Settings, type WaMessage } from "@/db/schema";
import { getSettings, listTents } from "./data";
import { notifyNewLead, leadSummary } from "./leads";
import { pushToAll } from "./push";
import { recordConsent } from "./contacts";
import { formatDate, todayISO } from "./dates";
import { fetchMedia, markReadTyping, sendTemplate, sendText, toWaId, waConfig, waConfigured, windowOpen } from "./whatsapp";
import { generateJson, geminiConfigured, type GeminiPart } from "./gemini";
import { ballpark, checkReply, isOptOut, parseAgentReply, replySchema, systemPrompt, toLayout, type AgentDetails, type AgentReply } from "./assistant-rules";

/** Most replies the assistant sends in one chat before a person must look at it. */
const MAX_ASSISTANT_REPLIES = 20;
/** Off-topic questions tolerated before the assistant stops answering. */
const MAX_OFF_TOPIC = 3;

export function assistantReady(st: Pick<Settings, "waAssistantEnabled">) {
  return st.waAssistantEnabled && waConfigured() && geminiConfigured();
}

// ---------------------------------------------------------------- webhook

type WaContact = { wa_id: string; profile?: { name?: string } };
type WaInbound = {
  id: string;
  from: string;
  timestamp?: string;
  type: string;
  text?: { body: string };
  button?: { text: string };
  interactive?: { button_reply?: { title: string }; list_reply?: { title: string } };
  image?: { id: string; caption?: string; mime_type?: string };
  audio?: { id: string; mime_type?: string; voice?: boolean };
  video?: { id: string; caption?: string };
  document?: { id: string; caption?: string; filename?: string };
  location?: { latitude: number; longitude: number; name?: string; address?: string };
  sticker?: { id: string };
  reaction?: { emoji?: string };
};
type WaStatus = { id: string; status: string; recipient_id?: string; errors?: { code?: number; title?: string; message?: string }[] };
type WaEcho = { id: string; from: string; to: string; type: string; text?: { body: string }; image?: { caption?: string } };
type Change = {
  field: string;
  value: {
    metadata?: { phone_number_id?: string };
    contacts?: WaContact[];
    messages?: WaInbound[];
    statuses?: WaStatus[];
    message_echoes?: WaEcho[];
  };
};
export type WebhookPayload = { object?: string; entry?: { changes?: Change[] }[] };

function inboundBody(m: WaInbound): { kind: string; body: string; mediaId?: string } {
  switch (m.type) {
    case "text":
      return { kind: "text", body: m.text?.body ?? "" };
    case "button":
      return { kind: "text", body: m.button?.text ?? "" };
    case "interactive":
      return { kind: "text", body: m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? "" };
    case "image":
      return { kind: "image", body: m.image?.caption ?? "", mediaId: m.image?.id };
    case "audio":
      return { kind: "audio", body: "", mediaId: m.audio?.id };
    case "video":
      return { kind: "video", body: m.video?.caption ?? "" };
    case "document":
      return { kind: "document", body: m.document?.caption || m.document?.filename || "" };
    case "location": {
      const l = m.location!;
      return { kind: "location", body: [l.name, l.address, `https://maps.google.com/?q=${l.latitude},${l.longitude}`].filter(Boolean).join(", ") };
    }
    case "reaction":
      return { kind: "reaction", body: m.reaction?.emoji ?? "" };
    default:
      return { kind: m.type || "unknown", body: "" };
  }
}

/** The open lead for this WhatsApp number, or a new one. Leads closed more than 60 days ago start fresh. */
async function leadForWaId(waId: string, profileName: string): Promise<{ lead: Lead; created: boolean }> {
  const cutoff = new Date(Date.now() - 60 * 86400000);
  const fresh = (l: Lead) => !(["won", "lost", "spam"].includes(l.status) && l.createdAt < cutoff);

  const [byWa] = await db.select().from(leads).where(eq(leads.waId, waId)).orderBy(desc(leads.createdAt)).limit(1);
  if (byWa && fresh(byWa)) return { lead: byWa, created: false };

  // A website lead with the same cell number that hasn't been on WhatsApp yet.
  const recent = await db
    .select()
    .from(leads)
    .where(and(eq(leads.waId, ""), gte(leads.createdAt, new Date(Date.now() - 180 * 86400000)), sql`${leads.phone} <> ''`))
    .orderBy(desc(leads.createdAt))
    .limit(500);
  const byPhone = recent.find((l) => toWaId(l.phone) === waId && fresh(l));
  if (byPhone) {
    const [l] = await db.update(leads).set({ waId }).where(eq(leads.id, byPhone.id)).returning();
    return { lead: l, created: false };
  }

  const st = await getSettings();
  const [lead] = await db
    .insert(leads)
    .values({
      name: profileName || `+${waId}`,
      phone: `+${waId}`,
      channel: "whatsapp",
      waId,
      botMode: assistantReady(st) ? "auto" : "human",
      botNotes: profileName ? { profileName } : {},
      source: { utm_source: "whatsapp" },
    })
    .returning();
  return { lead, created: true };
}

/**
 * Saves everything in a webhook and returns the chats the assistant should answer.
 * Safe to call twice with the same payload: messages are keyed on their WhatsApp id.
 */
export async function ingestWebhook(payload: WebhookPayload): Promise<{ leadId: number; messageId: string }[]> {
  const ourNumber = waConfig().phoneNumberId;
  const toAnswer = new Map<number, string>();

  for (const entry of payload.entry ?? []) {
    for (const ch of entry.changes ?? []) {
      const v = ch.value ?? {};
      if (ourNumber && v.metadata?.phone_number_id && v.metadata.phone_number_id !== ourNumber) continue;

      if (ch.field === "messages") {
        for (const m of v.messages ?? []) {
          const contact = v.contacts?.find((c) => c.wa_id === m.from);
          const { lead, created } = await leadForWaId(m.from, contact?.profile?.name?.trim() ?? "");
          const { kind, body, mediaId } = inboundBody(m);
          const at = m.timestamp ? new Date(Number(m.timestamp) * 1000) : new Date();
          const inserted = await db
            .insert(waMessages)
            .values({ leadId: lead.id, direction: "in", author: "client", kind, body, waMessageId: m.id, meta: mediaId ? { mediaId } : {}, createdAt: at })
            .onConflictDoNothing()
            .returning({ id: waMessages.id });
          if (!inserted.length) continue; // Meta retried a message we already have
          await db.update(leads).set({ waLastInboundAt: at }).where(eq(leads.id, lead.id));
          if (created) await notifyNewLead(lead).catch((e) => console.error("[wa] new lead alert failed", e));

          if (kind === "text" && isOptOut(body)) {
            await optOut(lead, m.id);
            continue;
          }
          if (kind === "reaction") continue;
          toAnswer.set(lead.id, m.id);
        }
        for (const s of v.statuses ?? []) {
          const err = s.errors?.[0];
          await db
            .update(waMessages)
            .set({
              status: s.status,
              ...(err ? { meta: sql`${waMessages.meta} || ${JSON.stringify({ error: `${err.code ?? ""} ${err.title ?? err.message ?? ""}`.trim() })}::jsonb` } : {}),
            })
            .where(eq(waMessages.waMessageId, s.id));
          if (s.status === "failed") console.error("[wa] delivery failed", s.id, JSON.stringify(s.errors ?? []));
        }
      }

      // Coexistence: a message typed in the WhatsApp Business app on the phone. That person now has the chat.
      if (ch.field === "smb_message_echoes") {
        for (const e of v.message_echoes ?? []) {
          const { lead } = await leadForWaId(e.to, "");
          const inserted = await db
            .insert(waMessages)
            .values({ leadId: lead.id, direction: "out", author: "phone", kind: e.type, body: e.text?.body ?? e.image?.caption ?? "", waMessageId: e.id, status: "sent" })
            .onConflictDoNothing()
            .returning({ id: waMessages.id });
          if (!inserted.length) continue;
          toAnswer.delete(lead.id);
          await db
            .update(leads)
            .set({
              botMode: "human",
              contactedAt: sql`coalesce(${leads.contactedAt}, now())`,
              status: sql`case when ${leads.status} = 'new' then 'contacted'::lead_status else ${leads.status} end`,
            })
            .where(eq(leads.id, lead.id));
        }
      }
    }
  }
  return [...toAnswer].map(([leadId, messageId]) => ({ leadId, messageId }));
}

async function optOut(lead: Lead, messageId: string) {
  await recordConsent({ phone: lead.phone, granted: false, source: "whatsapp", wording: "Asked us to stop messaging on WhatsApp", leadId: lead.id });
  const wasAuto = lead.botMode === "auto";
  await db.update(leads).set({ botMode: "human", handoffAt: new Date(), handoffReason: "Client asked us to stop messaging" }).where(eq(leads.id, lead.id));
  if (wasAuto) {
    await sendAndLog(lead, "Got it, we won't message you again. If you need a tent later, just send us a message here.", "assistant", { replyTo: messageId });
  }
  await pushToAll({ title: `${lead.name} opted out on WhatsApp`, body: "The assistant has stopped. No more messages to them.", url: `/leads/${lead.id}`, tag: `lead-${lead.id}` });
}

// ---------------------------------------------------------------- sending

export async function sendAndLog(lead: Pick<Lead, "id" | "waId">, text: string, author: "assistant" | "staff", opts: { userName?: string; replyTo?: string; meta?: Record<string, unknown> } = {}) {
  let id = "";
  let error = "";
  try {
    id = await sendText(lead.waId, text, opts.replyTo);
  } catch (e) {
    error = (e as Error).message;
    console.error("[wa] send failed", error);
  }
  await db.insert(waMessages).values({
    leadId: lead.id,
    direction: "out",
    author,
    kind: "text",
    body: text,
    waMessageId: id || null,
    status: error ? "failed" : "sent",
    meta: { ...(opts.meta ?? {}), ...(error ? { error } : {}) },
    userName: opts.userName ?? "",
  });
  if (!error) {
    await db
      .update(leads)
      .set({
        contactedAt: sql`coalesce(${leads.contactedAt}, now())`,
        status: sql`case when ${leads.status} = 'new' then 'contacted'::lead_status else ${leads.status} end`,
      })
      .where(eq(leads.id, lead.id));
  }
  return { id, error };
}

/**
 * First message to a website lead, the moment the form comes in. Needs an approved template
 * (Meta only allows a business to start a chat with one). Their reply opens the chat for the assistant.
 */
export async function startWebsiteLeadChat(lead: Lead) {
  const st = await getSettings();
  const tpl = waConfig().leadTemplate;
  const waId = toWaId(lead.phone);
  // Sent whenever WhatsApp and a template are set up, with or without Gemini: an instant hello either way.
  if (!waConfigured() || !tpl || !waId) return;
  const auto = assistantReady(st);
  const first = lead.name.split(" ")[0] || "there";
  let id = "";
  let error = "";
  try {
    id = await sendTemplate(waId, tpl, waConfig().leadTemplateLang, [first]);
  } catch (e) {
    error = (e as Error).message;
    console.error("[wa] template failed", error);
  }
  await db.insert(waMessages).values({
    leadId: lead.id,
    direction: "out",
    author: "assistant",
    kind: "template",
    body: `Template "${tpl}" sent to ${first}`,
    waMessageId: id || null,
    status: error ? "failed" : "sent",
    meta: error ? { error } : {},
  });
  await db
    .update(leads)
    .set({
      waId,
      botMode: auto ? "auto" : "human",
      ...(error ? {} : { contactedAt: sql`coalesce(${leads.contactedAt}, now())`, status: sql`case when ${leads.status} = 'new' then 'contacted'::lead_status else ${leads.status} end` }),
    })
    .where(eq(leads.id, lead.id));
}

// ---------------------------------------------------------------- assistant turn

const sast = (d: Date) => d.toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

function transcript(history: WaMessage[], businessName: string) {
  const who: Record<string, string> = { client: "Client", assistant: "Assistant (you)", staff: `${businessName} team`, phone: `${businessName} team`, system: "Note" };
  return history
    .map((m) => {
      const extra = (m.meta as { summary?: string }).summary;
      const body = m.kind === "template" ? "[Our first message: thanks for your enquiry, we've got your details and we're on it]" : m.body || `[${m.kind}]`;
      return `[${sast(m.createdAt)}] ${who[m.author] ?? m.author}: ${body}${m.kind !== "text" && m.kind !== "template" ? ` (${m.kind}${extra ? `: ${extra}` : ""})` : ""}`;
    })
    .join("\n");
}

function knownFacts(lead: Lead): Record<string, string> {
  const n = lead.botNotes ?? {};
  return {
    Name: lead.name,
    "Event type": lead.eventType || n.event_type || "",
    "Event date": lead.eventDate ? `${formatDate(lead.eventDate)} (${lead.eventDate})` : "",
    Venue: [lead.area, n.venue && n.venue !== lead.area ? n.venue : ""].filter(Boolean).join(" / "),
    Guests: lead.guests ? String(lead.guests) : "",
    Layout: n.layout ?? "",
    Ground: n.ground ?? "",
    Extras: n.extras ?? "",
    "Site visit preference": n.site_visit ?? "",
    "Website message": lead.message,
  };
}

/** Folds what the assistant learned into the lead. Form answers win over chat guesses for the main fields. */
function leadUpdate(lead: Lead, d: AgentDetails) {
  const set: Partial<Lead> = {};
  const notes: Record<string, string> = { ...(lead.botNotes ?? {}) };
  const today = todayISO();
  if (d.event_date && /^\d{4}-\d{2}-\d{2}$/.test(d.event_date) && d.event_date >= today && !lead.eventDate) set.eventDate = d.event_date;
  if (d.guests && d.guests > 0 && d.guests < 100000 && (!lead.guests || lead.channel === "whatsapp")) set.guests = Math.round(d.guests);
  if (d.venue?.trim()) {
    if (!lead.area) set.area = d.venue.trim().slice(0, 200);
    else if (d.venue.trim().toLowerCase() !== lead.area.toLowerCase()) notes.venue = d.venue.trim().slice(0, 200);
  }
  if (d.event_type?.trim() && !lead.eventType) set.eventType = d.event_type.trim().slice(0, 80);
  if (d.name?.trim() && lead.channel === "whatsapp" && (lead.name === notes.profileName || lead.name.startsWith("+"))) set.name = d.name.trim().slice(0, 120);
  for (const k of ["layout", "ground", "extras", "site_visit"] as const) if (d[k]?.toString().trim()) notes[k] = String(d[k]).trim().slice(0, 300);
  set.botNotes = notes;
  return set;
}

async function askGemini(lead: Lead, st: Settings, history: WaMessage[], media: GeminiPart[]) {
  const inventory = (await listTents(true)).map((t) => ({ id: t.id, width: t.width, length: t.length, installPrice: t.installPrice, hirePrice: t.hirePrice, quantity: t.quantity }));
  const facts = (l: Lead) => ({
    businessName: st.businessName,
    area: st.address.split("\n")[0] || "Cape Town",
    phone: st.whatsapp || st.phone,
    website: st.website,
    ownerNotes: st.waAssistantNotes,
    vatRegistered: st.vatRegistered,
    todayLabel: new Date().toLocaleDateString("en-ZA", { timeZone: "Africa/Johannesburg", weekday: "long", day: "numeric", month: "long", year: "numeric" }),
    inventory,
    m2Seated: st.m2PerGuestSeated,
    m2Cocktail: st.m2PerGuestCocktail,
    known: knownFacts(l),
    firstAssistantMessage: !history.some((m) => m.author === "assistant" && m.kind === "text"),
    fromWebsite: l.channel !== "whatsapp",
  });
  const bpFor = (l: Lead) => ballpark(l.guests, toLayout(l.botNotes?.layout), inventory, st.m2PerGuestSeated, st.m2PerGuestCocktail);

  const run = async (l: Lead) => {
    const bp = bpFor(l);
    const text = await generateJson({
      system: systemPrompt({ ...facts(l), ballpark: bp }),
      parts: [{ text: `Conversation so far (newest last):\n${transcript(history, st.businessName)}\n\nWrite the next message to the client.` }, ...media],
      schema: replySchema,
    });
    const parsed = parseAgentReply(text);
    if (!parsed) throw new Error("Assistant reply was not valid JSON");
    return { parsed, bp };
  };

  let { parsed, bp } = await run(lead);
  // The guest count or layout only just came up: run again with a ballpark it can use.
  const next = { ...lead, ...leadUpdate(lead, parsed.details) } as Lead;
  const nextBp = bpFor(next);
  if (nextBp && (nextBp.low !== bp?.low || nextBp.short !== bp?.short) && !parsed.handoff && !parsed.opted_out) {
    ({ parsed, bp } = await run(next));
  }
  return { parsed, bp };
}

/**
 * Answers the newest message in a chat. Runs after the webhook has replied to Meta.
 * Waits a few seconds first: people send three short messages in a row, and only the last one gets an answer.
 */
export async function runAssistantTurn(leadId: number, triggerMessageId: string, opts: { debounceMs?: number } = {}) {
  const wait = opts.debounceMs ?? Number(process.env.WA_DEBOUNCE_MS ?? 4000);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));

  const [latestIn] = await db
    .select()
    .from(waMessages)
    .where(and(eq(waMessages.leadId, leadId), eq(waMessages.direction, "in")))
    .orderBy(desc(waMessages.createdAt), desc(waMessages.id))
    .limit(1);
  if (!latestIn || latestIn.waMessageId !== triggerMessageId) return { skipped: "newer message" };

  const st = await getSettings();
  const [lead] = await db.select().from(leads).where(eq(leads.id, leadId));
  if (!lead) return { skipped: "no lead" };

  if (lead.botMode !== "auto" || !assistantReady(st)) {
    await pushToAll({ title: `WhatsApp from ${lead.name}`, body: latestIn.body.slice(0, 140) || `[${latestIn.kind}]`, url: `/leads/${lead.id}`, tag: `wa-${lead.id}` });
    return { skipped: lead.botMode !== "auto" ? "person has the chat" : "assistant off" };
  }
  if (!windowOpen(lead.waLastInboundAt)) return { skipped: "24 hour window closed" };

  await markReadTyping(triggerMessageId);

  const history = (
    await db.select().from(waMessages).where(eq(waMessages.leadId, leadId)).orderBy(desc(waMessages.createdAt), desc(waMessages.id)).limit(40)
  ).reverse();

  const sentByAssistant = history.filter((m) => m.author === "assistant" && m.kind === "text").length;
  if (sentByAssistant >= MAX_ASSISTANT_REPLIES) return handOff(lead, "Long chat: the assistant has sent its limit of replies", null);

  // Photos and voice notes since our last reply go to Gemini as they are.
  const lastOut = history.map((m) => m.direction).lastIndexOf("out");
  const unanswered = history.slice(lastOut + 1).filter((m) => m.direction === "in");
  const media: GeminiPart[] = [];
  const withMedia: WaMessage[] = [];
  for (const m of unanswered) {
    const mediaId = (m.meta as { mediaId?: string }).mediaId;
    if (!mediaId || (m.kind !== "image" && m.kind !== "audio") || media.length >= 3) continue;
    const file = await fetchMedia(mediaId);
    if (!file) continue;
    media.push({ text: `Attached: the client's ${m.kind === "audio" ? "voice note" : "photo"} from ${sast(m.createdAt)}` }, { inlineData: { mimeType: file.mime, data: file.data.toString("base64") } });
    withMedia.push(m);
  }

  let result: { parsed: AgentReply; bp: ReturnType<typeof ballpark> };
  try {
    result = await askGemini(lead, st, history, media);
  } catch (e) {
    console.error("[wa] assistant failed", e);
    return handOff(lead, `The assistant couldn't answer (${(e as Error).message.slice(0, 120)})`, null);
  }
  const { parsed, bp } = result;

  const update = leadUpdate(lead, parsed.details);
  const offTopic = Number(lead.botNotes?.offTopicCount ?? 0) + (parsed.off_topic ? 1 : 0);
  update.botNotes = { ...(update.botNotes ?? {}), offTopicCount: String(offTopic) };
  await db.update(leads).set(update).where(eq(leads.id, lead.id));

  if (parsed.media_summary && withMedia.length) {
    const last = withMedia[withMedia.length - 1];
    await db.update(waMessages).set({ meta: { ...last.meta, summary: parsed.media_summary.slice(0, 1000) } }).where(eq(waMessages.id, last.id));
  }

  if (offTopic > MAX_OFF_TOPIC) return handOff({ ...lead, ...update } as Lead, "Kept asking about things other than tents", null, true);

  const first = (update.name ?? lead.name).split(" ")[0].replace(/^\+.*/, "");
  const checked = checkReply(parsed.reply, bp, first);
  const meta = { details: parsed.details, ...(checked.blocked ? { blocked: checked.blocked, original: parsed.reply } : {}) };
  await sendAndLog(lead, checked.text, "assistant", { meta });

  if (parsed.opted_out) {
    await recordConsent({ phone: lead.phone, granted: false, source: "whatsapp", wording: "Asked us to stop messaging on WhatsApp", leadId: lead.id });
    return handOff(lead, "Client asked us to stop messaging", null, true);
  }
  if (checked.blocked) return handOff(lead, checked.blocked, null);
  if (parsed.handoff) return handOff({ ...lead, ...update } as Lead, parsed.handoff_reason || "Ready for a quote", bp);
  return { replied: true };
}

async function handOff(lead: Lead, reason: string, bp: ReturnType<typeof ballpark>, quiet = false) {
  await db.update(leads).set({ botMode: "human", handoffAt: new Date(), handoffReason: reason.slice(0, 300) }).where(eq(leads.id, lead.id));
  const summary = leadSummary(lead);
  const price = bp && !bp.short ? ` Ballpark given: R${bp.low}-R${bp.high}.` : "";
  await pushToAll({
    title: quiet ? `${lead.name}: assistant stopped` : `Your turn: ${lead.name} on WhatsApp`,
    body: `${reason}.${summary ? ` ${summary}.` : ""}${price}`.slice(0, 200),
    url: `/leads/${lead.id}`,
    tag: `wa-${lead.id}`,
  });
  return { handoff: reason };
}

/** Chat history for the lead page, oldest first. */
export async function waHistory(leadId: number) {
  return db.select().from(waMessages).where(eq(waMessages.leadId, leadId)).orderBy(asc(waMessages.createdAt), asc(waMessages.id));
}
