"use client";

import { useEffect, useRef, useState, useTransition, type ChangeEvent } from "react";
import { requestWithReceipt } from "@/lib/actions/booking";
import { Button, Notice } from "@/components/ui";
import Portal from "@/components/Portal";
import { formatIban } from "@/lib/iban";
import { payDescription, type PaymentInfo } from "@/lib/payment";
import { prepareReceiptFile, RECEIPT_ACCEPT, RECEIPT_TOO_BIG } from "@/lib/receiptFile";

const clock = (iso: string) =>
  new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

/** Kopyalanabilir ödeme bilgisi satırı. */
function CopyRow({ label, value, copy }: { label: string; value: string; copy?: string }) {
  const [state, setState] = useState<"idle" | "done" | "failed">("idle");

  async function onCopy() {
    try {
      await navigator.clipboard.writeText(copy ?? value);
      setState("done");
    } catch {
      setState("failed"); // bazı uygulama içi tarayıcılar izin vermez; metin elle seçilebilir
    }
    setTimeout(() => setState("idle"), 2000);
  }

  return (
    <div className="flex items-start justify-between gap-3 px-4 py-3">
      <div className="min-w-0">
        <dt className="text-xs text-chalk-2">{label}</dt>
        <dd className="select-text break-words font-semibold">{value}</dd>
      </div>
      <Button small variant="secondary" className="shrink-0" onClick={onCopy} aria-label={`${label}: kopyala`}>
        <span aria-live="polite">{state === "done" ? "Kopyalandı" : state === "failed" ? "Elle seç" : "Kopyala"}</span>
      </Button>
    </div>
  );
}

/**
 * Rezervasyonun ikinci adımı: IBAN bilgisi ve dekont. İstek, dekont seçilmeden gönderilemez.
 * Arka plana dokununca kapanmaz; bankaya geçip dönen kullanıcı yanlışlıkla kapatmasın.
 */
export default function PaymentDialog({
  sessionId,
  others,
  when,
  date,
  time,
  bookerName,
  payment,
  holdUntil,
  needsApproval,
  onBack,
  onClose,
  onDone,
}: {
  sessionId: string;
  others: string[];
  when: string;
  date: string;
  time: string;
  bookerName: string;
  payment: PaymentInfo;
  holdUntil: string | null; // saatin bu kullanıcı için tutulduğu son an
  needsApproval: boolean;
  onBack: () => void;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const title = useRef<HTMLHeadingElement>(null);

  useEffect(() => title.current?.focus(), []);

  useEffect(() => {
    if (!file?.type.startsWith("image/")) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  async function onPick(e: ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files?.[0];
    e.target.value = ""; // aynı dosya tekrar seçilebilsin
    if (!picked) return;
    setError(null);
    const ready = await prepareReceiptFile(picked);
    if (!ready) setError(RECEIPT_TOO_BIG);
    else setFile(ready);
  }

  function submit() {
    if (!file) return;
    setError(null);
    const form = new FormData();
    form.set("sessionId", sessionId);
    form.set("others", JSON.stringify(others));
    form.set("file", file);
    startTransition(async () => {
      const r = await requestWithReceipt(form);
      if (r.ok) onDone(r.message ?? "İsteğin gönderildi.");
      else setError(r.error);
    });
  }

  return (
    <Portal>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="payment-title"
        className="fixed inset-0 z-50 grid place-items-end bg-overlay backdrop-blur-[6px] sm:place-items-center sm:p-4"
      >
        <div className="flex max-h-[92vh] w-full max-w-md flex-col rounded-t-2xl bg-pitch-900 text-chalk ring-1 ring-line sm:rounded-2xl">
          <header className="border-b border-line p-5 pb-4">
            <h2 id="payment-title" ref={title} tabIndex={-1} className="font-display text-2xl font-semibold leading-tight focus:outline-none">
              Ödeme ve dekont
            </h2>
            <p className="text-sm text-chalk-2">{when}</p>
            <p className="mt-2 text-sm">
              {holdUntil ? (
                <>
                  Saat <strong className="text-armband">{clock(holdUntil)}</strong> olana kadar bu seans senin için ayrıldı.
                </>
              ) : (
                "Ayrılan süren doldu. Saat hâlâ boşsa isteğini gönderebilirsin."
              )}
            </p>
          </header>

          <div className="flex-1 space-y-4 overflow-y-auto p-5">
            <dl className="divide-y divide-line rounded-xl bg-pitch-800 ring-1 ring-line">
              <CopyRow label="IBAN" value={formatIban(payment.iban)} copy={payment.iban} />
              <CopyRow label="Alıcı" value={payment.name} />
              <CopyRow label="Açıklama" value={payDescription(payment.description, { name: bookerName, date, time })} />
            </dl>
            {payment.note && <p className="whitespace-pre-wrap text-sm text-chalk-2">{payment.note}</p>}

            <div>
              <h3 className="mb-2 font-bold">Dekont</h3>
              <input ref={input} id="receipt-file" type="file" accept={RECEIPT_ACCEPT} className="hidden" onChange={onPick} />
              {file ? (
                <div className="flex items-center gap-3 rounded-xl bg-pitch-800 p-3 ring-1 ring-line">
                  {preview && (
                    // Seçilen dosyanın tarayıcıdaki önizlemesi; next/image kullanılamaz.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={preview} alt="Seçilen dekont" className="h-16 w-12 shrink-0 rounded object-cover" />
                  )}
                  <p className="min-w-0 flex-1 truncate text-sm font-semibold">{file.name}</p>
                  <Button small variant="quiet" disabled={pending} onClick={() => input.current?.click()}>
                    Değiştir
                  </Button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => input.current?.click()}
                  className="w-full rounded-xl border border-dashed border-line-strong px-4 py-5 text-center hover:border-turf"
                >
                  <span className="block font-bold text-turf">Dekont seç</span>
                  <span className="text-xs text-chalk-2">Fotoğraf, ekran görüntüsü ya da PDF</span>
                </button>
              )}
            </div>
          </div>

          <footer className="space-y-3 border-t border-line p-5 pt-4">
            {error && <Notice tone="error">{error}</Notice>}
            <div className="flex items-center justify-between gap-2">
              <Button variant="quiet" disabled={pending} onClick={onBack}>
                Geri
              </Button>
              <div className="flex gap-2">
                <Button variant="secondary" disabled={pending} onClick={onClose}>
                  Vazgeç
                </Button>
                <Button onClick={submit} disabled={!file || pending}>
                  {pending ? "Gönderiliyor…" : needsApproval ? "İsteği gönder" : "Rezervasyonu tamamla"}
                </Button>
              </div>
            </div>
          </footer>
        </div>
      </div>
    </Portal>
  );
}
