"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { bookSession, cancelMyBooking, fetchMyBookings, fetchMyBookingPlayers, updateBookingPlayers } from "@/lib/data/member";
import { errorCode } from "@/lib/data/rpc";
import { messageFor } from "@/lib/errors";
import { pushToAdmins } from "@/lib/push";
import { dateLong, sessionRange } from "@/lib/time";
import { otherPlayersSchema, uuidSchema } from "@/lib/validation";
import type { ActionResult, Player } from "@/types";

function refresh() {
  revalidatePath("/");
  revalidatePath("/reservations");
  revalidatePath("/admin");
}

const bookSchema = z.object({ sessionId: uuidSchema, others: otherPlayersSchema });

/**
 * Saha isteği gönderir. others: rezervasyonu yapan HARİÇ oyuncuların ad soyadı.
 * Otomatik onay kapalıysa istek admin onayı bekler ve adminlere web bildirimi gider.
 */
export async function book(input: { sessionId: string; others: string[] }): Promise<ActionResult> {
  const parsed = bookSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: messageFor("invalid_player_name") };

  try {
    const supabase = await createClient();
    const bookingId = await bookSession(supabase, parsed.data.sessionId, parsed.data.others);
    refresh();

    const mine = (await fetchMyBookings(supabase)).find((b) => b.id === bookingId);
    const count = parsed.data.others.length + 1;
    if (mine && !mine.approved) {
      const profile = await getProfile();
      // Bildirim yanıttan sonra gider; kullanıcı beklemez.
      after(() =>
        pushToAdmins({
          title: "Yeni saha isteği",
          body: `${profile?.name ?? "Bir üye"} · ${dateLong(mine.date)}, ${sessionRange(mine.time)} · ${count} kişi`,
          url: "/admin?tab=istekler",
          tag: `istek-${bookingId}`,
        })
      );
      return {
        ok: true,
        message: `İsteğin yönetime gitti (${count} kişi). Onaylanınca e-posta ile haber vereceğiz.`,
      };
    }
    return { ok: true, message: `Saha senin! ${count} kişilik rezervasyonun tamam.` };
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
