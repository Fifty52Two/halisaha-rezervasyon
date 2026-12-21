"use client";

import { useEffect, useState } from "react";
import { subscribePush, unsubscribePush } from "@/lib/actions/push";
import { Button, Notice } from "@/components/ui";

type State = "loading" | "unsupported" | "ios-install" | "denied" | "off" | "on";

/** VAPID genel anahtarı (base64url) → tarayıcının istediği bayt dizisi. */
function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const padded = (base64url + "=".repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function isIos(): boolean {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

/**
 * Bu cihazda web bildirimlerini açar/kapatır. Abonelik oturumdaki hesaba kaydedilir.
 * iPhone/iPad'de bildirim yalnızca site Ana Ekran'a eklenip oradan açıldığında çalışır (iOS 16.4+).
 */
export default function PushToggle({ description }: { description: string }) {
  const [state, setState] = useState<State>("loading");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    (async () => {
      const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
      if (!supported) {
        setState(isIos() ? "ios-install" : "unsupported");
        return;
      }
      if (Notification.permission === "denied") {
        setState("denied");
        return;
      }
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = await reg?.pushManager.getSubscription();
      setState(sub && Notification.permission === "granted" ? "on" : "off");
    })().catch(() => setState("unsupported"));
  }, []);

  async function enable() {
    const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    if (!key) {
      setMessage({ ok: false, text: "Bildirim anahtarı tanımlı değil (NEXT_PUBLIC_VAPID_PUBLIC_KEY)." });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "denied" : "off");
        return;
      }
      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      await navigator.serviceWorker.ready;
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) }));
      const r = await subscribePush(sub.toJSON());
      if (r.ok) {
        setState("on");
        setMessage({ ok: true, text: r.message ?? "Bildirimler açık." });
      } else {
        await sub.unsubscribe();
        setMessage({ ok: false, text: r.error });
      }
    } catch {
      setMessage({ ok: false, text: "Bildirimler açılamadı. Tarayıcı ayarlarını kontrol et." });
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    setMessage(null);
    try {
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await unsubscribePush({ endpoint: sub.endpoint });
        await sub.unsubscribe();
      }
      setState("off");
      setMessage({ ok: true, text: "Bildirimler bu cihazda kapatıldı." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-bold">Web bildirimleri</p>
          <p className="text-sm text-chalk-2">{description}</p>
        </div>
        {state === "on" ? (
          <Button small variant="secondary" disabled={busy} onClick={disable}>
            Bildirimleri kapat
          </Button>
        ) : state === "off" ? (
          <Button small disabled={busy} onClick={enable}>
            {busy ? "Açılıyor…" : "Bildirimleri aç"}
          </Button>
        ) : null}
      </div>
      {state === "on" && <p className="text-sm text-turf">Bu cihazda açık.</p>}
      {state === "denied" && (
        <p className="text-sm text-chalk-2">
          Bu site için bildirim izni engellenmiş. Tarayıcının site ayarlarından izin verip sayfayı yenile.
        </p>
      )}
      {state === "ios-install" && (
        <p className="text-sm text-chalk-2">
          iPhone’da bildirim için önce Safari’de Paylaş → <strong>Ana Ekrana Ekle</strong> de, sonra siteyi ana ekrandaki
          simgeden açıp bu düğmeye bas.
        </p>
      )}
      {state === "unsupported" && <p className="text-sm text-chalk-2">Bu tarayıcı web bildirimlerini desteklemiyor.</p>}
      {message && <Notice tone={message.ok ? "success" : "error"}>{message.text}</Notice>}
    </div>
  );
}
