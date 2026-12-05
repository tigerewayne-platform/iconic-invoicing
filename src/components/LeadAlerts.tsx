"use client";

import { useEffect, useState } from "react";
import { Bell, BellOff, BellRing } from "lucide-react";
import { sendTestAlert, subscribePush, unsubscribePush } from "@/app/actions/leads";

type State = "loading" | "unsupported" | "install-first" | "off" | "on" | "blocked" | "not-configured";

function urlBase64ToUint8Array(b64: string) {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/** Card that switches new-lead alerts on or off for this phone or browser. */
export function LeadAlerts({ publicKey }: { publicKey: string }) {
  const [state, setState] = useState<State>("loading");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      if (!publicKey) return setState("not-configured");
      const ua = navigator.userAgent;
      const isIOS = /iPhone|iPad|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1);
      const standalone =
        window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        return setState(isIOS && !standalone ? "install-first" : "unsupported");
      }
      if (Notification.permission === "denied") return setState("blocked");
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      setState(sub ? "on" : "off");
    })().catch(() => setState("unsupported"));
  }, [publicKey]);

  const turnOn = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        setState(perm === "denied" ? "blocked" : "off");
        return;
      }
      const reg = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register("/sw.js", { scope: "/" }));
      await navigator.serviceWorker.ready;
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) }));
      const json = sub.toJSON();
      const r = await subscribePush({ endpoint: sub.endpoint, p256dh: json.keys?.p256dh ?? "", auth: json.keys?.auth ?? "" });
      if (r.error) throw new Error(r.error);
      setState("on");
      setMsg("Alerts are on for this device.");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Could not switch alerts on.");
    } finally {
      setBusy(false);
    }
  };

  const turnOff = async () => {
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await unsubscribePush(sub.endpoint);
        await sub.unsubscribe();
      }
      setState("off");
      setMsg(null);
    } finally {
      setBusy(false);
    }
  };

  const test = async () => {
    setBusy(true);
    const r = await sendTestAlert();
    setMsg(r.error ?? r.ok ?? null);
    setBusy(false);
  };

  if (state === "loading") return null;

  return (
    <div className="card mb-6 flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 items-start gap-3">
        {state === "on" ? <BellRing size={20} className="mt-0.5 shrink-0 text-brand" /> : state === "blocked" ? <BellOff size={20} className="mt-0.5 shrink-0 text-mute" /> : <Bell size={20} className="mt-0.5 shrink-0 text-mute" />}
        <div className="min-w-0 text-sm">
          <p className="font-medium text-ink">
            {state === "on" ? "New lead alerts are on for this device" : "Get an alert the second a lead comes in"}
          </p>
          <p className="text-xs leading-relaxed text-mute">
            {state === "install-first" && "On iPhone, add this app to your Home Screen first (Share, then Add to Home Screen), open it from there, and come back to this page."}
            {state === "unsupported" && "This browser can't show alerts. Use the app from your iPhone Home Screen, or Chrome on a computer."}
            {state === "blocked" && "Alerts are blocked for this app. On iPhone: Settings, Notifications, Iconic, then allow notifications."}
            {state === "not-configured" && "Alerts aren't switched on for the app yet. The VAPID keys need to be added in Vercel."}
            {state === "off" && "Turn this on for every phone that should hear about new enquiries."}
            {state === "on" && "Do this on each phone or computer that should get alerts."}
          </p>
          {msg ? <p className="mt-1 text-xs text-ink">{msg}</p> : null}
        </div>
      </div>
      <div className="flex shrink-0 gap-2">
        {state === "off" ? (
          <button type="button" className="btn-primary" onClick={turnOn} disabled={busy}>
            <Bell size={15} /> Turn on alerts
          </button>
        ) : null}
        {state === "on" ? (
          <>
            <button type="button" className="btn-ghost" onClick={test} disabled={busy}>
              Send test
            </button>
            <button type="button" className="btn-quiet" onClick={turnOff} disabled={busy}>
              Turn off
            </button>
          </>
        ) : null}
      </div>
    </div>
  );
}
