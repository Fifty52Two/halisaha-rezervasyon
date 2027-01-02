"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { getReceiptLink } from "@/lib/actions/receipt";
import { Button } from "@/components/ui";
import Portal from "@/components/Portal";
import type { ReceiptMime } from "@/types";

/**
 * "Dekontu gör" düğmesi ve penceresi. Bağlantı sunucudan istenir (5 dakika geçerli, sadece sahibi ve admin).
 * Resim doğrudan, PDF tarayıcının PDF görüntüleyicisiyle gösterilir; her ikisi yeni sekmede de açılabilir.
 */
export default function ReceiptViewer({ bookingId, title, small = true }: { bookingId: string; title: string; small?: boolean }) {
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState<{ url: string; downloadUrl: string; mime: ReceiptMime } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(null);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  function show() {
    setError(null);
    startTransition(async () => {
      const r = await getReceiptLink({ bookingId });
      if (r.ok) setOpen(r);
      else setError(r.error);
    });
  }

  return (
    <>
      <span className="inline-flex flex-col items-end gap-1">
        <Button small={small} variant="secondary" disabled={pending} onClick={show}>
          {pending ? "Açılıyor…" : "Dekontu gör"}
        </Button>
        {error && (
          <span role="alert" className="text-xs text-card">
            {error}
          </span>
        )}
      </span>

      {open && (
        <Portal>
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-overlay p-3 backdrop-blur-[6px]"
          onClick={() => setOpen(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Dekont: ${title}`}
            className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-pitch-900 ring-1 ring-line-strong"
            onClick={(e) => e.stopPropagation()}
          >
            <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
              <div className="min-w-0">
                <h2 className="font-bold">Dekont</h2>
                <p className="truncate text-sm text-chalk-2">{title}</p>
              </div>
              <div className="flex shrink-0 items-center gap-3">
                <a href={open.downloadUrl} className="text-sm font-bold text-turf hover:underline">
                  İndir
                </a>
                <a
                  href={open.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm font-bold text-turf hover:underline"
                >
                  Yeni sekmede aç
                </a>
                <button
                  ref={closeRef}
                  type="button"
                  onClick={() => setOpen(null)}
                  aria-label="Kapat"
                  className="grid h-9 w-9 place-items-center rounded-lg text-chalk-2 hover:bg-pitch-800 hover:text-chalk"
                >
                  ✕
                </button>
              </div>
            </header>
            <div className="min-h-0 flex-1 overflow-auto bg-pitch-950">
              {open.mime === "application/pdf" ? (
                <iframe src={open.url} title={`Dekont PDF: ${title}`} className="h-[78vh] w-full border-0 bg-chalk" />
              ) : (
                // Kısa ömürlü imzalı bağlantı; next/image optimizasyonu gereksiz ve önbelleğe almamalı.
                // eslint-disable-next-line @next/next/no-img-element
                <img src={open.url} alt={`Dekont: ${title}`} className="mx-auto max-h-[78vh] w-auto object-contain" />
              )}
            </div>
            {open.mime === "application/pdf" && (
              <p className="border-t border-line px-4 py-2 text-xs text-chalk-2">
                PDF görünmüyorsa (bazı telefonlarda) “Yeni sekmede aç”ı kullan.
              </p>
            )}
          </div>
        </div>
        </Portal>
      )}
    </>
  );
}
