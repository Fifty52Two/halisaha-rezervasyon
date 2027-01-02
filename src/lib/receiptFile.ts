/** Tarayıcı tarafı dekont dosyası yardımcıları. Sunucu türü ve boyutu ayrıca kontrol eder (lib/receipts.ts). */
export const RECEIPT_ACCEPT = "image/jpeg,image/png,image/webp,application/pdf";
const MAX_BYTES = 4 * 1024 * 1024;

/**
 * Telefon fotoğraflarını yüklemeden önce küçültür (uzun kenar 1600 px, JPEG): dekont okunur kalır,
 * dosya ~200–400 KB olur ve Supabase depolama kotası yavaş dolar.
 * PDF'e ve zaten küçük dosyalara dokunulmaz. Küçültme başarısız olursa dosya olduğu gibi gönderilir.
 */
async function shrink(file: File): Promise<File> {
  if (!file.type.startsWith("image/") || file.size <= 600 * 1024) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.8));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    return file;
  }
}

/** Seçilen dosyayı yüklemeye hazırlar; hâlâ 4 MB'tan büyükse null. */
export async function prepareReceiptFile(picked: File): Promise<File | null> {
  const file = await shrink(picked);
  return file.size > MAX_BYTES ? null : file;
}

export const RECEIPT_TOO_BIG = "Dosya 4 MB'tan büyük. Daha küçük bir fotoğraf ya da PDF seç.";
