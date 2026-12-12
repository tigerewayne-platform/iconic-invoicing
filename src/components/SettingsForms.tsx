"use client";

import { useActionState, useState } from "react";
import { addUser, changePassword, removeUser, saveSettings } from "@/app/actions/settings";
import { connect360Webhook } from "@/app/actions/whatsapp";
import type { Settings } from "@/db/schema";
import { ConfirmButton, FormMessage, SubmitButton } from "./forms";

function In({ name, label, st, type = "text", className = "", placeholder }: { name: keyof Settings; label: string; st: Settings; type?: string; className?: string; placeholder?: string }) {
  return (
    <label className={className}>
      <span className="label">{label}</span>
      <input name={name} type={type} className="input" defaultValue={String(st[name] ?? "")} placeholder={placeholder} />
    </label>
  );
}

export type WaSetup = { meta: boolean; gemini: boolean; template: boolean; webhookUrl: string; provider: "meta" | "360dialog" };

export function BusinessSettings({ st, admin, wa }: { st: Settings; admin: boolean; wa: WaSetup }) {
  const [state, action] = useActionState(saveSettings, undefined);
  const [vat, setVat] = useState(st.vatRegistered);
  return (
    <form action={action} className="space-y-6">
      <fieldset disabled={!admin} className="space-y-6">
        <section className="card p-6">
          <h2 className="mb-4 font-serif text-xl font-semibold text-ink">Business details</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <In st={st} name="businessName" label="Trading name" />
            <In st={st} name="legalName" label="Registered name" placeholder="Iconic Stretch Tents (Pty) Ltd" />
            <In st={st} name="regNumber" label="Company reg. number" placeholder="2024/123456/07" />
            <In st={st} name="phone" label="Phone" />
            <In st={st} name="whatsapp" label="WhatsApp number (shown in email signature)" placeholder="069 352 5115" />
            <In st={st} name="email" label="Accounts email (replies go here)" type="email" />
            <In st={st} name="website" label="Website" />
            <label className="sm:col-span-2">
              <span className="label">Address</span>
              <textarea name="address" rows={2} className="input" defaultValue={st.address} />
            </label>
            <label className="sm:col-span-2">
              <span className="label">Email signature</span>
              <textarea
                name="emailSignature"
                rows={2}
                className="input"
                defaultValue={st.emailSignature}
                placeholder="Bookings Team"
              />
              <span className="mt-1 block text-xs text-mute">
                Who the email is from, e.g. Bookings Team. Use more lines for a name and role. Every email ends with these next to your logo, with the trading name, phone, email, website and address above filled in automatically.
              </span>
            </label>
          </div>
        </section>

        <section className="card p-6">
          <h2 className="mb-1 font-serif text-xl font-semibold text-ink">VAT</h2>
          <p className="mb-4 text-sm text-mute">
            Only switch this on once you&apos;re registered with SARS. Invoices then become &ldquo;Tax Invoices&rdquo; with your VAT number and 15% VAT added.
          </p>
          <label className="mb-4 flex items-center gap-2 text-sm text-ink">
            <input type="checkbox" name="vatRegistered" checked={vat} onChange={(e) => setVat(e.target.checked)} className="accent-brand" />
            Registered for VAT
          </label>
          {vat ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <In st={st} name="vatNumber" label="VAT number" />
              <In st={st} name="vatRate" label="VAT rate %" type="number" />
            </div>
          ) : (
            <>
              <input type="hidden" name="vatNumber" value={st.vatNumber} />
              <input type="hidden" name="vatRate" value={st.vatRate} />
            </>
          )}
        </section>

        <section className="card p-6">
          <h2 className="mb-1 font-serif text-xl font-semibold text-ink">Banking details</h2>
          <p className="mb-4 text-sm text-mute">Printed on every quote and invoice so clients can pay by EFT.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <In st={st} name="bankName" label="Bank" placeholder="FNB" />
            <In st={st} name="accountName" label="Account holder" />
            <In st={st} name="accountNumber" label="Account number" />
            <In st={st} name="branchCode" label="Branch code" placeholder="250655" />
            <In st={st} name="accountType" label="Account type" placeholder="Business cheque" />
          </div>
        </section>

        <section className="card p-6">
          <h2 className="mb-4 font-serif text-xl font-semibold text-ink">Numbering & defaults</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            <In st={st} name="quotePrefix" label="Quote prefix" />
            <In st={st} name="invoicePrefix" label="Invoice prefix" />
            <In st={st} name="receiptPrefix" label="Receipt prefix" />
            <In st={st} name="nextQuoteNo" label="Next quote no." type="number" />
            <In st={st} name="nextInvoiceNo" label="Next invoice no." type="number" />
            <In st={st} name="nextReceiptNo" label="Next receipt no." type="number" />
            <In st={st} name="quoteValidityDays" label="Quotes valid for (days)" type="number" />
            <In st={st} name="paymentTermsDays" label="Invoices due in (days)" type="number" />
            <In st={st} name="depositPercent" label="Default deposit %" type="number" />
          </div>
        </section>

        <section className="card p-6">
          <h2 className="mb-1 font-serif text-xl font-semibold text-ink">Quote calculator</h2>
          <p className="mb-4 text-sm text-mute">
            Used by the tent and site visit calculator on quotes. Tent sizes and installation prices are in the Catalogue.
          </p>
          <div className="grid gap-4 sm:grid-cols-3">
            <In st={st} name="siteVisitOrigin" label="Site visits start from" className="sm:col-span-3" />
            <label>
              <span className="label">Travel rate (R per km)</span>
              <input name="siteVisitRatePerKm" inputMode="decimal" className="input" defaultValue={(st.siteVisitRatePerKm / 100).toFixed(2)} />
            </label>
            <label className="sm:col-span-2">
              <span className="label">Round trips charged per site visit</span>
              <input name="siteVisitRoundTrips" type="number" min={1} className="input" defaultValue={st.siteVisitRoundTrips} />
              <span className="mt-1 block text-xs text-mute">2 means there and back twice, so 4 x the one-way distance.</span>
            </label>
            <In st={st} name="m2PerGuestSeated" label="m² per guest, seated" type="text" />
            <In st={st} name="m2PerGuestCocktail" label="m² per guest, cocktail" type="text" />
          </div>
        </section>

        <section className="card p-6">
          <h2 className="mb-1 font-serif text-xl font-semibold text-ink">Google reviews</h2>
          <p className="mb-4 text-sm text-mute">
            After an event on a paid or part-paid invoice, the client gets one email asking for a Google review. Every client gets the same ask, which is
            what Google&apos;s rules require. Clients without an email show on the Overview so you can ask on WhatsApp.
          </p>
          <div className="grid gap-4 sm:grid-cols-3">
            <In st={st} name="reviewLink" label="Review link or Place ID" className="sm:col-span-3" placeholder="https://g.page/r/.../review" />
            <label className="flex items-center gap-2 text-sm text-ink sm:col-span-2">
              <input type="checkbox" name="reviewAutoSend" defaultChecked={st.reviewAutoSend} className="accent-brand" />
              Email the ask automatically
            </label>
            <label>
              <span className="label">Days after the event</span>
              <input name="reviewDelayDays" type="number" min={0} max={14} className="input" defaultValue={st.reviewDelayDays} />
            </label>
          </div>
        </section>

        <section className="card p-6">
          <h2 className="mb-1 font-serif text-xl font-semibold text-ink">WhatsApp assistant</h2>
          <p className="mb-4 text-sm text-mute">
            Gemini answers WhatsApp chats and new website leads by itself: it asks for the date, venue, guests and ground, gives a rough tent-only
            ballpark from your tent prices, then hands the chat to you for the quote. It never confirms a booking, a date or a final price. Each lead
            page shows the chat and a button to take over.
          </p>
          <ul className="mb-4 space-y-1 text-sm">
            <li className={wa.meta ? "text-emerald-700" : "text-mute"}>{wa.meta ? "✓" : "○"} WhatsApp {wa.provider === "360dialog" ? "connected through 360dialog" : "Cloud API connected"}</li>
            <li className={wa.gemini ? "text-emerald-700" : "text-mute"}>{wa.gemini ? "✓ Gemini API key added" : "○ No Gemini key yet: chats are saved on leads and you reply yourself"}</li>
            <li className={wa.template ? "text-emerald-700" : "text-mute"}>
              {wa.template ? "✓ First-message template set: website leads get a WhatsApp within seconds" : "○ No first-message template yet: website leads don't get a WhatsApp first"}
            </li>
          </ul>
          {wa.provider === "360dialog" && wa.meta && admin ? <Connect360 /> : null}
          {wa.meta ? null : (
            <p className="mb-4 text-xs text-mute">
              Webhook URL for Meta: <code className="rounded bg-paper px-1">{wa.webhookUrl}</code>. The keys go in Vercel, see the README.
            </p>
          )}
          <label className="mb-4 flex items-center gap-2 text-sm text-ink">
            <input type="checkbox" name="waAssistantEnabled" defaultChecked={st.waAssistantEnabled} className="accent-brand" />
            Let the assistant reply on WhatsApp
          </label>
          <label>
            <span className="label">What the assistant should know</span>
            <textarea
              name="waAssistantNotes"
              rows={5}
              className="input text-sm"
              defaultValue={st.waAssistantNotes}
              placeholder={"We cover Cape Town, the Winelands and the West Coast.\nBook at least 3 weeks ahead for December.\nWe install the day before and take down the day after.\nWe don't do marquees or frame tents."}
            />
            <span className="mt-1 block text-xs text-mute">Plain facts only. It won&apos;t say anything about prices beyond the ballpark.</span>
          </label>
        </section>

        <section className="card p-6">
          <h2 className="mb-4 font-serif text-xl font-semibold text-ink">Default terms</h2>
          <div className="grid gap-4 lg:grid-cols-2">
            <label>
              <span className="label">Quote terms</span>
              <textarea name="quoteTerms" rows={7} className="input text-xs" defaultValue={st.quoteTerms} />
            </label>
            <label>
              <span className="label">Invoice terms</span>
              <textarea name="invoiceTerms" rows={7} className="input text-xs" defaultValue={st.invoiceTerms} />
            </label>
          </div>
        </section>
      </fieldset>
      {admin ? (
        <div className="sticky bottom-0 -mx-4 flex items-center justify-end gap-3 border-t border-line bg-paper/95 px-4 py-4 backdrop-blur sm:mx-0 sm:rounded-xl sm:border sm:px-5">
          <div className="mr-auto">
            <FormMessage state={state} />
          </div>
          <SubmitButton>Save settings</SubmitButton>
        </div>
      ) : (
        <p className="text-sm text-mute">Only admins can change business settings.</p>
      )}
    </form>
  );
}

