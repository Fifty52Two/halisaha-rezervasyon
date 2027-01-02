import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { callRpc } from "./rpc";
import { mapBookings, mapPlayers, type BookingRow } from "./member";
import { hhmm } from "@/lib/time";
import type { SettingsInput } from "@/lib/validation";
import type {
  AdminOverview,
  AdminStats,
  AdminSession,
  CancelledBooking,
  MemberRow,
  MissingReceipt,
  MyBooking,
  PendingRequest,
  Player,
  ReceiptMime,
  RecentReceipt,
} from "@/types";

interface CancelledRow {
  booking_id: string;
  user_id: string;
  email: string;
  name: string;
  local_date: string;
  local_time: string;
}

function mapCancelled(rows: CancelledRow[] | null): CancelledBooking[] {
  return (rows ?? []).map((r) => ({
    bookingId: r.booking_id,
    userId: r.user_id,
    email: r.email,
    name: r.name,
    date: r.local_date,
    time: hhmm(r.local_time),
  }));
}

export async function fetchOverview(client: SupabaseClient): Promise<AdminOverview> {
  const rows = await callRpc<
    {
      member_count: number;
      today_bookings: number;
      week_bookings: number;
      upcoming_bookings: number;
      pending_requests: number;
      missing_receipts: number;
    }[]
  >(client, "admin_overview");
  const r = rows[0];
  return {
    memberCount: r?.member_count ?? 0,
    todayBookings: r?.today_bookings ?? 0,
    weekBookings: r?.week_bookings ?? 0,
    upcomingBookings: r?.upcoming_bookings ?? 0,
    pendingRequests: r?.pending_requests ?? 0,
    missingReceipts: r?.missing_receipts ?? 0,
  };
}

export async function fetchMembers(client: SupabaseClient, query: string): Promise<MemberRow[]> {
  const rows =
    (await callRpc<
      {
        id: string;
        name: string;
        email: string;
        phone: string | null;
        is_admin: boolean;
        created_at: string;
        active_bookings: number;
        total_bookings: number;
      }[] | null
    >(client, "admin_list_members", { p_query: query })) ?? [];
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    email: r.email,
    phone: r.phone,
    isAdmin: r.is_admin,
    createdAt: r.created_at,
    activeBookings: r.active_bookings,
    totalBookings: r.total_bookings,
  }));
}

export async function fetchMember(client: SupabaseClient, userId: string) {
  const rows = await callRpc<
    { id: string; name: string; email: string; phone: string | null; is_admin: boolean }[] | null
  >(client, "admin_get_member", { p_user_id: userId });
  const r = rows?.[0];
  return r ? { id: r.id, name: r.name, email: r.email, phone: r.phone, isAdmin: r.is_admin } : null;
}

export async function fetchMemberBookings(client: SupabaseClient, userId: string): Promise<MyBooking[]> {
  return mapBookings(await callRpc<BookingRow[] | null>(client, "admin_member_bookings", { p_user_id: userId }));
}

export function setAdmin(client: SupabaseClient, userId: string, isAdmin: boolean) {
  return callRpc<null>(client, "admin_set_admin", { p_user_id: userId, p_is_admin: isAdmin });
}

/** Silinecek üyenin dekont dosyalarının yollarını döndürür. */
export function prepareDelete(client: SupabaseClient, userId: string) {
  return callRpc<string[] | null>(client, "admin_prepare_delete", { p_user_id: userId });
}

export async function fetchDay(client: SupabaseClient, date: string): Promise<AdminSession[]> {
  const rows =
    (await callRpc<
      {
        session_id: string;
        local_time: string;
        starts_at: string;
        is_closed: boolean;
        closure_reason: string | null;
        booking_id: string | null;
        user_id: string | null;
        name: string | null;
        email: string | null;
        phone: string | null;
        player_count: number | null;
        approved: boolean | null;
        receipt_mime: ReceiptMime | null;
        receipt_purged: boolean;
      }[] | null
    >(client, "admin_day", { p_date: date })) ?? [];
  return rows.map((r) => ({
    id: r.session_id,
    time: hhmm(r.local_time),
    startsAt: r.starts_at,
    isClosed: r.is_closed,
    closureReason: r.closure_reason,
    booking:
      r.booking_id && r.user_id
        ? {
            id: r.booking_id,
            userId: r.user_id,
            name: r.name ?? "",
            email: r.email ?? "",
            phone: r.phone,
            playerCount: r.player_count ?? 0,
            approved: Boolean(r.approved),
            receiptMime: r.receipt_mime,
            receiptPurged: r.receipt_purged,
          }
        : null,
  }));
}

export async function fetchBookingPlayers(client: SupabaseClient, bookingId: string): Promise<Player[]> {
  return mapPlayers(await callRpc(client, "admin_booking_players", { p_booking_id: bookingId }));
}

export async function closeSession(client: SupabaseClient, sessionId: string, reason: string) {
  return mapCancelled(await callRpc<CancelledRow[] | null>(client, "admin_close", { p_session_id: sessionId, p_reason: reason }));
}

export async function closeDay(client: SupabaseClient, date: string, reason: string) {
  return mapCancelled(await callRpc<CancelledRow[] | null>(client, "admin_close_day", { p_date: date, p_reason: reason }));
}

export function reopen(client: SupabaseClient, sessionId: string) {
  return callRpc<null>(client, "admin_reopen", { p_session_id: sessionId });
}

