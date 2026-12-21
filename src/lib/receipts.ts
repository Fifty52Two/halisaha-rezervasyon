import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ReceiptMime } from "@/types";

/**
 * Dekont dosyaları özel "receipts" kovasında durur (Storage politikası yok; sadece secret key erişir).
 * Yetki her zaman önce veritabanı fonksiyonuyla (prepare_receipt_upload / get_receipt) kontrol edilir,
 * dosya işlemi ondan sonra yapılır. Tarayıcıya yalnızca kısa ömürlü imzalı bağlantı verilir.
 */
const BUCKET = "receipts";
export const MAX_RECEIPT_BYTES = 4 * 1024 * 1024;
const LINK_SECONDS = 5 * 60;

const EXT: Record<ReceiptMime, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

/**
 * Dosya türünü tarayıcının söylediğine değil, içeriğin ilk baytlarına bakarak belirler.
 * Desteklenmeyen içerik (ör. uzantısı .jpg yapılmış bir HTML) reddedilir.
 */
export function sniffReceipt(bytes: Uint8Array): { mime: ReceiptMime; ext: string } | null {
  const at = (i: number) => bytes[i];
  const ascii = (from: number, text: string) => [...text].every((c, i) => at(from + i) === c.charCodeAt(0));
  let mime: ReceiptMime | null = null;
  if (at(0) === 0xff && at(1) === 0xd8 && at(2) === 0xff) mime = "image/jpeg";
  else if (at(0) === 0x89 && ascii(1, "PNG\r\n")) mime = "image/png";
  else if (ascii(0, "RIFF") && ascii(8, "WEBP")) mime = "image/webp";
  else if (ascii(0, "%PDF-")) mime = "application/pdf";
  return mime ? { mime, ext: EXT[mime] } : null;
}

export async function storeReceipt(path: string, bytes: Uint8Array, mime: ReceiptMime): Promise<void> {
  const { error } = await createAdminClient()
    .storage.from(BUCKET)
    .upload(path, bytes, { contentType: mime, upsert: false, cacheControl: "private, max-age=0" });
  if (error) throw new Error(error.message);
}

export async function removeReceipt(path: string): Promise<void> {
  const { error } = await createAdminClient().storage.from(BUCKET).remove([path]);
  if (error) console.error("Eski dekont silinemedi:", error.message);
}

export async function receiptLink(path: string): Promise<string> {
  const { data, error } = await createAdminClient().storage.from(BUCKET).createSignedUrl(path, LINK_SECONDS);
  if (error || !data) throw new Error(error?.message ?? "signed_url");
  return data.signedUrl;
}
