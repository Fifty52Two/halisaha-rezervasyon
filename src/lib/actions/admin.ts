"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getAdminProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import * as adminData from "@/lib/data/admin";
import { fetchReceipt } from "@/lib/data/member";
import { errorCode } from "@/lib/data/rpc";
import {
  bookingApprovedEmail,
  bookingCancelledEmail,
  bookingRejectedEmail,
  receiptReminderEmail,
  warningEmail,
} from "@/lib/email/templates";
import { getMailer } from "@/lib/email/mailer";
import { messageFor } from "@/lib/errors";
import { pushToUser } from "@/lib/push";
import { removeReceipt } from "@/lib/receipts";
import { dateLong, sessionRange } from "@/lib/time";
import {
  dateSchema,
  messageSchema,
  reasonSchema,
  settingsSchema,
  subjectSchema,
  uuidSchema,
  type SettingsInput,
} from "@/lib/validation";
import type { ActionResult, CancelledBooking, Player } from "@/types";

/**
 * Her admin action'ı: (1) oturumdaki kullanıcının admin olduğunu doğrular,
 * (2) girdiyi doğrular, (3) veritabanı fonksiyonunu kullanıcının oturumuyla çağırır.
 * Veritabanı da assert_admin() ile ayrıca kontrol eder (derinlemesine savunma).
 */
async function withAdmin(
  run: (client: Awaited<ReturnType<typeof createClient>>) => Promise<ActionResult>
): Promise<ActionResult> {
  const admin = await getAdminProfile();
  if (!admin) return { ok: false, error: messageFor("forbidden") };
  try {
    const client = await createClient();
    const result = await run(client);
    revalidatePath("/admin");
    revalidatePath("/");
    revalidatePath("/reservations");
    return result;
  } catch (err) {
    return { ok: false, error: messageFor(errorCode(err)) };
  }
}

const invalid = (): ActionResult => ({ ok: false, error: messageFor("invalid_input") });

async function notifyCancelled(list: CancelledBooking[], reason: string): Promise<number> {
  const mailer = getMailer();
  const results = await Promise.allSettled(
    list.map((b) =>
      mailer.send({
        to: [b.email],
        ...bookingCancelledEmail({ name: b.name, date: b.date, time: b.time, reason }),
      })
    )
  );
  return results.filter((r) => r.status === "fulfilled" && r.value).length;
}

function cancelledMessage(count: number, mailed: number): string {
  if (count === 0) return "Kapatıldı. Etkilenen rezervasyon yoktu.";
  return `${count} rezervasyon iptal edildi, ${mailed} kişiye e-posta gönderildi.`;
}

// ---------- Üyeler ----------

export async function setMemberAdmin(input: { userId: string; isAdmin: boolean }): Promise<ActionResult> {
  const parsed = z.object({ userId: uuidSchema, isAdmin: z.boolean() }).safeParse(input);
  if (!parsed.success) return invalid();
  return withAdmin(async (client) => {
    await adminData.setAdmin(client, parsed.data.userId, parsed.data.isAdmin);
    return { ok: true, message: parsed.data.isAdmin ? "Admin yapıldı." : "Admin yetkisi kaldırıldı." };
  });
}

export async function deleteMember(input: { userId: string }): Promise<ActionResult> {
  const userId = uuidSchema.safeParse(input.userId);
  if (!userId.success) return invalid();
  return withAdmin(async (client) => {
    // Yetki + kendini silme kontrolü + log veritabanında; silme işlemi secret key ile.
    const receipts = await adminData.prepareDelete(client, userId.data);
    const { error } = await createAdminClient().auth.admin.deleteUser(userId.data);
    if (error) {
      console.error("Kullanıcı silinemedi:", error.message);
      return { ok: false, error: "Üye silinemedi. Lütfen tekrar dene." };
    }
    // Dekontlar kişisel veri: hesapla birlikte dosyalar da silinir.
    await Promise.all((receipts ?? []).map(removeReceipt));
    return { ok: true, message: "Üye silindi." };
  });
}

export async function sendWarning(input: { userId: string; subject: string; message: string }): Promise<ActionResult> {
  const parsed = z
    .object({ userId: uuidSchema, subject: subjectSchema, message: messageSchema })
    .safeParse(input);
  if (!parsed.success) return invalid();
  return withAdmin(async (client) => {
    const member = await adminData.fetchMember(client, parsed.data.userId);
    if (!member) return { ok: false, error: messageFor("member_not_found") };
    const mail = warningEmail({ name: member.name, subject: parsed.data.subject, message: parsed.data.message });
    const sent = await getMailer().send({ to: [member.email], ...mail });
    return sent ? { ok: true, message: "E-posta gönderildi." } : { ok: false, error: "E-posta gönderilemedi." };
  });
}

// ---------- İstekler ----------

export async function approveRequest(input: { bookingId: string }): Promise<ActionResult> {
  const bookingId = uuidSchema.safeParse(input.bookingId);
  if (!bookingId.success) return invalid();
  return withAdmin(async (client) => {
    const [b] = await adminData.approveBooking(client, bookingId.data);
    if (b) {
      const hasReceipt = (await fetchReceipt(client, b.bookingId)) !== null;
      const sent = await getMailer().send({ to: [b.email], ...bookingApprovedEmail({ ...b, hasReceipt }) });
      after(() =>
        pushToUser(b.userId, {
          title: "Rezervasyonun onaylandı",
          body: `${dateLong(b.date)}, ${sessionRange(b.time)} — saha senin!`,
          url: "/reservations",
          tag: `onay-${b.bookingId}`,
        })
      );
      return { ok: true, message: sent ? `Onaylandı, ${b.name} adlı kişiye e-posta gitti.` : "Onaylandı." };
    }
    return { ok: true, message: "Onaylandı." };
  });
}

