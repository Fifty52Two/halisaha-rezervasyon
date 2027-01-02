import "server-only";
import { callRpc } from "@/lib/data/rpc";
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
/** Dosyanın saklandığı gün sayısı. Asıl kural veritabanında: receipt_keep() (09_dekont_saklama.sql). */
export const RECEIPT_KEEP_DAYS = 30;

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

/** İndirilen dosyanın adı: "dekont-2027-01-03-17.00-Ayse-Yilmaz.pdf". */
export function receiptFileName(r: { path: string; date: string; time: string; name: string }): string {
  const name = r.name
    .replace(/ı/g, "i")
    .normalize("NFD")
    .replace(/[^A-Za-z0-9 ]/g, "")
    .trim()
    .replace(/ +/g, "-");
  return `dekont-${r.date}-${r.time.replace(":", ".")}-${name}.${r.path.split(".").pop()}`;
}

/** Görüntüleme ve indirme bağlantısı (ikisi de 5 dakika geçerli). */
export async function receiptLinks(path: string, fileName: string): Promise<{ url: string; downloadUrl: string }> {
  const { data, error } = await createAdminClient().storage.from(BUCKET).createSignedUrl(path, LINK_SECONDS);
  if (error || !data) throw new Error(error?.message ?? "signed_url");
  const download = new URL(data.signedUrl);
  download.searchParams.set("download", fileName);
  return { url: data.signedUrl, downloadUrl: download.toString() };
}

/**
 * Saklama süresi dolan dekontları ve sahipsiz dosyaları siler. Hangi dosyaların silineceğine veritabanı karar verir.
 * Önce dosya silinir, sonra kayıt işaretlenir: yarıda kalırsa ertesi gece kaldığı yerden devam eder.
 */
export async function purgeOldReceipts(): Promise<number> {
  const client = createAdminClient();
  const paths = (await callRpc<string[] | null>(client, "receipts_to_purge", { p_limit: 500 })) ?? [];
  if (paths.length === 0) return 0;
  const { error } = await client.storage.from(BUCKET).remove(paths);
  if (error) throw new Error(error.message);
  await callRpc<number>(client, "mark_receipts_purged", { p_paths: paths });
  return paths.length;
}