export function TeamSettings({ users, meId, admin }: { users: { id: number; name: string; email: string; role: string }[]; meId: number; admin: boolean }) {
  const [state, action] = useActionState(addUser, undefined);
  return (
    <section className="card p-6">
      <h2 className="mb-4 font-serif text-xl font-semibold text-ink">Team logins</h2>
      <ul className="mb-5 divide-y divide-line/70">
        {users.map((u) => (
          <li key={u.id} className="flex items-center gap-3 py-2.5 text-sm">
            <div className="flex-1">
              <p className="text-ink">
                {u.name} {u.id === meId ? <span className="text-mute">(you)</span> : null}
              </p>
              <p className="text-xs text-mute">{u.email}</p>
            </div>
            <span className="text-xs uppercase tracking-widest text-mute">{u.role === "leads" ? "leads only" : u.role}</span>
            {admin && u.id !== meId ? (
              <form action={removeUser}>
                <input type="hidden" name="id" value={u.id} />
                <ConfirmButton className="btn-quiet py-0 text-xs hover:text-brand" message={`Remove ${u.name}'s login?`}>
                  Remove
                </ConfirmButton>
              </form>
            ) : null}
          </li>
        ))}
      </ul>
      {admin ? (
        <form action={action} className="grid gap-3 border-t border-line pt-5 sm:grid-cols-2">
          <input name="name" className="input" placeholder="Name" required />
          <input name="email" type="email" className="input" placeholder="Email" required />
          <input name="password" className="input" placeholder="Temporary password (8+)" minLength={8} required />
          <select name="role" className="input" defaultValue="staff">
            <option value="leads">Leads only (website enquiries and alerts)</option>
            <option value="staff">Staff (quotes, invoices, payments)</option>
            <option value="admin">Admin (also settings & team)</option>
          </select>
          <div className="flex items-center justify-end gap-3 sm:col-span-2">
            <FormMessage state={state} />
            <SubmitButton className="btn-dark">Add login</SubmitButton>
          </div>
        </form>
      ) : null}
    </section>
  );
}