export async function rejectRequest(input: { bookingId: string; reason: string }): Promise<ActionResult> {
  const parsed = z.object({ bookingId: uuidSchema, reason: reasonSchema }).safeParse(input);
  if (!parsed.success) return { ok: false, error: messageFor("invalid_reason") };
  return withAdmin(async (client) => {
    const [b] = await adminData.rejectBooking(client, parsed.data.bookingId, parsed.data.reason);
    if (b) {
      await getMailer().send({ to: [b.email], ...bookingRejectedEmail({ ...b, reason: parsed.data.reason }) });
      after(() =>
        pushToUser(b.userId, {
          title: "Saha isteğin onaylanmadı",
          body: `${dateLong(b.date)}, ${sessionRange(b.time)} · ${parsed.data.reason}`,
          url: "/reservations",
          tag: `onay-${b.bookingId}`,
        })
      );
    }
    return { ok: true, message: "İstek reddedildi; saat tekrar boşa çıktı." };
  });
}

// ---------- Dekontlar ----------

export async function remindReceipt(input: { bookingId: string }): Promise<ActionResult> {
  const bookingId = uuidSchema.safeParse(input.bookingId);
  if (!bookingId.success) return invalid();
  return withAdmin(async (client) => {
    const [b] = await adminData.markReminded(client, bookingId.data);
    if (!b) return { ok: false, error: messageFor("booking_not_found") };
    const sent = await getMailer().send({
      to: [b.email],
      ...receiptReminderEmail({ name: b.name, date: b.date, time: b.time, reminder: 2 }),
    });
    return sent ? { ok: true, message: "Hatırlatma e-postası gönderildi." } : { ok: false, error: "E-posta gönderilemedi." };
  });
}

// ---------- Seanslar ----------

export async function closeSession(input: { sessionId: string; reason: string }): Promise<ActionResult> {
  const parsed = z.object({ sessionId: uuidSchema, reason: reasonSchema }).safeParse(input);
  if (!parsed.success) return { ok: false, error: messageFor("invalid_reason") };
  return withAdmin(async (client) => {
    const cancelled = await adminData.closeSession(client, parsed.data.sessionId, parsed.data.reason);
    const mailed = await notifyCancelled(cancelled, parsed.data.reason);
    return { ok: true, message: cancelledMessage(cancelled.length, mailed) };
  });
}

export async function closeWholeDay(input: { date: string; reason: string }): Promise<ActionResult> {
  const parsed = z.object({ date: dateSchema, reason: reasonSchema }).safeParse(input);
  if (!parsed.success) return { ok: false, error: messageFor("invalid_reason") };
  return withAdmin(async (client) => {
    const cancelled = await adminData.closeDay(client, parsed.data.date, parsed.data.reason);
    const mailed = await notifyCancelled(cancelled, parsed.data.reason);
    return { ok: true, message: cancelledMessage(cancelled.length, mailed) };
  });
}

export async function reopenSession(input: { sessionId: string }): Promise<ActionResult> {
  const parsed = z.object({ sessionId: uuidSchema }).safeParse(input);
  if (!parsed.success) return invalid();
  return withAdmin(async (client) => {
    await adminData.reopen(client, parsed.data.sessionId);
    return { ok: true, message: "Tekrar açıldı." };
  });
}

/** Admin: bir rezervasyonun oyuncu listesi. */
export async function adminLoadPlayers(input: { bookingId: string }): Promise<{ ok: true; players: Player[] } | { ok: false; error: string }> {
  const bookingId = uuidSchema.safeParse(input.bookingId);
  if (!bookingId.success) return { ok: false, error: messageFor("invalid_input") };
  const admin = await getAdminProfile();
  if (!admin) return { ok: false, error: messageFor("forbidden") };
  try {
    const client = await createClient();
    return { ok: true, players: await adminData.fetchBookingPlayers(client, bookingId.data) };
  } catch (err) {
    return { ok: false, error: messageFor(errorCode(err)) };
  }
}

export async function adminCancelBooking(input: { bookingId: string; reason: string }): Promise<ActionResult> {
  const parsed = z.object({ bookingId: uuidSchema, reason: reasonSchema }).safeParse(input);
  if (!parsed.success) return { ok: false, error: messageFor("invalid_reason") };
  return withAdmin(async (client) => {
    const cancelled = await adminData.cancelBooking(client, parsed.data.bookingId, parsed.data.reason);
    const mailed = await notifyCancelled(cancelled, parsed.data.reason);
    return { ok: true, message: mailed > 0 ? "İptal edildi, rezervasyon sahibine e-posta gönderildi." : "İptal edildi." };
  });
}

// ---------- Ayarlar ----------

export async function saveSettings(input: SettingsInput): Promise<ActionResult> {
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) {
    const codes = parsed.error.issues.map((i) => i.message);
    const known = ["invalid_hours", "invalid_player_range", "invalid_iban", "payment_info_required"];
    const code = known.find((k) => codes.includes(k)) ?? "invalid_input";
    return { ok: false, error: `Ayarlar kaydedilmedi: ${messageFor(code)}` };
  }
  const result = await withAdmin(async (client) => {
    const approved = await adminData.updateSettings(client, parsed.data);
    return {
      ok: true,
      message:
        approved > 0
          ? `Ayarlar kaydedildi; otomatik onay açıldığı için bekleyen ${approved} istek onaylandı.`
          : "Ayarlar kaydedildi; seans programı güncellendi.",
    };
  });
  // Hata durumunda hiçbir ayarın kaydedilmediğini açıkça söyle.
  return result.ok ? result : { ok: false, error: `Ayarlar kaydedilmedi: ${result.error}` };
}
