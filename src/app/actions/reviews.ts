"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { clients, documents } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getSettings } from "@/lib/data";
import { emailReviewAsk, markReviewAsked } from "@/lib/reviews";

export type FormState = { error?: string; ok?: string } | undefined;

async function load(fd: FormData) {
  const [client] = await db.select().from(clients).where(eq(clients.id, Number(fd.get("clientId"))));
  const docId = Number(fd.get("docId") || 0);
  const [doc] = docId ? await db.select().from(documents).where(eq(documents.id, docId)) : [];
  return { client, doc: doc ?? null };
}

function refresh(clientId: number, docId?: number) {
  revalidatePath(`/clients/${clientId}`);
  if (docId) revalidatePath(`/invoices/${docId}`);
  revalidatePath("/");
}

export async function emailReview(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const { client, doc } = await load(fd);
  if (!client) return { error: "Client not found." };
  const to = String(fd.get("to") ?? "").trim();
  try {
    await emailReviewAsk({
      client,
      doc,
      st: await getSettings(),
      userName: user.name,
      to,
      subject: String(fd.get("subject") ?? ""),
      text: String(fd.get("body") ?? ""),
      force: true,
    });
  } catch (e) {
    return { error: (e as Error).message };
  }
  refresh(client.id, doc?.id);
  return { ok: `Review ask sent to ${to || client.email}.` };
}

export async function reviewSentByWhatsApp(fd: FormData) {
  const user = await requireUser();
  const { client, doc } = await load(fd);
  if (!client) return;
  await markReviewAsked(client, doc, "WhatsApp", user.name);
  refresh(client.id, doc?.id);
}

export async function setReviewOptOut(fd: FormData) {
  await requireUser();
  const id = Number(fd.get("clientId"));
  await db.update(clients).set({ reviewOptOut: fd.get("optOut") === "1" }).where(eq(clients.id, id));
  refresh(id, Number(fd.get("docId") || 0) || undefined);
}
