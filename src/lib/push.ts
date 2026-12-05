import "server-only";
import webpush from "web-push";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { pushSubscriptions } from "@/db/schema";

/** Public key the browser needs to subscribe. Safe to send to the page. */
export function vapidPublicKey() {
  return process.env.VAPID_PUBLIC_KEY?.trim() || "";
}

export function pushConfigured() {
  return Boolean(vapidPublicKey() && process.env.VAPID_PRIVATE_KEY?.trim());
}

let ready = false;
function setup() {
  if (ready) return;
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT?.trim() || "mailto:bookings@iconicstretchtents.co.za",
    vapidPublicKey(),
    process.env.VAPID_PRIVATE_KEY!.trim(),
  );
  ready = true;
}

export type PushMessage = { title: string; body: string; url: string; tag?: string };

/** Sends to every subscribed phone and browser. Subscriptions the push service says are gone get removed. */
export async function pushToAll(msg: PushMessage) {
  if (!pushConfigured()) return { sent: 0, failed: 0 };
  setup();
  const subs = await db.select().from(pushSubscriptions);
  const dead: number[] = [];
  let sent = 0;
  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          JSON.stringify(msg),
          { TTL: 60 * 60 * 24, urgency: "high", timeout: 8000 },
        );
        sent++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) dead.push(s.id);
        else console.error("[push] send failed", code, (e as Error).message);
      }
    }),
  );
  if (dead.length) await db.delete(pushSubscriptions).where(inArray(pushSubscriptions.id, dead));
  return { sent, failed: subs.length - sent };
}

export async function saveSubscription(userId: number, sub: { endpoint: string; p256dh: string; auth: string }, userAgent: string) {
  await db
    .insert(pushSubscriptions)
    .values({ userId, ...sub, userAgent })
    .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: { userId, p256dh: sub.p256dh, auth: sub.auth, userAgent } });
}

export async function removeSubscription(endpoint: string) {
  await db.delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, endpoint));
}
