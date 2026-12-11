import {
  pgTable,
  serial,
  text,
  integer,
  boolean,
  timestamp,
  date,
  doublePrecision,
  pgEnum,
  uniqueIndex,
  index,
  jsonb,
} from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";

export const roleEnum = pgEnum("role", ["admin", "staff", "leads"]);
export const docTypeEnum = pgEnum("doc_type", ["quote", "invoice"]);
export const docStatusEnum = pgEnum("doc_status", [
  "draft",
  "sent",
  "accepted",
  "declined",
  "converted",
  "partially_paid",
  "paid",
  "void",
]);
export const payMethodEnum = pgEnum("pay_method", ["eft", "cash", "card", "snapscan", "other"]);

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  role: roleEnum("role").notNull().default("staff"),
  /** Sessions issued before this moment are rejected (set on password change/reset). */
  passwordChangedAt: timestamp("password_changed_at", { withTimezone: true }),
  /** Set when an admin gives someone a temporary password: they must pick their own at first sign-in. */
  mustChangePassword: boolean("must_change_password").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** One-time password reset links. Only a SHA-256 hash of the token is stored. */
export const passwordResets = pgTable(
  "password_resets",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("password_resets_token_idx").on(t.tokenHash), index("password_resets_user_idx").on(t.userId)],
);

