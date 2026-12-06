import "server-only";

/**
 * Driving distance between two addresses, in km (one way).
 * Uses the Google Routes API when GOOGLE_MAPS_API_KEY is set, otherwise free OpenStreetMap
 * services (Nominatim to find the address, OSRM for the road route). Both are limited to South Africa.
 */
export type DistanceResult = { ok: true; km: number; to: string; via: "google" | "osm" } | { ok: false; error: string };

const UA = "IconicStretchTents-Quotes/1.0 (+https://iconicstretchtents.co.za)";

export async function drivingDistance(from: string, to: string): Promise<DistanceResult> {
  if (!to.trim()) return { ok: false, error: "Type the venue address first." };
  try {
    return process.env.GOOGLE_MAPS_API_KEY ? await viaGoogle(from, to, process.env.GOOGLE_MAPS_API_KEY) : await viaOsm(from, to);
  } catch {
    return { ok: false, error: "Couldn't reach the map service. Type the km in by hand." };
  }
}

async function viaGoogle(from: string, to: string, key: string): Promise<DistanceResult> {
  const res = await fetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": key,
      "X-Goog-FieldMask": "routes.distanceMeters",
    },
    body: JSON.stringify({
      origin: { address: from },
      destination: { address: to },
      travelMode: "DRIVE",
      regionCode: "za",
      units: "METRIC",
    }),
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  });
  const j = (await res.json().catch(() => ({}))) as { routes?: { distanceMeters?: number }[] };
  const m = j.routes?.[0]?.distanceMeters;
  if (!res.ok || !m) return { ok: false, error: "Couldn't find a route to that address. Check it or type the km in by hand." };
  return { ok: true, km: round1(m / 1000), to, via: "google" };
}

const geoCache = new Map<string, { lat: number; lon: number; name: string }>();

async function geocode(q: string) {
  const k = q.trim().toLowerCase();
  const hit = geoCache.get(k);
  if (hit) return hit;
  const url = `https://nominatim.openstreetmap.org/search?${new URLSearchParams({ q, format: "jsonv2", limit: "1", countrycodes: "za" })}`;
  const res = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "en" }, signal: AbortSignal.timeout(8000), cache: "no-store" });
  const j = (await res.json().catch(() => [])) as { lat: string; lon: string; display_name: string }[];
  if (!res.ok || !j[0]) return null;
  const r = { lat: Number(j[0].lat), lon: Number(j[0].lon), name: j[0].display_name };
  geoCache.set(k, r);
  return r;
}

async function viaOsm(from: string, to: string): Promise<DistanceResult> {
  const a = await geocode(from);
  if (!a) return { ok: false, error: `Couldn't find the start address "${from}". Check it in Settings.` };
  const b = await geocode(to);
  if (!b) return { ok: false, error: "Couldn't find that address on the map. Add the suburb and town, or type the km in by hand." };
  const res = await fetch(`https://router.project-osrm.org/route/v1/driving/${a.lon},${a.lat};${b.lon},${b.lat}?overview=false`, {
    headers: { "User-Agent": UA },
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  });
  const j = (await res.json().catch(() => ({}))) as { routes?: { distance: number }[] };
  const m = j.routes?.[0]?.distance;
  if (!res.ok || !m) return { ok: false, error: "Couldn't work out a driving route. Type the km in by hand." };
  return { ok: true, km: round1(m / 1000), to: b.name, via: "osm" };
}

const round1 = (n: number) => Math.round(n * 10) / 10;
