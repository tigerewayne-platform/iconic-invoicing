# Iconic Billing

Quotes, invoices and receipts for Iconic Stretch Tents. Separate from the marketing site, same brand.

**Flow:** quote → client accepts online (or you mark it accepted) → convert to invoice with a deposit % → record each payment → a numbered receipt is issued for every payment. Every document has a branded A4 PDF, an email option, a WhatsApp share and a client link.

## What's in it

- **Quotes** with line items from a price catalogue (packages, extras, services), discount, deposit %, validity date, event details. Status: draft, sent, accepted, declined, expired, invoiced.
- **Client link** (`/p/<token>`) where the client can view, download the PDF and accept the quote by typing their name. Acceptance is logged.
- **Invoices** converted from a quote in one click (lines copied, quote locked) or created from scratch. Deposit due now and balance before installation shown on the PDF. Overdue is calculated from the due date. Invoices are never deleted, only voided, so numbering stays sequential.
- **Receipts** created by recording a payment (EFT, cash, card, SnapScan). Partial payments supported. Invoice flips to part paid / paid automatically.
- **Clients** with history and amounts owing.
- **Overview** with outstanding, overdue, open quotes, cash received this month, and upcoming events.
- **Google review asks**: the day after an event on a paid or part-paid invoice, the client gets one email with the review link (daily Vercel Cron at 10:00 SAST). Every client gets the same ask, no filtering for happy clients, which Google forbids. Clients without an email show on the Overview for a one-tap WhatsApp ask. Each client is asked once, can opt out, and events older than 30 days are never emailed automatically.
- **WhatsApp assistant (Gemini)**: answers WhatsApp messages and new website leads by itself, 24/7. It asks for the event date, venue, guests, seated or standing, and the ground (and reads venue photos and voice notes), gives a tent-only ballpark worked out from your tent prices, saves everything on the lead, then hands the chat to you with a phone alert. It never confirms a booking, a date, a site visit or a final price: those checks run in code on every reply, not only in the prompt. Take over or hand back from the lead page, or (with coexistence) just reply from your phone.
- **Settings**: business and banking details, VAT switch (off: plain "Invoice"; on: "Tax Invoice" with VAT number and 15%), number prefixes and next numbers, default terms, team logins (admin / staff).

## Stack

Next.js 16 (App Router, server actions), Postgres via Drizzle ORM, `@react-pdf/renderer` for PDFs, Resend for email (optional), Tailwind v4. Fonts and colours match iconicstretchtents.co.za (Cormorant Garamond, Lexend, #FC0101, #0D0D0D, #F5F2ED).

## Deploy on Vercel

1. Import this repo as a new Vercel project.
2. Storage tab → add a **Neon Postgres** database to the project. It sets `DATABASE_URL` for you.
3. Add environment variables:
   - `AUTH_SECRET`: a long random string (`openssl rand -base64 32`)
   - `APP_URL`: the public URL, e.g. `https://billing.iconicstretchtents.co.za`
   - Optional: `GOOGLE_MAPS_API_KEY` (Routes API enabled) for site visit distances. Without it the app uses free OpenStreetMap routing.
   - Optional email: `RESEND_API_KEY` and `EMAIL_FROM` (an address on a domain verified in Resend)
   - `CRON_SECRET`: a long random string. Turns on the daily Google review emails.
4. Deploy. The build runs the database migrations and seeds the catalogue automatically.
5. Open the site, you'll land on **first-time setup** to create the admin login. Then fill in Settings (banking details first) and set catalogue prices.
6. Optional: add the domain `billing.iconicstretchtents.co.za` under Domains.

## WhatsApp assistant

What it needs from you, once. Two ways to connect the number:

**A. Keep the number on the WhatsApp Business app as well (coexistence, what Iconic uses).** Meta only allows this through a partner, here 360dialog.
1. The number must have been on the WhatsApp Business app for at least 7 days (30 is better), must not be linked to the Meta Business Suite inbox or Meta Business AI, and the app must be opened at least every 13 days.
2. Sign up at [hub.360dialog.com](https://hub.360dialog.com), connect the number with the "keep using the WhatsApp Business app" option, scan the QR code from the phone, and accept the chat sync. Create an API key.
3. In Vercel add `WHATSAPP_PROVIDER=360dialog`, `D360_API_KEY`, and `WHATSAPP_WEBHOOK_SECRET` (any random string, 16+ characters). Redeploy.
4. Settings > WhatsApp assistant > **Connect WhatsApp webhook**. Send the number a WhatsApp from another phone: it shows on Leads.

**B. Straight to Meta's Cloud API (the number leaves the phone app).** Create a Meta Business app with WhatsApp, then in Vercel add `WHATSAPP_ACCESS_TOKEN` (permanent System User token with `whatsapp_business_messaging`), `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN`. In WhatsApp > Configuration set the callback URL `https://<this app>/api/public/whatsapp` with that verify token and subscribe to `messages`.

Then, either way:

- **First-message template** (optional, for website leads). In WhatsApp Manager (or the 360dialog hub) create a Utility template, e.g. name `lead_first_reply`, body: *"Hi {{1}}, thanks for your stretch tent enquiry with Iconic Stretch Tents. We've got your details and we're on it. If you have photos of the spot where the tent will go, send them here."* It works with or without the assistant. Once approved, set `WHATSAPP_LEAD_TEMPLATE=lead_first_reply`. Meta only lets a business start a chat with a template; their reply opens a 24 hour window for free-form replies.
- **Gemini** (when you want the assistant to answer): `GEMINI_API_KEY` from Google AI Studio, on a paid tier so chats aren't used for training. Then Settings > WhatsApp assistant: tick *Let the assistant reply* and add the facts it should know. Set tent prices in the Catalogue so the ballpark works.

Without a Gemini key, WhatsApp still works: every chat is saved on its lead (new numbers become leads), you get a phone alert for each message, website leads get the template within seconds, and you reply from the lead page or your phone. Add the key and tick the box later to let the assistant answer.

How it behaves: messages are saved before Meta gets its answer, so nothing is lost. It waits about 4 seconds so three quick messages get one reply. It hands the chat to you (phone alert, "Your turn" on the Leads list) when it has the date, venue, guests and ground, when the client asks for a person, wants to book or pay, complains, or asks something it can't answer, after 20 replies, or if a reply fails a check (booking claim, an amount it wasn't given, an outside link). "STOP" is honoured in code and recorded as a marketing opt-out. Meta's rules since January 2026 allow AI that serves your own business but not general chatbots, so it declines anything that isn't about tents.

## Local development

```bash
cp .env.example .env.local   # point DATABASE_URL at a local Postgres
npm install
npm run db:migrate
npm run dev
```

Schema changes: edit `src/db/schema.ts`, run `npm run db:generate`, commit the new file in `drizzle/`.