/** Single-row table (id = 1) holding business details, banking, VAT and numbering. */
export const settings = pgTable("settings", {
  id: integer("id").primaryKey().default(1),
  businessName: text("business_name").notNull().default("Iconic Stretch Tents"),
  legalName: text("legal_name").notNull().default(""),
  regNumber: text("reg_number").notNull().default(""),
  vatRegistered: boolean("vat_registered").notNull().default(false),
  vatNumber: text("vat_number").notNull().default(""),
  vatRate: doublePrecision("vat_rate").notNull().default(15),
  address: text("address").notNull().default("Cape Town, Western Cape"),
  phone: text("phone").notNull().default(""),
  email: text("email").notNull().default(""),
  website: text("website").notNull().default("iconicstretchtents.co.za"),
  bankName: text("bank_name").notNull().default(""),
  accountName: text("account_name").notNull().default(""),
  accountNumber: text("account_number").notNull().default(""),
  branchCode: text("branch_code").notNull().default(""),
  accountType: text("account_type").notNull().default(""),
  quotePrefix: text("quote_prefix").notNull().default("Q"),
  invoicePrefix: text("invoice_prefix").notNull().default("INV"),
  receiptPrefix: text("receipt_prefix").notNull().default("RCT"),
  nextQuoteNo: integer("next_quote_no").notNull().default(1001),
  nextInvoiceNo: integer("next_invoice_no").notNull().default(1001),
  nextReceiptNo: integer("next_receipt_no").notNull().default(1001),
  quoteValidityDays: integer("quote_validity_days").notNull().default(14),
  paymentTermsDays: integer("payment_terms_days").notNull().default(7),
  depositPercent: integer("deposit_percent").notNull().default(50),
  quoteTerms: text("quote_terms").notNull().default(""),
  invoiceTerms: text("invoice_terms").notNull().default(""),
  emailSignature: text("email_signature").notNull().default("Bookings Team"),
  whatsapp: text("whatsapp").notNull().default(""),
  /** Quote calculator: site visit travel. Distance is worked out from this address. */
  siteVisitOrigin: text("site_visit_origin").notNull().default("Century City, Cape Town"),
  /** VAT-exclusive cents per km */
  siteVisitRatePerKm: integer("site_visit_rate_per_km").notNull().default(1042),
  /** Round trips charged per site visit job (out and back = 1) */
  siteVisitRoundTrips: integer("site_visit_round_trips").notNull().default(2),
  /** Floor space per guest used to match guests to tents */
  m2PerGuestSeated: doublePrecision("m2_per_guest_seated").notNull().default(1.5),
  m2PerGuestCocktail: doublePrecision("m2_per_guest_cocktail").notNull().default(1),
  /** Google Business Profile "write a review" link, or a Place ID. Empty = review asks are off. */
  reviewLink: text("review_link").notNull().default("https://g.page/r/Ce0Ju48enKgNEAI/review"),
  /** Email the review ask automatically after the event. */
  reviewAutoSend: boolean("review_auto_send").notNull().default(true),
  /** Days after the event date before the ask goes out. */
  reviewDelayDays: integer("review_delay_days").notNull().default(1),
  /** WhatsApp assistant (Gemini) answers new WhatsApp chats and website leads by itself. Off until switched on. */
  waAssistantEnabled: boolean("wa_assistant_enabled").notNull().default(false),
  /** Extra things the assistant should know (areas served, lead times, what's included). Plain text, written by the owner. */
  waAssistantNotes: text("wa_assistant_notes").notNull().default(""),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const clients = pgTable(
  "clients",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull(),
    company: text("company").notNull().default(""),
    email: text("email").notNull().default(""),
    phone: text("phone").notNull().default(""),
    vatNumber: text("vat_number").notNull().default(""),
    address: text("address").notNull().default(""),
    notes: text("notes").notNull().default(""),
    /** When we first asked this client for a Google review. One ask per client, ever. */
    reviewRequestedAt: timestamp("review_requested_at", { withTimezone: true }),
    /** Never ask this client for a review. */
    reviewOptOut: boolean("review_opt_out").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("clients_name_idx").on(t.name)],
);

export const catalogItems = pgTable("catalog_items", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  category: text("category").notNull().default("Extras"),
  unit: text("unit").notNull().default("each"),
  /** VAT-exclusive price in cents */
  unitPrice: integer("unit_price").notNull().default(0),
  active: boolean("active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
});

/** Tents the business owns, used to match a guest count to a tent or set of tents. */
export const tents = pgTable("tents", {
  id: serial("id").primaryKey(),
  /** Metres */
  width: doublePrecision("width").notNull(),
  length: doublePrecision("length").notNull(),
  /** VAT-exclusive cents */
  installPrice: integer("install_price").notNull().default(0),
  /** VAT-exclusive cents. 0 = no hire line is added, only installation. */
  hirePrice: integer("hire_price").notNull().default(0),
  /** How many of this size are owned */
  quantity: integer("quantity").notNull().default(1),
  active: boolean("active").notNull().default(true),
}, (t) => [uniqueIndex("tents_size_idx").on(t.width, t.length)]);

export const documents = pgTable(
  "documents",
  {
    id: serial("id").primaryKey(),
    type: docTypeEnum("type").notNull(),
    number: text("number").notNull(),
    status: docStatusEnum("status").notNull().default("draft"),
    clientId: integer("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "restrict" }),
    issueDate: date("issue_date", { mode: "string" }).notNull(),
    /** Quote: valid until. Invoice: due date. */
    dueDate: date("due_date", { mode: "string" }),
    eventDate: date("event_date", { mode: "string" }),
    eventType: text("event_type").notNull().default(""),
    venue: text("venue").notNull().default(""),
    reference: text("reference").notNull().default(""),
    notes: text("notes").notNull().default(""),
    terms: text("terms").notNull().default(""),
    vatEnabled: boolean("vat_enabled").notNull().default(false),
    vatRate: doublePrecision("vat_rate").notNull().default(15),
    /** VAT-exclusive discount in cents */
    discount: integer("discount").notNull().default(0),
    subtotal: integer("subtotal").notNull().default(0),
    vatAmount: integer("vat_amount").notNull().default(0),
    total: integer("total").notNull().default(0),
    amountPaid: integer("amount_paid").notNull().default(0),
    /** Invoice only: share of the total requested as deposit (percent), 0 = full amount */
    depositPercent: integer("deposit_percent").notNull().default(0),
    sourceQuoteId: integer("source_quote_id"),
    publicToken: text("public_token").notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    acceptedBy: text("accepted_by").notNull().default(""),
    /** When staff first opened a quote the client accepted online. Null = new, shows as an alert. */
    acceptedSeenAt: timestamp("accepted_seen_at", { withTimezone: true }),
    createdById: integer("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("documents_type_number_idx").on(t.type, t.number),
    uniqueIndex("documents_token_idx").on(t.publicToken),
    index("documents_client_idx").on(t.clientId),
  ],
);

export const documentLines = pgTable(
  "document_lines",
  {
    id: serial("id").primaryKey(),
    documentId: integer("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    position: integer("position").notNull().default(0),
    description: text("description").notNull(),
    details: text("details").notNull().default(""),
    quantity: doublePrecision("quantity").notNull().default(1),
    unit: text("unit").notNull().default("each"),
    /** VAT-exclusive cents */
    unitPrice: integer("unit_price").notNull().default(0),
    lineTotal: integer("line_total").notNull().default(0),
  },
  (t) => [index("lines_doc_idx").on(t.documentId)],
);

export const payments = pgTable(
  "payments",
  {
    id: serial("id").primaryKey(),
    receiptNumber: text("receipt_number").notNull().unique(),
    invoiceId: integer("invoice_id")
      .notNull()
      .references(() => documents.id, { onDelete: "restrict" }),
    amount: integer("amount").notNull(),
    method: payMethodEnum("method").notNull().default("eft"),
    reference: text("reference").notNull().default(""),
    paidAt: date("paid_at", { mode: "string" }).notNull(),
    notes: text("notes").notNull().default(""),
    publicToken: text("public_token").notNull().unique(),
    createdById: integer("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("payments_invoice_idx").on(t.invoiceId)],
);

export const activity = pgTable(
  "activity",
  {
    id: serial("id").primaryKey(),
    documentId: integer("document_id").references(() => documents.id, { onDelete: "cascade" }),
    message: text("message").notNull(),
    userName: text("user_name").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("activity_doc_idx").on(t.documentId)],
);

export const leadStatusEnum = pgEnum("lead_status", ["new", "contacted", "quoted", "won", "lost", "spam"]);

/** Quote requests from the website form. Saved the moment the visitor presses send. */
export const leads = pgTable(
  "leads",
  {
    id: serial("id").primaryKey(),
    status: leadStatusEnum("status").notNull().default("new"),
    name: text("name").notNull(),
    email: text("email").notNull().default(""),
    phone: text("phone").notNull().default(""),
    area: text("area").notNull().default(""),
    eventDate: date("event_date", { mode: "string" }),
    eventType: text("event_type").notNull().default(""),
    guests: integer("guests"),
    message: text("message").notNull().default(""),
    /** Page the form was sent from */
    pageUrl: text("page_url").notNull().default(""),
    /** Ad and campaign tags captured when the visitor landed (gclid, fbclid, utm_*) */
    source: jsonb("source").$type<Record<string, string>>().notNull().default({}),
    clientId: integer("client_id").references(() => clients.id, { onDelete: "set null" }),
    quoteId: integer("quote_id").references(() => documents.id, { onDelete: "set null" }),
    /** When someone first opened the lead in the app. Null = new, shows as an alert. */
    seenAt: timestamp("seen_at", { withTimezone: true }),
    /** When someone first replied (WhatsApp, call or quote). Used for speed-to-lead. */
    contactedAt: timestamp("contacted_at", { withTimezone: true }),
    /** When the visitor ticked "I accept the Terms and Conditions" on the website form. Null = not recorded (older leads, imports). */
    termsAcceptedAt: timestamp("terms_accepted_at", { withTimezone: true }),
    /** Which version of the website terms they accepted, e.g. the page's "last updated" date. */
    termsVersion: text("terms_version").notNull().default(""),
    /** website | whatsapp | import */
    channel: text("channel").notNull().default("website"),
    /** WhatsApp number in international digits (27821234567). Set once the lead has a WhatsApp chat. */
    waId: text("wa_id").notNull().default(""),
    /** auto = the assistant replies, human = a person has the chat, off = never started */
    botMode: text("bot_mode").notNull().default("off"),
    /** When the assistant passed the chat to a person, and why. */
    handoffAt: timestamp("handoff_at", { withTimezone: true }),
    handoffReason: text("handoff_reason").notNull().default(""),
    /** Last message from the client on WhatsApp. Free-form replies are only allowed for 24 hours after it. */
    waLastInboundAt: timestamp("wa_last_inbound_at", { withTimezone: true }),
    /** What the assistant learned that has no column of its own: layout, ground, venue name, extras wanted. */
    botNotes: jsonb("bot_notes").$type<Record<string, string>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("leads_created_idx").on(t.createdAt), index("leads_status_idx").on(t.status), index("leads_wa_idx").on(t.waId)],
);

/** Every WhatsApp message in and out, per lead. */
export const waMessages = pgTable(
  "wa_messages",
  {
    id: serial("id").primaryKey(),
    leadId: integer("lead_id")
      .notNull()
      .references(() => leads.id, { onDelete: "cascade" }),
    /** in = from the client, out = from us */
    direction: text("direction").notNull(),
    /** client | assistant | staff (sent from this app) | phone (sent from the WhatsApp Business app) | system */
    author: text("author").notNull(),
    /** text, template, image, audio, document, ... */
    kind: text("kind").notNull().default("text"),
    body: text("body").notNull().default(""),
    /** WhatsApp message id. Unique, so a webhook Meta sends twice is only saved once. */
    waMessageId: text("wa_message_id"),
    /** sent, delivered, read, failed (outgoing only) */
    status: text("status").notNull().default(""),
    /** Media id, error details, what the assistant extracted, etc. */
    meta: jsonb("meta").$type<Record<string, unknown>>().notNull().default({}),
    userName: text("user_name").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("wa_messages_lead_idx").on(t.leadId, t.createdAt), uniqueIndex("wa_messages_wamid_idx").on(t.waMessageId)],
);

/** What was sent to a lead from the app (site visit email etc.), so the lead page shows the full history. */
export const leadMessages = pgTable(
  "lead_messages",
  {
    id: serial("id").primaryKey(),
    leadId: integer("lead_id")
      .notNull()
      .references(() => leads.id, { onDelete: "cascade" }),
    channel: text("channel").notNull().default("email"),
    toAddress: text("to_address").notNull().default(""),
    subject: text("subject").notNull().default(""),
    body: text("body").notNull(),
    userName: text("user_name").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("lead_messages_lead_idx").on(t.leadId)],
);

/**
 * Marketing permission, as a log: every opt-in or opt-out is a new row, and the
 * latest row for an email or phone number wins. Kept separate from leads and
 * clients so one person's choice follows them whichever way they reached us.
 */
export const marketingConsents = pgTable(
  "marketing_consents",
  {
    id: serial("id").primaryKey(),
    email: text("email").notNull().default(""),
    phone: text("phone").notNull().default(""),
    granted: boolean("granted").notNull(),
    /** website_form, import, staff */
    source: text("source").notNull(),
    /** The exact words the person agreed to, or a staff note */
    wording: text("wording").notNull().default(""),
    leadId: integer("lead_id").references(() => leads.id, { onDelete: "set null" }),
    userName: text("user_name").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("consents_email_idx").on(t.email), index("consents_phone_idx").on(t.phone)],
);

/** Phones and browsers that asked for lead alerts. */
export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    userAgent: text("user_agent").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("push_endpoint_idx").on(t.endpoint)],
);

export const clientsRelations = relations(clients, ({ many }) => ({ documents: many(documents) }));
export const documentsRelations = relations(documents, ({ one, many }) => ({
  client: one(clients, { fields: [documents.clientId], references: [clients.id] }),
  lines: many(documentLines),
  payments: many(payments),
  activity: many(activity),
}));
export const linesRelations = relations(documentLines, ({ one }) => ({
  document: one(documents, { fields: [documentLines.documentId], references: [documents.id] }),
}));
export const paymentsRelations = relations(payments, ({ one }) => ({
  invoice: one(documents, { fields: [payments.invoiceId], references: [documents.id] }),
}));
export const activityRelations = relations(activity, ({ one }) => ({
  document: one(documents, { fields: [activity.documentId], references: [documents.id] }),
}));

export type User = typeof users.$inferSelect;
export type Settings = typeof settings.$inferSelect;
export type Client = typeof clients.$inferSelect;
export type Tent = typeof tents.$inferSelect;
export type CatalogItem = typeof catalogItems.$inferSelect;
export type Document = typeof documents.$inferSelect;
export type DocumentLine = typeof documentLines.$inferSelect;
export type Payment = typeof payments.$inferSelect;
export type Lead = typeof leads.$inferSelect;
export type LeadMessage = typeof leadMessages.$inferSelect;
export type WaMessage = typeof waMessages.$inferSelect;
export type MarketingConsent = typeof marketingConsents.$inferSelect;
