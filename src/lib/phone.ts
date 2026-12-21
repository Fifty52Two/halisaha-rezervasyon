/**
 * Telefon numarası yardımcıları (sunucu ve tarayıcı). Saklanan biçim: "+905321234567".
 * Türkiye numaraları için yaygın yazımlar kabul edilir: 0532 123 45 67, 532 123 4567, +90 532 …, 0090 532 …
 */
export function normalizePhone(raw: string): string | null {
  let d = raw.replace(/[\s\-().]/g, "");
  if (d === "") return "";
  if (d.startsWith("00")) d = `+${d.slice(2)}`;
  if (/^0[1-9]\d{9}$/.test(d)) return `+90${d.slice(1)}`;
  if (/^5\d{9}$/.test(d)) return `+90${d}`;
  if (/^90[1-9]\d{9}$/.test(d)) return `+${d}`;
  if (/^\+[1-9]\d{9,14}$/.test(d)) return d;
  return null;
}

/** "+905321234567" → "0532 123 45 67"; yabancı numaralar olduğu gibi. */
export function formatPhone(phone: string): string {
  const m = /^\+90(\d{3})(\d{3})(\d{2})(\d{2})$/.exec(phone);
  return m ? `0${m[1]} ${m[2]} ${m[3]} ${m[4]}` : phone;
}

/** WhatsApp sohbet bağlantısı (wa.me yalnızca rakam ister). */
export function whatsappLink(phone: string, text?: string): string {
  const base = `https://wa.me/${phone.replace(/\D/g, "")}`;
  return text ? `${base}?text=${encodeURIComponent(text)}` : base;
}
