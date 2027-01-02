import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { callRpc } from "./rpc";
import { hhmm } from "@/lib/time";
import type { BookingStatus, MyBooking, Player, ReceiptMime, SessionView, Settings } from "@/types";

interface WeekRow {
  session_id: string;
  local_date: string;
  local_time: string;
  starts_at: string;
  is_booked: boolean;
  is_held: boolean;
  is_closed: boolean;
  closure_reason: string | null;
  my_booking_id: string | null;
  my_player_count: number | null;
  my_pending: boolean | null;
  opens_on: string;
}

export async function fetchWeek(client: SupabaseClient, weekStart: string): Promise<SessionView[]> {
  const rows = (await callRpc<WeekRow[] | null>(client, "get_week", { p_week_start: weekStart })) ?? [];
  return rows.map((r) => ({
    id: r.session_id,
    date: r.local_date,
    time: hhmm(r.local_time),
    startsAt: r.starts_at,
    opensOn: r.opens_on,
    isBooked: r.is_booked,
    isHeld: r.is_held,
    isClosed: r.is_closed,
    closureReason: r.closure_reason,
    myBookingId: r.my_booking_id,
    myPlayerCount: r.my_booking_id ? r.my_player_count : null,
    myPending: Boolean(r.my_booking_id && r.my_pending),
  }));
}

/** get_my_bookings ve admin_member_bookings aynı satırı döndürür. */
export interface BookingRow {
  booking_id: string;
  starts_at: string;
  local_date: string;
  local_time: string;
  status: BookingStatus;
  cancel_reason: string | null;
  player_count: number;
  approved: boolean;
  receipt_mime: ReceiptMime | null;
  receipt_at: string | null;
}

export function mapBookings(rows: BookingRow[] | null): MyBooking[] {
  return (rows ?? []).map((r) => ({
    id: r.booking_id,
    startsAt: r.starts_at,
    date: r.local_date,
    time: hhmm(r.local_time),
    status: r.status,
    cancelReason: r.cancel_reason,
    playerCount: r.player_count,
    approved: r.approved,
    receipt: r.receipt_mime && r.receipt_at ? { mime: r.receipt_mime, uploadedAt: r.receipt_at } : null,
    receiptPurged: !r.receipt_mime && r.receipt_at !== null,
  }));
}

export async function fetchMyBookings(client: SupabaseClient): Promise<MyBooking[]> {
  return mapBookings(await callRpc<BookingRow[] | null>(client, "get_my_bookings"));
}

export function mapPlayers(rows: { seat: number; full_name: string; is_booker: boolean }[] | null): Player[] {
  return (rows ?? []).map((r) => ({ seat: r.seat, fullName: r.full_name, isBooker: r.is_booker }));
}

/** Oyuncu listesi; veritabanı yalnızca rezervasyonun sahibine döndürür. */
export async function fetchMyBookingPlayers(client: SupabaseClient, bookingId: string): Promise<Player[]> {
  return mapPlayers(await callRpc(client, "get_booking_players", { p_booking_id: bookingId }));
}

interface SettingsRow {
  weekday_start: string;
  weekday_end: string;
  weekend_start: string;
  weekend_end: string;
  booking_window_days: number;
  min_players: number;
  max_players: number;
  min_cancel_hours: number;
  max_active_bookings: number;
  auto_approve: boolean | null;
  require_receipt: boolean;
  pay_iban: string | null;
  pay_name: string | null;
  pay_description: string | null;
  pay_note: string | null;
  pay_hold_minutes: number;
}

export async function fetchSettings(client: SupabaseClient): Promise<Settings> {
  const r = await callRpc<SettingsRow>(client, "get_settings");
  return {
    weekdayStart: hhmm(r.weekday_start),
    weekdayEnd: hhmm(r.weekday_end),
    weekendStart: hhmm(r.weekend_start),
    weekendEnd: hhmm(r.weekend_end),
    bookingWindowDays: r.booking_window_days,
    minPlayers: r.min_players,
    maxPlayers: r.max_players,
    minCancelHours: r.min_cancel_hours,
    maxActiveBookings: r.max_active_bookings,
    autoApprove: Boolean(r.auto_approve),
    requireReceipt: r.require_receipt,
    payIban: r.pay_iban ?? "",
    payName: r.pay_name ?? "",
    payDescription: r.pay_description ?? "",
    payNote: r.pay_note ?? "",
    payHoldMinutes: r.pay_hold_minutes,
  };
}

