"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { attachReceipt, fetchReceipt, prepareReceiptUpload } from "@/lib/data/member";
import { errorCode } from "@/lib/data/rpc";
import { messageFor } from "@/lib/errors";
import { MAX_RECEIPT_BYTES, receiptFileName, receiptLinks, removeReceipt, sniffReceipt, storeReceipt } from "@/lib/receipts";
import { uuidSchema } from "@/lib/validation";
import type { ActionResult, ReceiptMime } from "@/types";

/**
 * Dekont yükler (rezervasyonun sahibi ya da admin). Sıra:
 * 1) girdi ve dosya içeriği doğrulanır, 2) veritabanı yetkiyi onaylar, 3) dosya özel kovaya yazılır,
 * 4) veritabanına bağlanır (eski dosya varsa silinir). 4. adım başarısızsa yeni dosya geri silinir.
 */
export async function uploadReceipt(form: FormData): Promise<ActionResult> {
  const bookingId = uuidSchema.safeParse(form.get("bookingId"));
  const file = form.get("file");
  if (!bookingId.success || !(file instanceof File)) return { ok: false, error: messageFor("invalid_input") };
  if (file.size === 0 || file.size > MAX_RECEIPT_BYTES) return { ok: false, error: messageFor("invalid_receipt") };

  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniffReceipt(bytes);
  if (!kind) return { ok: false, error: messageFor("invalid_receipt") };

  const client = await createClient();
  try {
    await prepareReceiptUpload(client, bookingId.data);
  } catch (err) {
    return { ok: false, error: messageFor(errorCode(err)) };
  }

  const path = `${bookingId.data}/${randomUUID()}.${kind.ext}`;
  try {
    await storeReceipt(path, bytes, kind.mime);
  } catch (err) {
    console.error("Dekont yüklenemedi:", err instanceof Error ? err.message : err);
    return { ok: false, error: messageFor("upload_failed") };
  }

  try {
    const old = await attachReceipt(client, { bookingId: bookingId.data, path, mime: kind.mime, size: bytes.length });
    if (old && old !== path) await removeReceipt(old);
  } catch (err) {
    await removeReceipt(path);
    return { ok: false, error: messageFor(errorCode(err)) };
  }

  revalidatePath("/reservations");
  revalidatePath("/admin");
  return { ok: true, message: "Dekont yüklendi. Teşekkürler!" };
}

/** Dekontu görüntülemek ve indirmek için 5 dakikalık imzalı bağlantı (sahibi ya da admin). */
export async function getReceiptLink(input: {
  bookingId: string;
}): Promise<{ ok: true; url: string; downloadUrl: string; mime: ReceiptMime } | { ok: false; error: string }> {
  const bookingId = uuidSchema.safeParse(input.bookingId);
  if (!bookingId.success) return { ok: false, error: messageFor("invalid_input") };
  try {
    const receipt = await fetchReceipt(await createClient(), bookingId.data);
    if (!receipt) return { ok: false, error: messageFor("receipt_not_found") };
    return { ok: true, ...(await receiptLinks(receipt.path, receiptFileName(receipt))), mime: receipt.mime };
  } catch (err) {
    console.error("Dekont bağlantısı oluşturulamadı:", err instanceof Error ? err.message : err);
    return { ok: false, error: messageFor(errorCode(err)) };
  }
}
