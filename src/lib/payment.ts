import { dateWithYear, sessionRange } from "@/lib/time";

/** Ayarlarda açıklama boş bırakılırsa kullanılan havale açıklaması. */
export const DEFAULT_PAY_DESCRIPTION = "{ad} adına {tarih} {saat} Gebze Teknik Üniversitesi halı saha ücreti";

/** Ödeme penceresinde gösterilen bilgiler (Yönetim → Ayarlar'dan gelir). */
export interface PaymentInfo {
  iban: string;
  name: string;
  description: string; // şablon; boşsa varsayılan
  note: string;
}

/** Şablondaki {ad}, {tarih}, {saat} alanlarını doldurur. Saat aralığı düz tireyle yazılır: bankalar "–" kabul etmeyebilir. */
export function payDescription(template: string, v: { name: string; date: string; time: string }): string {
  const values: Record<string, string> = {
    ad: v.name,
    tarih: dateWithYear(v.date),
    saat: sessionRange(v.time).replace(/\s*–\s*/, "-"),
  };
  return (template.trim() || DEFAULT_PAY_DESCRIPTION).replace(/\{(ad|tarih|saat)\}/g, (_, key: string) => values[key]);
}
