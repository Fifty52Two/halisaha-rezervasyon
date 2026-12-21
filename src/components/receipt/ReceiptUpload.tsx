"use client";

import { useRef, useState, useTransition, type ChangeEvent } from "react";
import { uploadReceipt } from "@/lib/actions/receipt";
import { Button } from "@/components/ui";

const ACCEPT = "image/jpeg,image/png,image/webp,application/pdf";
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

/** Dekont yükleme düğmesi: fotoğraf (JPG/PNG/WEBP) ya da PDF, en çok 4 MB. */
export default function ReceiptUpload({
  bookingId,
  replace = false,
  small = true,
}: {
  bookingId: string;
  replace?: boolean;
  small?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  async function onChange(e: ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files?.[0];
    e.target.value = ""; // aynı dosya tekrar seçilebilsin
    if (!picked) return;
    setResult(null);
    const file = await shrink(picked);
    if (file.size > MAX_BYTES) {
      setResult({ ok: false, text: "Dosya 4 MB'tan büyük. Daha küçük bir fotoğraf ya da PDF seç." });
      return;
    }
    const form = new FormData();
    form.set("bookingId", bookingId);
    form.set("file", file);
    startTransition(async () => {
      const r = await uploadReceipt(form);
      setResult(r.ok ? { ok: true, text: r.message ?? "Yüklendi." } : { ok: false, text: r.error });
    });
  }

  return (
    <span className="inline-flex flex-col items-end gap-1">
      <input ref={input} type="file" accept={ACCEPT} className="hidden" onChange={onChange} />
      <Button
        small={small}
        variant={replace ? "quiet" : "primary"}
        disabled={pending}
        onClick={() => input.current?.click()}
      >
        {pending ? "Yükleniyor…" : replace ? "Değiştir" : "Dekont yükle"}
      </Button>
      {result && (
        <span role={result.ok ? "status" : "alert"} className={`text-xs ${result.ok ? "text-turf" : "text-card"}`}>
          {result.text}
        </span>
      )}
    </span>
  );
}
