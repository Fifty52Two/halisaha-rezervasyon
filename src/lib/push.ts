import "server-only";
import { sendNotification, setVapidDetails } from "web-push";
import { createAdminClient } from "@/lib/supabase/admin";
import { PUSH_HOST } from "@/lib/validation";

/**
 * Web bildirimi (Web Push, VAPID). Abonelikler push_subscriptions tablosunda; tabloyu sadece
 * sunucu secret key ile okur (kullanıcılar başkalarının aboneliğini göremez).
 * Anahtarlar tanımlı değilse bildirim gönderilmez, sadece loglanır (yerel geliştirme).
 * Bildirim gönderilemese de asıl işlem (rezervasyon, onay) etkilenmez.
 */
export interface PushPayload {
  title: string;
  body: string;
  url: string; // tıklanınca açılacak sayfa (aynı site yolu)
  tag?: string; // aynı etiketli bildirimler üst üste biner
}

function configure(): boolean {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return false;
  setVapidDetails(process.env.VAPID_SUBJECT || "mailto:noreply@example.com", publicKey, privateKey);
  return true;
}

async function send(target: { admins: true } | { userId: string }, payload: PushPayload): Promise<number> {
  if (!configure()) {
    console.info(`[bildirim gönderilmedi: VAPID anahtarı yok] ${payload.title}`);
    return 0;
  }
  const db = createAdminClient();

  let userIds: string[];
  if ("admins" in target) {
    const { data, error } = await db.from("profiles").select("id").eq("is_admin", true);
    if (error) throw new Error(error.message);
    userIds = (data ?? []).map((r) => r.id as string);
  } else {
    userIds = [target.userId];
  }
  if (userIds.length === 0) return 0;

  const { data: rows, error } = await db
    .from("push_subscriptions")
    .select("endpoint, p256dh, auth")
    .in("user_id", userIds);
  if (error) throw new Error(error.message);
  const subs = (rows ?? []).filter((s) => PUSH_HOST.test(s.endpoint as string));
  if (subs.length === 0) return 0;

  const body = JSON.stringify(payload);
  const results = await Promise.allSettled(
    subs.map((s) =>
      sendNotification(
        { endpoint: s.endpoint as string, keys: { p256dh: s.p256dh as string, auth: s.auth as string } },
        body,
        { TTL: 6 * 3600, urgency: "high", timeout: 5000 }
      )
    )
  );

  // Tarayıcı aboneliği bıraktıysa (404/410) kaydı sil.
  const gone = subs.filter((_, i) => {
    const r = results[i];
    const status = r.status === "rejected" ? (r.reason as { statusCode?: number })?.statusCode : undefined;
    return status === 404 || status === 410;
  });
  if (gone.length > 0) {
    await db.from("push_subscriptions").delete().in("endpoint", gone.map((g) => g.endpoint as string));
  }
  return results.filter((r) => r.status === "fulfilled").length;
}

async function safe(run: () => Promise<number>): Promise<number> {
  try {
    return await run();
  } catch (err) {
    console.error("Bildirim gönderilemedi:", err instanceof Error ? err.message : err);
    return 0;
  }
}

export function pushToAdmins(payload: PushPayload) {
  return safe(() => send({ admins: true }, payload));
}

export function pushToUser(userId: string, payload: PushPayload) {
  return safe(() => send({ userId }, payload));
}
