/** Quote calculator maths. Pure functions, used in the browser and on the server. */

export type TentSize = {
  id: number;
  width: number;
  length: number;
  /** cents */
  installPrice: number;
  /** cents, 0 = no hire line */
  hirePrice: number;
  quantity: number;
};

export type Layout = "seated" | "cocktail";

export const tentArea = (t: Pick<TentSize, "width" | "length">) => t.width * t.length;
export const tentLabel = (t: Pick<TentSize, "width" | "length">) => `${fmtNum(t.width)} x ${fmtNum(t.length)} m (${fmtNum(tentArea(t))} m²)`;

export function fmtNum(n: number, dp = 1) {
  return String(Number(n.toFixed(dp)));
}

export type TentPick = { tent: TentSize; count: number };
export type TentOption = {
  picks: TentPick[];
  area: number;
  tents: number;
  installCost: number;
  /** Guests the set holds at the chosen m² per guest */
  capacity: number;
};

/**
 * Every set of tents the inventory allows that covers the guests, best first.
 * Best = fewest tents (one structure beats three joined ones), then least floor area over what is needed, then lowest installation.
 * If nothing covers it, `short` is true and the single option is every tent owned.
 */
export function matchTents(guests: number, m2PerGuest: number, inventory: TentSize[], max = 4) {
  const stock = inventory.filter((t) => t.quantity > 0 && tentArea(t) > 0);
  const needed = Math.max(0, guests) * Math.max(0.1, m2PerGuest);
  const opts: TentOption[] = [];
  const counts = new Array(stock.length).fill(0);
  // Cap per size: no point taking more of one size than would cover the whole need on its own.
  const caps = stock.map((t) => Math.min(t.quantity, Math.ceil(needed / tentArea(t)) || 1));

  const walk = (i: number) => {
    if (i === stock.length) {
      const picks = stock.map((tent, j) => ({ tent, count: counts[j] })).filter((p) => p.count > 0);
      if (!picks.length) return;
      const area = picks.reduce((a, p) => a + tentArea(p.tent) * p.count, 0);
      if (area + 1e-9 < needed) return;
      opts.push(summarise(picks, m2PerGuest));
      return;
    }
    for (let c = 0; c <= caps[i]; c++) {
      counts[i] = c;
      walk(i + 1);
    }
    counts[i] = 0;
  };
  if (needed > 0 && stock.length) walk(0);

  const rank = (o: TentOption) => [o.tents, o.area, o.installCost];
  opts.sort((a, b) => {
    const ra = rank(a), rb = rank(b);
    for (let k = 0; k < ra.length; k++) if (ra[k] !== rb[k]) return ra[k] - rb[k];
    return 0;
  });

  if (!opts.length && needed > 0 && stock.length) {
    return { needed, short: true, options: [summarise(stock.map((tent) => ({ tent, count: tent.quantity })), m2PerGuest)] };
  }
  return { needed, short: false, options: opts.slice(0, max) };
}

function summarise(picks: TentPick[], m2PerGuest: number): TentOption {
  const sorted = [...picks].sort((a, b) => tentArea(b.tent) - tentArea(a.tent));
  const area = sorted.reduce((a, p) => a + tentArea(p.tent) * p.count, 0);
  return {
    picks: sorted,
    area,
    tents: sorted.reduce((a, p) => a + p.count, 0),
    installCost: sorted.reduce((a, p) => a + p.tent.installPrice * p.count, 0),
    capacity: Math.floor(area / Math.max(0.1, m2PerGuest) + 1e-9),
  };
}

/** Kilometres charged for a site visit: one-way distance, out and back, times the number of round trips. */
export function siteVisitKm(oneWayKm: number, roundTrips: number) {
  return Math.round(oneWayKm * 2 * roundTrips * 10) / 10;
}
