"use client";

import { useMemo, useState, useTransition } from "react";
import { Calculator, ChevronDown, MapPin, Plus } from "lucide-react";
import { venueDistance } from "@/app/actions/tents";
import { formatZAR } from "@/lib/money";
import { fmtNum, matchTents, siteVisitKm, tentArea, type Layout, type TentOption, type TentSize } from "@/lib/tents";

export type CalculatorProps = {
  tents: TentSize[];
  origin: string;
  /** cents per km */
  ratePerKm: number;
  roundTrips: number;
  m2Seated: number;
  m2Cocktail: number;
  guests: number | null;
};

type NewLine = { description: string; details: string; quantity: string; unit: string; unitPrice: string };

const rand = (cents: number) => (cents / 100).toFixed(2);
const shortOrigin = (o: string) => o.split(",")[0].trim() || o;
const timesWord = (n: number) => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);
const size = (t: TentSize) => `${fmtNum(t.width)} x ${fmtNum(t.length)} m`;

export function QuoteCalculator({
  cfg,
  venue,
  notes,
  startOpen,
  onAdd,
}: {
  cfg: CalculatorProps;
  venue: string;
  notes: string;
  startOpen: boolean;
  onAdd: (lines: NewLine[]) => void;
}) {
  const [open, setOpen] = useState(startOpen);
  const guessGuests = cfg.guests ?? Number(notes.match(/(\d+)\s*guests/i)?.[1] ?? 0);
  const [guests, setGuests] = useState(guessGuests ? String(guessGuests) : "");
  const [layout, setLayout] = useState<Layout>("seated");
  const [m2, setM2] = useState({ seated: String(cfg.m2Seated), cocktail: String(cfg.m2Cocktail) });
  const m2Num = Number(m2[layout].replace(",", ".")) || 0;
  const g = Math.max(0, Math.round(Number(guests) || 0));
  const match = useMemo(() => (g > 0 && m2Num > 0 ? matchTents(g, m2Num, cfg.tents) : null), [g, m2Num, cfg.tents]);

  const [address, setAddress] = useState<string | null>(null);
  const addr = address ?? venue;
  const [km, setKm] = useState("");
  const [found, setFound] = useState<{ to: string; error?: string } | null>(null);
  const [pending, start] = useTransition();
  const oneWay = Number(km.replace(",", ".")) || 0;
  const totalKm = siteVisitKm(oneWay, cfg.roundTrips);
  const travel = Math.round(totalKm * cfg.ratePerKm);

  const lookUp = () =>
    start(async () => {
      const r = await venueDistance(addr);
      if (r.ok) {
        setKm(String(r.km));
        setFound({ to: r.to });
      } else setFound({ to: "", error: r.error });
    });

  const addTents = (o: TentOption) => {
    const who = `${g} guests ${layout}, ${fmtNum(m2Num, 2)} m² per guest`;
    const lines: NewLine[] = [];
    o.picks.forEach((p, i) => {
      const area = `${fmtNum(tentArea(p.tent))} m²`;
      if (p.tent.hirePrice > 0)
        lines.push({
          description: `Stretch tent hire, ${size(p.tent)} (${area})`,
          details: i === 0 ? `Sized for ${who}. Total cover ${fmtNum(o.area)} m².` : "",
          quantity: String(p.count),
          unit: "each",
          unitPrice: rand(p.tent.hirePrice),
        });
      lines.push({
        description: `Installation, ${size(p.tent)} tent (${area})`,
        details: p.tent.hirePrice > 0 || i > 0 ? "" : `Sized for ${who}. Total cover ${fmtNum(o.area)} m².`,
        quantity: String(p.count),
        unit: "each",
        unitPrice: rand(p.tent.installPrice),
      });
    });
    onAdd(lines);
  };

  const addTravel = () =>
    onAdd([
      {
        description: "Site visit travel",
        details: `${shortOrigin(cfg.origin)} to ${addr.trim() || "site"} and back, ${timesWord(cfg.roundTrips)}: ${cfg.roundTrips * 2} x ${fmtNum(oneWay)} km = ${fmtNum(totalKm)} km at ${formatZAR(cfg.ratePerKm)}/km.`,
        quantity: String(totalKm),
        unit: "km",
        unitPrice: rand(cfg.ratePerKm),
      },
    ]);

  return (
    <section className="card">
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-3 px-5 py-4 text-left">
        <Calculator size={18} className="text-brand" />
        <h2 className="flex-1 font-serif text-xl font-semibold text-ink">Tent and site visit calculator</h2>
        <ChevronDown size={18} className={`text-mute transition ${open ? "rotate-180" : ""}`} />
      </button>
      {open ? (
        <div className="grid gap-6 border-t border-line p-5 lg:grid-cols-2">
          {/* Tents */}
          <div className="space-y-4">
            <h3 className="text-[10px] font-medium uppercase tracking-[0.2em] text-brand">Match guests to tents</h3>
            <div className="grid grid-cols-3 gap-3">
              <label>
                <span className="label">Guests</span>
                <input className="input text-right" inputMode="numeric" value={guests} onChange={(e) => setGuests(e.target.value)} placeholder="120" />
              </label>
              <label>
                <span className="label">Layout</span>
                <select className="input" value={layout} onChange={(e) => setLayout(e.target.value as Layout)}>
                  <option value="seated">Seated</option>
                  <option value="cocktail">Cocktail</option>
                </select>
              </label>
              <label>
                <span className="label">m² per guest</span>
                <input
                  className="input text-right"
                  inputMode="decimal"
                  value={m2[layout]}
                  onChange={(e) => setM2((p) => ({ ...p, [layout]: e.target.value }))}
                />
              </label>
            </div>
            {!cfg.tents.length ? (
              <p className="text-sm text-mute">No tents set up yet. Add them in the Catalogue.</p>
            ) : !match ? (
              <p className="text-sm text-mute">Type a guest count to see which tents fit.</p>
            ) : (
              <div className="space-y-2">
                <p className="text-sm text-mute">
                  {g} guests {layout} need about <span className="font-medium text-ink">{fmtNum(match.needed)} m²</span>.
                </p>
                {match.short ? (
                  <p className="rounded-md bg-brand/5 px-3 py-2 text-sm text-brand ring-1 ring-brand/20">
                    Not enough tents. Everything you own covers {fmtNum(match.options[0].area)} m², about {match.options[0].capacity} guests {layout}.
                  </p>
                ) : null}
                <ul className="space-y-2">
                  {match.options.map((o, i) => (
                    <li key={i} className={`flex items-start gap-3 rounded-lg px-3 py-2.5 ring-1 ${i === 0 && !match.short ? "bg-paper ring-ink/20" : "ring-line"}`}>
                      <div className="min-w-0 flex-1 text-sm">
                        <p className="font-medium text-ink">
                          {o.picks.map((p) => `${p.count > 1 ? `${p.count} x ` : ""}${size(p.tent)}`).join(" + ")}
                          {i === 0 && !match.short ? <span className="ml-2 text-[10px] uppercase tracking-[0.16em] text-brand">Best fit</span> : null}
                        </p>
                        <p className="text-xs text-mute">
                          {fmtNum(o.area)} m², holds about {o.capacity} {layout} · installation {formatZAR(o.installCost)}
                        </p>
                      </div>
                      <button type="button" className="btn-quiet whitespace-nowrap py-1 text-xs" onClick={() => addTents(o)}>
                        <Plus size={14} /> Add
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Site visit */}
          <div className="space-y-4">
            <h3 className="text-[10px] font-medium uppercase tracking-[0.2em] text-brand">Site visit travel</h3>
            <label className="block">
              <span className="label">Site address</span>
              <div className="flex gap-2">
                <input className="input" value={addr} onChange={(e) => setAddress(e.target.value)} placeholder="12 Main Rd, Constantia" />
                <button type="button" className="btn-dark whitespace-nowrap" onClick={lookUp} disabled={pending || !addr.trim()}>
                  <MapPin size={14} /> {pending ? "Finding…" : "Get km"}
                </button>
              </div>
            </label>
            {found?.error ? <p className="text-xs text-brand">{found.error}</p> : null}
            {found && !found.error ? <p className="line-clamp-2 text-xs text-mute">Found: {found.to}</p> : null}
            <div className="grid grid-cols-2 gap-3">
              <label>
                <span className="label">One way from {shortOrigin(cfg.origin)} (km)</span>
                <input className="input text-right" inputMode="decimal" value={km} onChange={(e) => setKm(e.target.value)} placeholder="0" />
              </label>
              <div>
                <span className="label">Travel charge</span>
                <p className="py-2 text-right font-serif text-xl font-semibold text-ink">{formatZAR(travel)}</p>
              </div>
            </div>
            <p className="text-xs text-mute">
              There and back {timesWord(cfg.roundTrips)}: {cfg.roundTrips * 2} x {fmtNum(oneWay)} km = {fmtNum(totalKm)} km at {formatZAR(cfg.ratePerKm)}/km. Change the rate or trips in Settings.
            </p>
            <button type="button" className="btn-quiet px-0 text-sm" onClick={addTravel} disabled={!oneWay}>
              <Plus size={14} /> Add travel to quote
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
