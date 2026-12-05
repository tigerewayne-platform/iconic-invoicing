"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { BookUser, FileText, Home, Inbox, LogOut, Menu, Package, Plus, Receipt, Settings, Users, X, FileSignature } from "lucide-react";
import { logout } from "@/app/actions/auth";

const NAV = [
  { href: "/", label: "Overview", icon: Home },
  { href: "/leads", label: "Leads", icon: Inbox },
  { href: "/quotes", label: "Quotes", icon: FileSignature },
  { href: "/invoices", label: "Invoices", icon: FileText },
  { href: "/receipts", label: "Receipts", icon: Receipt },
  { href: "/clients", label: "Clients", icon: Users },
  { href: "/contacts", label: "Contacts", icon: BookUser },
  { href: "/catalogue", label: "Catalogue", icon: Package },
  { href: "/settings", label: "Settings", icon: Settings },
];

const TABS = [
  { href: "/", label: "Home", icon: Home },
  { href: "/quotes", label: "Quotes", icon: FileSignature },
  { href: "/invoices", label: "Invoices", icon: FileText },
];

/** What a leads-only login sees: the enquiries and their own password. */
const LEADS_NAV = NAV.filter((n) => n.href === "/leads" || n.href === "/settings");

export function Sidebar({
  userName,
  newAccepted = 0,
  newLeads = 0,
  leadsOnly = false,
}: {
  userName: string;
  newAccepted?: number;
  newLeads?: number;
  leadsOnly?: boolean;
}) {
  const home = leadsOnly ? "/leads" : "/";
  const items = leadsOnly ? LEADS_NAV : NAV;
  const badge = (href: string) => (href === "/quotes" ? newAccepted : href === "/leads" ? newLeads : 0);
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const active = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  const editing = /\/(new|edit)$/.test(path) && /^\/(quotes|invoices)\//.test(path);

  const tab = ({ href, label, icon: Icon }: (typeof TABS)[number]) => (
    <Link
      key={href}
      href={href}
      className={`relative flex h-16 flex-col items-center justify-center gap-1 text-[11px] ${active(href) ? "text-cream" : "text-sand"}`}
    >
      <Icon size={21} strokeWidth={1.7} className={active(href) ? "text-brand" : ""} />
      {label}
      {href === "/quotes" && newAccepted > 0 ? (
        <span className="absolute right-[22%] top-2 min-w-[18px] rounded-full bg-brand px-1 text-center text-[10px] font-semibold leading-[18px] text-white">
          {newAccepted}
        </span>
      ) : null}
    </Link>
  );

  const nav = (
    <nav className="flex flex-1 flex-col gap-0.5 px-3">
      {items.map(({ href, label, icon: Icon }) => (
        <Link
          key={href}
          href={href}
          onClick={() => setOpen(false)}
          className={`group flex items-center gap-3 rounded-md px-3 py-3 text-sm transition lg:py-2.5 ${
            active(href) ? "bg-white/[0.06] text-cream" : "text-sand hover:bg-white/[0.03] hover:text-cream"
          }`}
        >
          <Icon size={16} strokeWidth={1.6} className={active(href) ? "text-brand" : "text-sand/70 group-hover:text-cream"} />
          {label}
          {badge(href) > 0 ? (
            <span
              className="ml-auto rounded-full bg-brand px-2 py-0.5 text-[11px] font-semibold leading-none text-white"
              title={href === "/leads" ? `${newLeads} new lead${newLeads === 1 ? "" : "s"}` : `${newAccepted} quote${newAccepted === 1 ? "" : "s"} accepted by clients`}
            >
              {badge(href)}
            </span>
          ) : active(href) ? (
            <span className="ml-auto h-1.5 w-1.5 rounded-full bg-brand" />
          ) : null}
        </Link>
      ))}
    </nav>
  );

  const footer = (
    <div className="border-t border-white/[0.06] px-6 py-5">
      <p className="text-xs text-sand">Signed in as</p>
      <p className="truncate text-sm text-cream">{userName}</p>
      <form action={logout}>
        <button className="mt-3 inline-flex items-center gap-2 text-xs text-sand hover:text-brand">
          <LogOut size={13} /> Sign out
        </button>
      </form>
    </div>
  );

  return (
    <>
      {/* Mobile top bar: logo only, the menu lives in the bottom bar within thumb reach */}
      <header className="sticky top-0 z-30 flex items-center justify-center border-b border-white/[0.06] bg-ink px-4 pb-2.5 pt-[calc(0.625rem+env(safe-area-inset-top))] lg:hidden">
        <Link href={home} className="flex items-center">
          <Image src="/brand/logo-reversed-for-dark-bg.png" alt="Iconic Stretch Tents" width={80} height={48} priority />
        </Link>
      </header>
      {/* Mobile bottom tab bar, hidden while editing a quote or invoice so the Save bar owns the bottom */}
      {leadsOnly ? (
        <nav
          aria-label="Main"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-white/[0.08] bg-ink/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
        >
          <div className="mx-auto grid max-w-md grid-cols-2 items-end">
            <Link
              href="/leads"
              className={`relative flex h-16 flex-col items-center justify-center gap-1 text-[11px] ${active("/leads") ? "text-cream" : "text-sand"}`}
            >
              <Inbox size={21} strokeWidth={1.7} className={active("/leads") ? "text-brand" : ""} />
              Leads
              {newLeads > 0 ? (
                <span className="absolute right-[38%] top-2 min-w-[18px] rounded-full bg-brand px-1 text-center text-[10px] font-semibold leading-[18px] text-white">
                  {newLeads}
                </span>
              ) : null}
            </Link>
            <button type="button" onClick={() => setOpen(true)} className="flex h-16 flex-col items-center justify-center gap-1 text-[11px] text-sand">
              <Menu size={21} strokeWidth={1.7} />
              More
            </button>
          </div>
        </nav>
      ) : editing ? null : (
        <nav
          aria-label="Main"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-white/[0.08] bg-ink/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
        >
          <div className="mx-auto grid max-w-md grid-cols-5 items-end">
            {tab(TABS[0])}
            {tab(TABS[1])}
            <Link href="/quotes/new" className="flex h-16 flex-col items-center justify-center" aria-label="New quote">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-brand text-white shadow-lg shadow-brand/30 active:scale-95">
                <Plus size={24} strokeWidth={2.2} />
              </span>
            </Link>
            {tab(TABS[2])}
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="relative flex h-16 flex-col items-center justify-center gap-1 text-[11px] text-sand"
              aria-label={newLeads > 0 ? `More, ${newLeads} new lead${newLeads === 1 ? "" : "s"}` : "More"}
            >
              <Menu size={21} strokeWidth={1.7} />
              {newLeads > 0 ? (
                <span className="absolute right-[22%] top-2 min-w-[18px] rounded-full bg-brand px-1 text-center text-[10px] font-semibold leading-[18px] text-white">
                  {newLeads}
                </span>
              ) : null}
              More
            </button>
          </div>
        </nav>
      )}
      {open ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/60" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-72 flex-col bg-ink pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]">
            <div className="flex items-center justify-between px-6 py-5">
              <Image src="/brand/logo-reversed-for-dark-bg.png" alt="Iconic Stretch Tents" width={110} height={66} />
              <button onClick={() => setOpen(false)} className="text-sand" aria-label="Close menu">
                <X size={20} />
              </button>
            </div>
            {nav}
            {footer}
          </aside>
        </div>
      ) : null}
      {/* Desktop */}
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col bg-ink lg:flex">
        <div className="px-6 pb-8 pt-7">
          <Link href={home}>
            <Image src="/brand/logo-reversed-for-dark-bg.png" alt="Iconic Stretch Tents" width={150} height={90} priority />
          </Link>
          <p className="mt-4 text-[10px] uppercase tracking-[0.24em] text-brand">Billing desk</p>
        </div>
        {nav}
        {footer}
      </aside>
    </>
  );
}
