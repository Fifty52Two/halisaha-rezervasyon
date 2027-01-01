/** IBAN yardımcıları (TR: "TR" + 24 rakam). Hem ayar formu hem sunucu doğrulaması kullanır. */

/** Boşlukları siler, büyük harfe çevirir: "tr33 0006…" → "TR330006…". */
export function normalizeIban(value: string): string {
  return value.replace(/\s+/g, "").toUpperCase();
}

/** Uzunluk ve sağlama (mod 97) kontrolü: tek hanesi yanlış yazılan IBAN kaydedilmez. */
export function isValidTrIban(value: string): boolean {
  const iban = normalizeIban(value);
  if (!/^TR\d{24}$/.test(iban)) return false;
  // İlk 4 karakter sona alınır, harfler sayıya çevrilir (T=29, R=27), kalan 1 olmalı.
  const digits = `${iban.slice(4)}2927${iban.slice(2, 4)}`;
  let rest = 0;
  for (const d of digits) rest = (rest * 10 + Number(d)) % 97;
  return rest === 1;
}

/** Okunur biçim: "TR33 0006 1005 …". */
export function formatIban(value: string): string {
  return normalizeIban(value).replace(/(.{4})(?=.)/g, "$1 ");
}
