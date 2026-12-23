"use client";

import { useEffect, useState } from "react";
import AlertIntegrations from "@/components/settings/AlertIntegrations";
import ReportSchedules from "@/components/settings/ReportSchedules";
import { NOTIFICATION_TYPES, channelPrefs, prefsStore, useNotificationPrefs, type NotificationType } from "@/lib/notifications";

const urlBase64ToUint8Array = (base64: string) => {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) output[i] = raw.charCodeAt(i);
  return output;
};

export default function NotificationSettingsPage() {
  const saved = useNotificationPrefs();
  const [draft, setDraft] = useState(saved);
  const [status, setStatus] = useState<string | null>(null);
  const [pushSupported, setPushSupported] = useState(true);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [pushStatus, setPushStatus] = useState<string | null>(null);

  useEffect(() => {
    const supported = typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    setPushSupported(supported);
    if (!supported) return;
    if (Notification.permission === "granted") {
      navigator.serviceWorker.ready
        .then((reg) => reg.pushManager.getSubscription())
        .then((sub) => setPushEnabled(Boolean(sub)))
        .catch(() => setPushEnabled(false));
    }
  }, []);

  const togglePush = async () => {
    if (!pushSupported) return;
    if (pushEnabled) {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) await sub.unsubscribe();
      setPushEnabled(false);
      setPushStatus("Browser notifications disabled.");
      return;
    }
    const permission = await Notification.requestPermission();
    if (permission !== "granted") {
      setPushStatus("Notification permission was not granted.");
      return;
    }
    const reg = await navigator.serviceWorker.ready;
    const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    if (!vapidKey) {
      setPushStatus("Push notifications are not configured for this environment.");
      return;
    }
    const sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidKey),
    });
    setPushEnabled(true);
    setPushStatus("Browser notifications enabled.");
    void sub;
  };

  const toggle = (type: NotificationType, channel: "inApp" | "email") =>
    setDraft((d) => {
      const current = channelPrefs(d, type);
      return { ...d, channels: { ...d.channels, [type]: { ...current, [channel]: !current[channel] } } };
    });

  return (
    <>
    <form
      onSubmit={(e) => { e.preventDefault(); prefsStore.set(draft); setStatus("Preferences saved."); }}
      className="space-y-6 rounded-xl border border-zinc-200 bg-white p-6"
    >
      <table className="w-full text-sm">
        <thead className="text-left text-xs uppercase text-zinc-500">
          <tr><th className="pb-2">Notification</th><th className="pb-2 text-center">In-app</th><th className="pb-2 text-center">Email</th></tr>
        </thead>
        <tbody>
          {(Object.keys(NOTIFICATION_TYPES) as NotificationType[]).map((t) => (
            <tr key={t} className="border-t border-zinc-100">
              <td className="py-2.5">{NOTIFICATION_TYPES[t].icon} {NOTIFICATION_TYPES[t].label}</td>
              {(["inApp", "email"] as const).map((c) => (
                <td key={c} className="text-center">
                  <input type="checkbox" aria-label={`${NOTIFICATION_TYPES[t].label} ${c === "inApp" ? "in-app" : "email"}`} checked={channelPrefs(draft, t)[c]} onChange={() => toggle(t, c)} className="h-4 w-4 accent-[#20a7ee]" />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>

      <label className="flex max-w-xs flex-col gap-1 text-sm">
        <span className="font-medium text-zinc-700">Payment received threshold (USDC)</span>
        <input type="number" min={0} step="0.01" value={draft.paymentThreshold} onChange={(e) => setDraft((d) => ({ ...d, paymentThreshold: Math.max(0, Number(e.target.value)) }))} className="rounded-md border border-zinc-300 px-3 py-2" />
        <span className="text-xs text-zinc-500">Only notify for payments at or above this amount.</span>
      </label>

      <div className="flex flex-col gap-2 border-t border-zinc-100 pt-4">
        <label className="flex items-center gap-3 text-sm">
          <input
            type="checkbox"
            role="switch"
            aria-label="Enable browser notifications"
            checked={pushEnabled}
            disabled={!pushSupported}
            onChange={togglePush}
            className="h-4 w-4 accent-[#20a7ee]"
          />
          <span className="font-medium text-zinc-700">Enable browser notifications</span>
        </label>
        {!pushSupported && (
          <span className="text-xs text-zinc-500">
            Browser push notifications are not supported in this browser. You will still receive in-app and email notifications.
          </span>
        )}
        {pushStatus && <span role="status" className="text-xs text-zinc-500">{pushStatus}</span>}
      </div>

      <div className="flex items-center gap-3">
        <button type="submit" className="rounded-md bg-[#000F24] px-4 py-2 text-sm font-medium text-white">Save preferences</button>
        {status && <span role="status" className="text-sm text-emerald-600">{status}</span>}
      </div>
    </form>
    <ReportSchedules />
    <AlertIntegrations />
    </>
  );
}