export function PasswordForm() {
  const [state, action] = useActionState(changePassword, undefined);
  return (
    <section className="card p-6">
      <h2 className="mb-4 font-serif text-xl font-semibold text-ink">Your password</h2>
      <form action={action} className="grid gap-3 sm:grid-cols-2">
        <input name="current" type="password" className="input" placeholder="Current password" required />
        <input name="next" type="password" className="input" placeholder="New password (8+)" minLength={8} required />
        <div className="flex items-center justify-end gap-3 sm:col-span-2">
          <FormMessage state={state} />
          <SubmitButton className="btn-ghost">Change password</SubmitButton>
        </div>
      </form>
    </section>
  );
}

/** 360dialog: one tap points the number's webhooks at this app. Its own form, so it sits outside the settings form. */
function Connect360() {
  const [state, action] = useActionState(connect360Webhook, undefined);
  return (
    <div className="mb-4 rounded-lg bg-paper p-3 text-sm">
      <p className="mb-2 text-mute">Once the keys are in, connect the webhook so messages reach this app. Do it again if you change the secret.</p>
      <button type="submit" formAction={action} formNoValidate className="btn-dark py-1.5 text-xs">
        Connect WhatsApp webhook
      </button>
      <div className="mt-2">
        <FormMessage state={state} />
      </div>
    </div>
  );
}
