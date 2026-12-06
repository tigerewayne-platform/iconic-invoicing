"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { tents } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { parseZAR } from "@/lib/money";
import { drivingDistance } from "@/lib/distance";
import { getSettings } from "@/lib/data";

export type FormState = { error?: string; ok?: string } | undefined;

export async function saveTent(_: FormState, fd: FormData): Promise<FormState> {
  await requireUser();
  const id = Number(fd.get("id") || 0);
  const num = (k: string) => Number(String(fd.get(k) ?? "").replace(",", "."));
  const width = num("width");
  const length = num("length");
  const quantity = Math.max(0, Math.round(num("quantity") || 0));
  if (!(width > 0 && length > 0)) return { error: "Enter the width and length in metres." };
  const data = {
    width,
    length,
    quantity,
    installPrice: parseZAR(String(fd.get("installPrice") ?? "")),
    hirePrice: parseZAR(String(fd.get("hirePrice") ?? "")),
    active: fd.get("active") === "on",
  };
  try {
    if (id) await db.update(tents).set(data).where(eq(tents.id, id));
    else await db.insert(tents).values(data);
  } catch {
    return { error: "There's already a tent of that size. Change its quantity instead." };
  }
  revalidatePath("/catalogue");
  return { ok: id ? "Saved." : "Added." };
}

export async function deleteTent(fd: FormData) {
  await requireUser();
  await db.delete(tents).where(eq(tents.id, Number(fd.get("id"))));
  revalidatePath("/catalogue");
}

/** One-way driving km from the site visit start address (Settings) to the venue. */
export async function venueDistance(venue: string) {
  await requireUser();
  const st = await getSettings();
  return drivingDistance(st.siteVisitOrigin, String(venue ?? "").slice(0, 300));
}