/** Saha isteği oluşturur; dekont verildiyse aynı işlemde kaydedilir. Dönüş: rezervasyon id. */
export function bookSession(
  client: SupabaseClient,
  sessionId: string,
  others: string[],
  receipt?: { path: string; mime: ReceiptMime; size: number }
) {
  return callRpc<string>(client, "book_session", {
    p_session_id: sessionId,
    p_others: others,
    ...(receipt && { p_receipt_path: receipt.path, p_receipt_mime: receipt.mime, p_receipt_size: receipt.size }),
  });
}

/** Ödeme süresince saati bu kullanıcı için tutar. Dönüş: bitiş zamanı (ISO) ya da tutulamadıysa null. */
export function holdSession(client: SupabaseClient, sessionId: string, others: string[]) {
  return callRpc<string | null>(client, "hold_session", { p_session_id: sessionId, p_others: others });
}

export function updateBookingPlayers(client: SupabaseClient, bookingId: string, others: string[]) {
  return callRpc<null>(client, "update_booking_players", { p_booking_id: bookingId, p_others: others });
}

export function cancelMyBooking(client: SupabaseClient, bookingId: string) {
  return callRpc<null>(client, "cancel_booking", { p_booking_id: bookingId });
}

export function updateMyName(client: SupabaseClient, name: string) {
  return callRpc<null>(client, "update_my_name", { p_name: name });
}

export function updateMyPhone(client: SupabaseClient, phone: string | null) {
  return callRpc<null>(client, "update_my_phone", { p_phone: phone });
}

export function submitFeedback(client: SupabaseClient, message: string) {
  return callRpc<null>(client, "submit_feedback", { p_message: message });
}

/** Kayıtlı diziliş (ham JSON); yalnızca rezervasyonun sahibine döner. Doğrulama lib/lineup.ts'te. */
export function fetchLineup(client: SupabaseClient, bookingId: string) {
  return callRpc<unknown>(client, "get_lineup", { p_booking_id: bookingId });
}

export function saveLineupRpc(client: SupabaseClient, bookingId: string, data: unknown) {
  return callRpc<null>(client, "save_lineup", { p_booking_id: bookingId, p_data: data });
}

// ---------- Web bildirimi ----------

export function savePushSubscription(client: SupabaseClient, s: { endpoint: string; p256dh: string; auth: string }) {
  return callRpc<null>(client, "save_push_subscription", {
    p_endpoint: s.endpoint,
    p_p256dh: s.p256dh,
    p_auth: s.auth,
  });
}

export function deletePushSubscription(client: SupabaseClient, endpoint: string) {
  return callRpc<null>(client, "delete_push_subscription", { p_endpoint: endpoint });
}

// ---------- Dekont ----------

/** Yetki kontrolü: sahibi ya da admin, rezervasyon aktif ve onaylı. Yetkisizse RpcError fırlatır. */
export function prepareReceiptUpload(client: SupabaseClient, bookingId: string) {
  return callRpc<null>(client, "prepare_receipt_upload", { p_booking_id: bookingId });
}

/** Dosyayı rezervasyona bağlar; eski dosya varsa yolunu döndürür. */
export function attachReceipt(
  client: SupabaseClient,
  input: { bookingId: string; path: string; mime: ReceiptMime; size: number }
) {
  return callRpc<string | null>(client, "attach_receipt", {
    p_booking_id: input.bookingId,
    p_path: input.path,
    p_mime: input.mime,
    p_size: input.size,
  });
}

/** Dekont bilgisi; yalnızca sahibine ve admine döner. */
export async function fetchReceipt(client: SupabaseClient, bookingId: string) {
  const rows = await callRpc<
    { path: string; mime: ReceiptMime; local_date: string; local_time: string; name: string }[] | null
  >(client, "get_receipt", { p_booking_id: bookingId });
  const r = rows?.[0];
  return r ? { path: r.path, mime: r.mime, date: r.local_date, time: hhmm(r.local_time), name: r.name } : null;
}
