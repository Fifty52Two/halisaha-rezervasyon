/**
 * Veritabanı fonksiyonlarının fırlattığı hata kodlarının Türkçe karşılıkları.
 * Bilinmeyen hatalar kullanıcıya genel bir mesajla gösterilir; ayrıntı sızdırılmaz (OWASP A05).
 */
const MESSAGES: Record<string, string> = {
  not_authenticated: "Oturumun sona ermiş, tekrar giriş yap.",
  forbidden: "Bu işlem için yetkin yok.",
  profile_not_found: "Profil bulunamadı.",
  session_not_found: "Bu seans artık mevcut değil, sayfayı yenile.",
  session_started: "Bu seans başladı ya da geçti.",
  not_open_yet: "Bu seans için rezervasyon henüz açılmadı.",
  session_closed: "Bu seans kapatılmış.",
  pitch_taken: "Bu saat az önce başkası tarafından alındı. Başka bir saat seç.",
  pitch_held: "Şu an başka biri bu saat için ödeme yapıyor. Biraz sonra tekrar bak ya da başka bir saat seç.",
  receipt_required: "İstek göndermek için dekont gerekiyor. Sayfayı yenileyip tekrar dene.",
  slot_lost_after_payment:
    "Bu saat az önce başkasına geçti. Ödemeyi yaptıysan aynı dekontla başka bir saat için istek gönderebilirsin.",
  active_limit_reached: "Aynı anda alabileceğin en fazla rezervasyon sayısına ulaştın.",
  too_many_requests: "Bugün çok fazla istek gönderdin. Yarın tekrar dene.",
  too_many_pending: "En fazla 3 isteğin onay bekleyebilir. Yenisi için birinin sonuçlanmasını bekle ya da geri çek.",
  invalid_player_name: "Her oyuncu için ad ve soyad gir (2–80 karakter).",
  too_few_players: "Oyuncu sayısı alt sınırın altında.",
  too_many_players: "Oyuncu sayısı üst sınırı aşıyor.",
  booking_not_found: "Rezervasyon bulunamadı ya da zaten iptal edilmiş.",
  booking_not_approved: "Rezervasyon henüz onaylanmadı; dekont onaydan sonra yüklenir.",
  request_not_found: "İstek bulunamadı; başka bir admin işlem yapmış olabilir. Sayfayı yenile.",
  cancel_too_late: "İptal süresi geçti.",
  invalid_name: "Ad ve soyadını gir (3–60 karakter).",
  phone_required: "Rezervasyon için önce Profil sayfasından telefon numaranı ekle.",
  invalid_phone: "Telefon numarası geçersiz. Örnek: 0532 123 45 67",
  name_change_too_soon: "İsmini 30 günde bir değiştirebilirsin.",
  invalid_message: "Mesaj 1–2000 karakter olmalı.",
  rate_limited: "Çok sık mesaj gönderdin, biraz sonra tekrar dene.",
  member_not_found: "Üye bulunamadı.",
  cannot_demote_self: "Kendi admin yetkini kaldıramazsın.",
  cannot_delete_self: "Kendi hesabını buradan silemezsin.",
  reauth_required: "Güvenlik için çıkış yapıp tekrar giriş yap, sonra yeniden dene.",
  demote_first: "Önce admin yetkisini kaldır.",
  invalid_reason: "Sebep 2–200 karakter olmalı.",
  times_must_be_on_the_hour: "Saatler tam saat olmalı (ör. 17:00).",
  invalid_hours: "Başlangıç saati bitişten önce olmalı.",
  invalid_player_range: "En az oyuncu sayısı, en çok oyuncu sayısından büyük olamaz.",
  invalid_iban: "IBAN geçersiz. TR ile başlayan 26 karakteri kontrol et.",
  payment_info_required: "Önce dekont istemek için IBAN ve alıcı adını gir.",
  invalid_lineup: "Diziliş kaydedilemedi; sayfayı yenileyip tekrar dene.",
  invalid_receipt: "Dekont JPG, PNG, WEBP ya da PDF olmalı ve 4 MB'ı geçmemeli.",
  receipt_not_found: "Bu rezervasyon için dekont yok.",
  upload_failed: "Dosya yüklenemedi. Lütfen tekrar dene.",
  invalid_subscription: "Bildirim aboneliği kaydedilemedi.",
  too_many_devices: "En fazla 10 cihazda bildirim açabilirsin.",
  invalid_input: "Girilen bilgiler geçersiz.",
};

const GENERIC = "İşlem tamamlanamadı. Lütfen tekrar dene.";

export function messageFor(code: string | null | undefined): string {
  if (!code) return GENERIC;
  return MESSAGES[code] ?? GENERIC;
}
