"use server";

import { randomUUID } from "node:crypto";
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getProfile, getUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  bookSession,
  cancelMyBooking,
  fetchMyBookings,
  fetchMyBookingPlayers,
  holdSession,
  updateBookingPlayers,
} from "@/lib/data/member";
import { errorCode } from "@/lib/data/rpc";
import { messageFor } from "@/lib/errors";
import { pushToAdmins } from "@/lib/push";
import { MAX_RECEIPT_BYTES, removeReceipt, sniffReceipt, storeReceipt } from "@/lib/receipts";
import { dateLong, sessionRange } from "@/lib/time";
import { otherPlayersSchema, uuidSchema } from "@/lib/validation";
import type { ActionResult, Player } from "@/types";

function refresh() {
  revalidatePath("/");
  revalidatePath("/reservations");
  revalidatePath("/admin");
}

const bookSchema = z.object({ sessionId: uuidSchema, others: otherPlayersSchema });

/** İstek kaydedildikten sonra: sayfaları tazeler, onay gerekiyorsa adminlere bildirim gönderir. */
async function booked(
  supabase: Awaited<ReturnType<typeof createClient>>,
  bookingId: string,
  count: number,
  withReceipt: boolean
): Promise<ActionResult> {
  refresh();
  const mine = (await fetchMyBookings(supabase)).find((b) => b.id === bookingId);
  if (!mine || mine.approved) return { ok: true, message: `Saha senin! ${count} kişilik rezervasyonun tamam.` };

  const profile = await getProfile();
  // Bildirim yanıttan sonra gider; kullanıcı beklemez.
  after(() =>
    pushToAdmins({
      title: withReceipt ? "Yeni saha isteği (dekontlu)" : "Yeni saha isteği",
      body: `${profile?.name ?? "Bir üye"} · ${dateLong(mine.date)}, ${sessionRange(mine.time)} · ${count} kişi`,
      url: "/admin?tab=istekler",
      tag: `istek-${bookingId}`,
    })
  );
  return {
    ok: true,
    message: `${withReceipt ? "İsteğin ve dekontun" : "İsteğin"} yönetime gitti (${count} kişi). Onaylanınca e-posta ile haber vereceğiz.`,
  };
}

/** Ödeme adımını açar: isteğin kurallarını baştan kontrol eder ve saati kısa süre bu kullanıcı için tutar. */
export async function startPayment(input: {
  sessionId: string;
  others: string[];
}): Promise<{ ok: true; holdUntil: string | null } | { ok: false; error: string }> {
  const parsed = bookSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: messageFor("invalid_player_name") };
  try {
    const holdUntil = await holdSession(await createClient(), parsed.data.sessionId, parsed.data.others);
    return { ok: true, holdUntil };
  } catch (err) {
    return { ok: false, error: messageFor(errorCode(err)) };
  }
}

/**
 * Dekontlu saha isteği. Sıra: 1) girdi ve dosya içeriği doğrulanır, 2) veritabanı bu kullanıcının bu saati
 * alabileceğini onaylar, 3) dosya özel kovaya yazılır, 4) istek ve dekont tek işlemde kaydedilir.
 * 4. adım başarısızsa dosya geri silinir.
 */
export async function requestWithReceipt(form: FormData): Promise<ActionResult> {
  let others: unknown;
  try {
    others = JSON.parse(String(form.get("others") ?? ""));
  } catch {
    return { ok: false, error: messageFor("invalid_input") };
  }
  const parsed = bookSchema.safeParse({ sessionId: form.get("sessionId"), others });
  if (!parsed.success) return { ok: false, error: messageFor("invalid_player_name") };
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0 || file.size > MAX_RECEIPT_BYTES) {
    return { ok: false, error: messageFor("invalid_receipt") };
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniffReceipt(bytes);
  if (!kind) return { ok: false, error: messageFor("invalid_receipt") };

  const user = await getUser();
  if (!user) return { ok: false, error: messageFor("not_authenticated") };
  const supabase = await createClient();
  const { sessionId, others: names } = parsed.data;

  // Kullanıcı bu noktada ödemeyi yapmış olabilir: saat kaptırıldıysa ne yapacağını söyle.
  const failed = (err: unknown): ActionResult => {
    const code = errorCode(err);
    return { ok: false, error: messageFor(code === "pitch_taken" || code === "pitch_held" ? "slot_lost_after_payment" : code) };
  };

  try {
    await holdSession(supabase, sessionId, names);
  } catch (err) {
    return failed(err);
  }

  const path = `${user.id}/${randomUUID()}.${kind.ext}`;
  try {
    await storeReceipt(path, bytes, kind.mime);
  } catch (err) {
    console.error("Dekont yüklenemedi:", err instanceof Error ? err.message : err);
    return { ok: false, error: messageFor("upload_failed") };
  }

  let bookingId: string;
  try {
    bookingId = await bookSession(supabase, sessionId, names, { path, mime: kind.mime, size: bytes.length });
  } catch (err) {
    await removeReceipt(path);
    return failed(err);
  }
  return booked(supabase, bookingId, names.length + 1, true);
}

/**
 * Saha isteği gönderir (dekont zorunlu değilken). others: rezervasyonu yapan HARİÇ oyuncuların ad soyadı.
 * Otomatik onay kapalıysa istek admin onayı bekler ve adminlere web bildirimi gider.
 */
export async function book(input: { sessionId: string; others: string[] }): Promise<ActionResult> {
  const parsed = bookSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: messageFor("invalid_player_name") };

  try {
    const supabase = await createClient();
    const bookingId = await bookSession(supabase, parsed.data.sessionId, parsed.data.others);
    return await booked(supabase, bookingId, parsed.data.others.length + 1, false);
  } catch (err) {
    return { ok: false, error: messageFor(errorCode(err)) };
  }
}

const updateSchema = z.object({ bookingId: uuidSchema, others: otherPlayersSchema });

export async function updatePlayers(input: { bookingId: string; others: string[] }): Promise<ActionResult> {
  const parsed = updateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: messageFor("invalid_player_name") };

  try {
    const supabase = await createClient();
    await updateBookingPlayers(supabase, parsed.data.bookingId, parsed.data.others);
    refresh();
    return { ok: true, message: `Oyuncu listesi güncellendi (${parsed.data.others.length + 1} kişi).` };
  } catch (err) {
    return { ok: false, error: messageFor(errorCode(err)) };
  }
}

/** Kendi rezervasyonunun oyuncu listesi (düzenleme penceresi için). */
export async function loadPlayers(input: { bookingId: string }): Promise<{ ok: true; players: Player[] } | { ok: false; error: string }> {
  const bookingId = uuidSchema.safeParse(input.bookingId);
  if (!bookingId.success) return { ok: false, error: messageFor("invalid_input") };
  try {
    const supabase = await createClient();
    return { ok: true, players: await fetchMyBookingPlayers(supabase, bookingId.data) };
  } catch (err) {
    return { ok: false, error: messageFor(errorCode(err)) };
  }
}

export async function cancel(input: { bookingId: string }): Promise<ActionResult> {
  const bookingId = uuidSchema.safeParse(input.bookingId);
  if (!bookingId.success) return { ok: false, error: messageFor("invalid_input") };

  try {
    const supabase = await createClient();
    await cancelMyBooking(supabase, bookingId.data);
    refresh();
    return { ok: true, message: "İptal edildi, saat tekrar boşa çıktı." };
  } catch (err) {
    return { ok: false, error: messageFor(errorCode(err)) };
  }
}