export async function cancelBooking(client: SupabaseClient, bookingId: string, reason: string) {
  return mapCancelled(
    await callRpc<CancelledRow[] | null>(client, "admin_cancel_booking", { p_booking_id: bookingId, p_reason: reason })
  );
}

/** Kaydeder; otomatik onay açıldıysa o anda onaylanan bekleyen istek sayısını döndürür. */
export async function updateSettings(client: SupabaseClient, s: SettingsInput): Promise<number> {
  const approved = await callRpc<number | null>(client, "admin_update_settings", {
    p_weekday_start: s.weekdayStart,
    p_weekday_end: s.weekdayEnd,
    p_weekend_start: s.weekendStart,
    p_weekend_end: s.weekendEnd,
    p_booking_window_days: s.bookingWindowDays,
    p_min_players: s.minPlayers,
    p_max_players: s.maxPlayers,
    p_min_cancel_hours: s.minCancelHours,
    p_max_active_bookings: s.maxActiveBookings,
    p_auto_approve: s.autoApprove,
    p_require_receipt: s.requireReceipt,
    p_pay_iban: s.payIban,
    p_pay_name: s.payName,
    p_pay_description: s.payDescription,
    p_pay_note: s.payNote,
    p_pay_hold_minutes: s.payHoldMinutes,
  });
  return approved ?? 0;
}

// ---------- İstekler ----------

interface ContactRow {
  booking_id: string;
  starts_at: string;
  local_date: string;
  local_time: string;
  user_id: string;
  name: string;
  email: string;
  phone: string | null;
  player_count: number;
}

function mapContact(r: ContactRow) {
  return {
    bookingId: r.booking_id,
    startsAt: r.starts_at,
    date: r.local_date,
    time: hhmm(r.local_time),
    userId: r.user_id,
    name: r.name,
    email: r.email,
    phone: r.phone,
    playerCount: r.player_count,
  };
}

export async function fetchPendingRequests(client: SupabaseClient): Promise<PendingRequest[]> {
  const rows = (await callRpc<(ContactRow & { requested_at: string; receipt_mime: ReceiptMime | null })[] | null>(
      client,
      "admin_pending_requests"
    )) ?? [];
  return rows.map((r) => ({ ...mapContact(r), requestedAt: r.requested_at, receiptMime: r.receipt_mime }));
}

export async function approveBooking(client: SupabaseClient, bookingId: string) {
  return mapCancelled(await callRpc<CancelledRow[] | null>(client, "admin_approve_booking", { p_booking_id: bookingId }));
}

export async function rejectBooking(client: SupabaseClient, bookingId: string, reason: string) {
  return mapCancelled(
    await callRpc<CancelledRow[] | null>(client, "admin_reject_booking", { p_booking_id: bookingId, p_reason: reason })
  );
}

// ---------- Dekontlar ----------

export async function fetchMissingReceipts(client: SupabaseClient): Promise<MissingReceipt[]> {
  const rows =
    (await callRpc<(ContactRow & { reminders: number; reminded_at: string | null })[] | null>(
      client,
      "admin_missing_receipts"
    )) ?? [];
  return rows.map((r) => ({ ...mapContact(r), reminders: r.reminders, remindedAt: r.reminded_at }));
}

export async function fetchRecentReceipts(client: SupabaseClient): Promise<RecentReceipt[]> {
  const rows =
    (await callRpc<
      {
        booking_id: string;
        local_date: string;
        local_time: string;
        name: string;
        mime: ReceiptMime;
        size_bytes: number;
        uploaded_at: string;
      }[] | null
    >(client, "admin_recent_receipts")) ?? [];
  return rows.map((r) => ({
    bookingId: r.booking_id,
    date: r.local_date,
    time: hhmm(r.local_time),
    name: r.name,
    mime: r.mime,
    sizeBytes: r.size_bytes,
    uploadedAt: r.uploaded_at,
  }));
}

export async function markReminded(client: SupabaseClient, bookingId: string) {
  return mapCancelled(await callRpc<CancelledRow[] | null>(client, "admin_mark_reminded", { p_booking_id: bookingId }));
}

// ---------- İstatistik ----------

export async function fetchStats(client: SupabaseClient, from: string, to: string): Promise<AdminStats> {
  const r = await callRpc<{
    bookings: number;
    played: number;
    players: number;
    bookers: number;
    cancelled_by_user: number;
    rejected: number;
    cancelled_by_admin: number;
    with_receipt: number;
    capacity_past: number;
    by_hour: { h: number; n: number }[];
    by_weekday: { d: number; n: number }[];
    heat: { d: number; h: number; n: number }[];
    top: { name: string; n: number }[];
    by_month: { m: string; n: number }[];
  }>(client, "admin_stats", { p_from: from, p_to: to });
  return {
    bookings: r.bookings,
    played: r.played,
    players: r.players,
    bookers: r.bookers,
    cancelledByUser: r.cancelled_by_user,
    rejected: r.rejected,
    cancelledByAdmin: r.cancelled_by_admin,
    withReceipt: r.with_receipt,
    capacityPast: r.capacity_past,
    byHour: r.by_hour ?? [],
    byWeekday: r.by_weekday ?? [],
    heat: r.heat ?? [],
    top: r.top ?? [],
    byMonth: r.by_month ?? [],
  };
}
