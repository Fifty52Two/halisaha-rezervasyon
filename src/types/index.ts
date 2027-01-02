export type BookingStatus = "active" | "cancelled_by_user" | "cancelled_by_admin";

export interface Profile {
  id: string;
  name: string;
  email: string;
  phone: string | null; // "+905321234567"
  isAdmin: boolean;
  nameChangedAt: string | null;
}

export interface Settings {
  weekdayStart: string; // "HH:MM"
  weekdayEnd: string;
  weekendStart: string;
  weekendEnd: string;
  bookingWindowDays: number;
  minPlayers: number;
  maxPlayers: number;
  minCancelHours: number;
  maxActiveBookings: number; // 0 = sınırsız
  autoApprove: boolean; // açıksa istekler admin onayı beklemeden onaylanır
  requireReceipt: boolean; // açıksa istek ancak dekontla birlikte gönderilir
  payIban: string; // "" = girilmemiş
  payName: string;
  payDescription: string; // havale açıklaması şablonu; "" = varsayılan (lib/payment.ts)
  payNote: string;
  payHoldMinutes: number; // ödeme yapılırken saatin tutulduğu süre
}

export interface SessionView {
  id: string;
  date: string;     // "YYYY-MM-DD" (Türkiye)
  time: string;     // "HH:MM" (Türkiye)
  startsAt: string; // ISO
  opensOn: string;  // rezervasyonun açıldığı tarih
  isBooked: boolean;
  isHeld: boolean; // başka biri şu an ödeme yapıyor
  isClosed: boolean;
  closureReason: string | null;
  myBookingId: string | null;
  myPlayerCount: number | null;
  myPending: boolean; // benim isteğim, onay bekliyor
}

export interface Player {
  seat: number;
  fullName: string;
  isBooker: boolean;
}

export type ReceiptMime = "image/jpeg" | "image/png" | "image/webp" | "application/pdf";

export interface ReceiptInfo {
  mime: ReceiptMime;
  uploadedAt: string;
}

export interface MyBooking {
  id: string;
  startsAt: string;
  date: string;
  time: string;
  status: BookingStatus;
  cancelReason: string | null;
  playerCount: number;
  approved: boolean; // false: onay bekliyor (aktifse) ya da istek reddedildi (iptalse)
  receipt: ReceiptInfo | null;
  receiptPurged: boolean; // dekont yüklenmişti, saklama süresi dolunca dosyası silindi
}

export interface CancelledBooking {
  bookingId: string;
  userId: string;
  email: string;
  name: string;
  date: string;
  time: string;
}

export interface MemberRow {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  isAdmin: boolean;
  createdAt: string;
  activeBookings: number;
  totalBookings: number;
}

export interface AdminOverview {
  memberCount: number;
  todayBookings: number;
  weekBookings: number;
  upcomingBookings: number;
  pendingRequests: number;
  missingReceipts: number;
}

export interface AdminSession {
  id: string;
  time: string;
  startsAt: string;
  isClosed: boolean;
  closureReason: string | null;
  booking: {
    id: string;
    userId: string;
    name: string;
    email: string;
    phone: string | null;
    playerCount: number;
    approved: boolean;
    receiptMime: ReceiptMime | null;
    receiptPurged: boolean;
  } | null;
}

/** Admin listelerinde (bekleyen istek, eksik dekont) bir rezervasyon ve sahibinin iletişim bilgisi. */
export interface AdminBookingContact {
  bookingId: string;
  startsAt: string;
  date: string;
  time: string;
  userId: string;
  name: string;
  email: string;
  phone: string | null;
  playerCount: number;
}

export interface PendingRequest extends AdminBookingContact {
  requestedAt: string;
  receiptMime: ReceiptMime | null;
}

export interface MissingReceipt extends AdminBookingContact {
  reminders: number;
  remindedAt: string | null;
}

export interface RecentReceipt {
  bookingId: string;
  date: string;
  time: string;
  name: string;
  mime: ReceiptMime;
  sizeBytes: number;
  uploadedAt: string;
}

export type ActionResult = { ok: true; message?: string } | { ok: false; error: string };

export interface AdminStats {
  bookings: number; // onaylı kiralama (iptal edilmemiş)
  played: number; // bunlardan saati geçmiş olanlar
  players: number;
  bookers: number; // farklı kişi
  cancelledByUser: number;
  rejected: number;
  cancelledByAdmin: number;
  withReceipt: number; // oynanmış ve dekontu olan
  capacityPast: number; // dönemde saati geçmiş açık saat sayısı (mevcut programa göre)
  byHour: { h: number; n: number }[];
  byWeekday: { d: number; n: number }[]; // 1 = Pazartesi … 7 = Pazar
  heat: { d: number; h: number; n: number }[];
  top: { name: string; n: number }[];
  byMonth: { m: string; n: number }[]; // "YYYY-MM", son 12 ay
}
