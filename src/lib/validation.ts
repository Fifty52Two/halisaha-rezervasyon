import { z } from "zod";
import { isValidTrIban, normalizeIban } from "@/lib/iban";
import { normalizePhone } from "@/lib/phone";

// Tüm action girdileri sunucuda doğrulanır; istemci doğrulaması sadece kullanıcı kolaylığıdır.
// Asıl kurallar (oyuncu sayısı aralığı gibi) veritabanında da ayrıca kontrol edilir.
export const uuidSchema = z.string().uuid();
export const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const reasonSchema = z.string().trim().min(2).max(200);

/** Boşlukları sadeleştirir: "  Ali   Yılmaz " → "Ali Yılmaz". */
const squash = (s: string) => s.trim().replace(/\s+/g, " ");

/** Kullanıcının kendi adı: ad + soyad (en az iki kelime). */
export const nameSchema = z
  .string()
  .transform(squash)
  .pipe(z.string().min(3).max(60).regex(/ /, "Ad ve soyad"));

/** Oyuncu adı soyadı. */
export const playerNameSchema = z
  .string()
  .transform(squash)
  .pipe(z.string().min(3).max(80).regex(/ /, "Ad ve soyad"));

/** Rezervasyonu yapan HARİÇ oyuncular. Üst sınır, ayarlardaki en yüksek değerin (30) bir eksiği. */
export const otherPlayersSchema = z.array(playerNameSchema).max(29);

/** Telefon: boş = sil; değilse "+905321234567" biçimine çevrilir. */
export const phoneSchema = z
  .string()
  .max(30)
  .transform((s, ctx) => {
    const n = normalizePhone(s);
    if (n === null) {
      ctx.addIssue({ code: "custom", message: "invalid_phone" });
      return z.NEVER;
    }
    return n === "" ? null : n;
  });

export const emailSchema = z.string().trim().toLowerCase().email().max(254);
// Bcrypt 72 bayttan sonrasını yok sayar; üst sınır bu yüzden 72.
export const passwordSchema = z.string().min(8).max(72);
export const otpSchema = z.string().regex(/^\d{6,8}$/);
/** Şifre sıfırlama e-postasındaki tek kullanımlık anahtar. */
export const tokenHashSchema = z.string().max(300).regex(/^[\w-]{10,}$/);
export const messageSchema = z.string().trim().min(1).max(2000);
export const subjectSchema = z.string().trim().min(2).max(120);

/** Tarayıcıların gerçek bildirim servisleri. Sunucu bu adrese istek attığı için başka hiçbir adres kabul edilmez (SSRF). */
export const PUSH_HOST =
  /^https:\/\/(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com|([a-z0-9-]+\.)*push\.apple\.com)\//;

/** Tarayıcının PushSubscription.toJSON() çıktısı. */
export const pushSubscriptionSchema = z.object({
  endpoint: z.string().max(1000).url().regex(PUSH_HOST),
  keys: z.object({
    p256dh: z.string().min(20).max(200),
    auth: z.string().min(8).max(100),
  }),
});

const timeSchema = z.string().regex(/^([01]\d|2[0-3]):00$/, "Saat tam saat olmalı");

export const settingsSchema = z
  .object({
    weekdayStart: timeSchema,
    weekdayEnd: timeSchema,
    weekendStart: timeSchema,
    weekendEnd: timeSchema,
    bookingWindowDays: z.number().int().min(1).max(28),
    minPlayers: z.number().int().min(1).max(30),
    maxPlayers: z.number().int().min(1).max(30),
    minCancelHours: z.number().int().min(0).max(72),
    maxActiveBookings: z.number().int().min(0).max(20),
    autoApprove: z.boolean(),
    requireReceipt: z.boolean(),
    payIban: z.string().max(50).transform(normalizeIban),
    payName: z.string().trim().max(100),
    payDescription: z.string().trim().max(200),
    payNote: z.string().trim().max(500),
    payHoldMinutes: z.number().int().min(5).max(60),
  })
  .refine((s) => s.weekdayStart < s.weekdayEnd && s.weekendStart < s.weekendEnd, {
    message: "invalid_hours",
  })
  .refine((s) => s.minPlayers <= s.maxPlayers, { message: "invalid_player_range" })
  .refine((s) => s.payIban === "" || isValidTrIban(s.payIban), { message: "invalid_iban" })
  .refine((s) => !s.requireReceipt || (s.payIban !== "" && s.payName.length >= 2), { message: "payment_info_required" });

export type SettingsInput = z.infer<typeof settingsSchema>;
