"use client";

import { useEffect, useState } from "react";
import { Share, X } from "lucide-react";

type BIPEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
const KEY = "ist-install-hint-dismissed";

/**
 * Nudges phone users to add the app to their home screen.
 * iPhone: Safari has no install button, so it shows the Share → Add to Home Screen steps.
 * Android/Chrome: uses the browser's own install prompt.
 * Hidden once installed, on desktop, or after "Not now".
 */
export function InstallHint() {
  const [mode, setMode] = useState<"ios" | "android" | null>(null);
  const [evt, setEvt] = useState<BIPEvent | null>(null);

  useEffect(() => {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (standalone || localStorage.getItem(KEY)) return;
    const ua = navigator.userAgent;
    const isIOS = /iPhone|iPad|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1);
    // Add to Home Screen only works from Safari on older iOS; other iOS browsers show it in their Share menu on iOS 16.4+.
    if (isIOS) {
      const t = setTimeout(() => setMode("ios"), 0);
      return () => clearTimeout(t);
    }
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setEvt(e as BIPEvent);
      setMode("android");
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  if (!mode) return null;
  const dismiss = () => {
    localStorage.setItem(KEY, "1");
    setMode(null);
  };

  return (
    <div className="mb-5 flex items-start gap-3 rounded-xl bg-ink p-4 text-cream lg:hidden">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icons/icon-192.png" alt="" width={40} height={40} className="h-10 w-10 shrink-0 rounded-lg" />
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-medium">Put Iconic on your home screen</p>
        {mode === "ios" ? (
          <p className="mt-0.5 text-xs leading-relaxed text-sand">
            Tap <Share size={13} className="inline -translate-y-0.5" aria-label="Share" /> in Safari, then{" "}
            <span className="text-cream">Add to Home Screen</span>. It opens full screen like an app.
          </p>
        ) : (
          <button
            type="button"
            className="btn-primary mt-2 py-2"
            onClick={async () => {
              await evt?.prompt();
              dismiss();
            }}
          >
            Install app
          </button>
        )}
      </div>
      <button type="button" onClick={dismiss} className="-m-2 p-2 text-sand" aria-label="Not now">
        <X size={18} />
      </button>
    </div>
  );
}
