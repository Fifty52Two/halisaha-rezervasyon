"use client";

import { useRef, useState, useTransition, type ChangeEvent } from "react";
import { uploadReceipt } from "@/lib/actions/receipt";
import { Button } from "@/components/ui";
import { prepareReceiptFile, RECEIPT_ACCEPT, RECEIPT_TOO_BIG } from "@/lib/receiptFile";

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
    const file = await prepareReceiptFile(picked);
    if (!file) {
      setResult({ ok: false, text: RECEIPT_TOO_BIG });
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
      <input ref={input} type="file" accept={RECEIPT_ACCEPT} className="hidden" onChange={onChange} />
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
