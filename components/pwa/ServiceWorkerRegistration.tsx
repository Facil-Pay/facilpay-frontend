"use client";

import { useEffect, useState } from "react";

const MOCKS_ENABLED = process.env.NEXT_PUBLIC_USE_MOCKS === "true";

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

/**
 * Registers the PWA shell service worker (public/sw.js) for the installable
 * dashboard (Issue #136). Skipped entirely when mocks are enabled so this
 * worker never registers alongside MSW's mockServiceWorker.js — the two
 * would otherwise fight over which one controls page fetches.
 *
 * Also exposes an "Enable browser notifications" toggle (Issue #197) that
 * requests permission only after the user clicks it, subscribes via the Push
 * API, and opens the payment detail when a notification is clicked.
 */
export function ServiceWorkerRegistration() {
  const [supported, setSupported] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission>("default");
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (MOCKS_ENABLED) return;
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;

    navigator.serviceWorker.register("/sw.js").catch((err: unknown) => {
      console.error("[PWA] Service worker registration failed:", err);
    });
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const isSupported =
      "serviceWorker" in navigator &&
      "PushManager" in window &&
      "Notification" in window;
    setSupported(isSupported);
    if (isSupported) {
      setPermission(Notification.permission);
    }

    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.ready
      .then((reg) => reg.pushManager.getSubscription())
      .then((sub) => setSubscribed(Boolean(sub)))
      .catch(() => setSubscribed(false));
  }, []);

  async function handleToggle() {
    if (!supported) return;
    setBusy(true);
    setMessage(null);
    try {
      if (subscribed) {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        if (sub) await sub.unsubscribe();
        setSubscribed(false);
        setMessage("Browser notifications disabled.");
        return;
      }

      const result = await Notification.requestPermission();
      setPermission(result);
      if (result !== "granted") {
        setMessage("Notification permission was not granted.");
        return;
      }

      const reg = await navigator.serviceWorker.ready;
      const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: vapidKey
          ? urlBase64ToUint8Array(vapidKey)
          : undefined,
      });
      setSubscribed(true);
      setMessage("Browser notifications enabled.");
      void sub;
    } catch (err: unknown) {
      console.error("[PWA] Push subscription failed:", err);
      setMessage("Could not enable browser notifications.");
    } finally {
      setBusy(false);
    }
  }

  if (MOCKS_ENABLED) return null;

  return (
    <div className="flex flex-col gap-2 rounded-lg border p-4">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="text-sm font-medium">Enable browser notifications</p>
          <p className="text-xs text-muted-foreground">
            Get notified when a new payment arrives, even when this tab is closed.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={subscribed}
          aria-label="Enable browser notifications"
          disabled={!supported || busy || permission === "denied"}
          onClick={handleToggle}
          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
            subscribed ? "bg-primary" : "bg-muted"
          } disabled:cursor-not-allowed disabled:opacity-50`}
        >
          <span
            className={`inline-block h-5 w-5 transform rounded-full bg-background transition-transform ${
              subscribed ? "translate-x-5" : "translate-x-0.5"
            }`}
          />
        </button>
      </div>
      {!supported && (
        <p className="text-xs text-muted-foreground">
          Browser push notifications are not supported in this browser.
        </p>
      )}
      {supported && permission === "denied" && (
        <p className="text-xs text-muted-foreground">
          Notifications are blocked. Enable them in your browser settings.
        </p>
      )}
      {message && <p className="text-xs text-muted-foreground">{message}</p>}
    </div>
  );
}
