"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Button, Notice } from "@/components/ui";
import Portal from "@/components/Portal";
import type { ActionResult } from "@/types";

const squash = (s: string) => s.trim().replace(/\s+/g, " ");
/** Sunucudaki kuralın aynısı: 2–80 karakter, en az iki kelime (ad + soyad). */
const isValidName = (s: string) => {
  const v = squash(s);
  return v.length >= 3 && v.length <= 80 && v.includes(" ");
};

/**
 * Oyuncu listesi penceresi: rezervasyon yaparken ve listeyi düzenlerken kullanılır.
 * 1. satır rezervasyonu yapan kişidir; adı profilden gelir ve değiştirilemez.
 * Kurallar sunucuda (veritabanında) ayrıca kontrol edilir; buradaki kontrol sadece kolaylık içindir.
 */
export default function PlayersDialog({
  title,
  subtitle,
  bookerName,
  minPlayers,
  maxPlayers,
  initialOthers = [],
  submitLabel,
  onSubmit,
  onClose,
}: {
  title: string;
  subtitle: string;
  bookerName: string;
  minPlayers: number;
  maxPlayers: number;
  initialOthers?: string[];
  submitLabel: string;
  onSubmit: (others: string[]) => Promise<ActionResult>;
  onClose: () => void;
}) {
  const startCount = Math.min(maxPlayers, Math.max(minPlayers, initialOthers.length + 1));
  const [count, setCount] = useState(startCount);
  const [names, setNames] = useState<string[]>(() => {
    const base = [...initialOthers];
    while (base.length < startCount - 1) base.push("");
    return base;
  });
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [showErrors, setShowErrors] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const firstInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    firstInput.current?.focus();
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const others = names.slice(0, count - 1);
  const invalid = others.filter((n) => !isValidName(n)).length;

  function changeCount(next: number) {
    const c = Math.min(maxPlayers, Math.max(minPlayers, next));
    setCount(c);
    setNames((prev) => {
      const copy = [...prev];
      while (copy.length < c - 1) copy.push("");
      return copy;
    });
  }

  function applyPaste() {
    // WhatsApp listelerindeki "1-", "2." gibi numaraları ve boş satırları temizle.
    const lines = pasteText
      .split(/\r?\n/)
      .map((l) => squash(l.replace(/^\s*\d+\s*[-.)]\s*/, "")))
      .filter(Boolean)
      .slice(0, maxPlayers - 1);
    if (lines.length === 0) return;
    setNames(lines);
    setCount(Math.min(maxPlayers, Math.max(minPlayers, lines.length + 1)));
    setPasteOpen(false);
    setPasteText("");
  }

  function submit() {
    setShowErrors(true);
    setError(null);
    if (invalid > 0) return;
    startTransition(async () => {
      const r = await onSubmit(others.map(squash));
      if (r.ok) onClose();
      else setError(r.error);
    });
  }

  return (
    <Portal>
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="players-title"
      className="fixed inset-0 z-50 grid place-items-end bg-overlay backdrop-blur-[6px] sm:place-items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-md flex-col rounded-t-2xl bg-pitch-900 text-chalk ring-1 ring-line sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="border-b border-line p-5 pb-4">
          <h2 id="players-title" className="font-display text-2xl font-semibold leading-tight">
            {title}
          </h2>
          <p className="text-sm text-chalk-2">{subtitle}</p>

          <div className="mt-4 flex items-center justify-between gap-3">
            <span className="text-sm font-bold" id="count-label">
              Kaç kişi oynayacak?
            </span>
            <div className="flex items-center gap-2" role="group" aria-labelledby="count-label">
              <button
                type="button"
                onClick={() => changeCount(count - 1)}
                disabled={count <= minPlayers}
                aria-label="Bir kişi azalt"
                className="grid h-9 w-9 place-items-center rounded-full ring-1 ring-line hover:ring-turf disabled:opacity-40"
              >
                −
              </button>
              <span className="w-10 text-center font-display text-3xl font-semibold" aria-live="polite">
                {count}
              </span>
              <button
                type="button"
                onClick={() => changeCount(count + 1)}
                disabled={count >= maxPlayers}
                aria-label="Bir kişi ekle"
                className="grid h-9 w-9 place-items-center rounded-full ring-1 ring-line hover:ring-turf disabled:opacity-40"
              >
                +
              </button>
            </div>
          </div>
          <p className="mt-1 text-xs text-chalk-2">
            Sen dahil, {minPlayers}–{maxPlayers} kişi.
          </p>
        </header>

        <div className="flex-1 space-y-2 overflow-y-auto p-5">
          <div className="flex items-center gap-3 rounded-xl bg-pitch-800 px-3 py-2.5">
            <span className="w-6 text-right font-display text-lg font-semibold text-chalk-2">1</span>
            <span className="flex-1 font-bold">{bookerName}</span>
            <span className="rounded-full bg-armband/10 px-2 py-0.5 text-xs font-bold text-armband">Kaptan</span>
          </div>

          {others.map((name, i) => {
            const seat = i + 2;
            const bad = showErrors && !isValidName(name);
            return (
              <div key={seat} className="flex items-center gap-3">
                <label htmlFor={`player-${seat}`} className="w-6 text-right font-display text-lg font-semibold text-chalk-2">
                  <span className="sr-only">Oyuncu </span>
                  {seat}
                </label>
                <input
                  ref={i === 0 ? firstInput : undefined}
                  id={`player-${seat}`}
                  value={name}
                  maxLength={80}
                  autoComplete="off"
                  placeholder="Ad Soyad"
                  aria-invalid={bad}
                  onChange={(e) => setNames((prev) => prev.map((n, j) => (j === i ? e.target.value : n)))}
                  className={`flex-1 rounded-xl border bg-pitch-800 px-3 py-2 text-chalk placeholder:text-chalk/40 focus:outline-none ${
                    bad ? "border-card focus:border-card" : "border-line focus:border-turf"
                  }`}
                />
              </div>
            );
          })}

          {pasteOpen ? (
            <div className="space-y-2 pt-2">
              <label htmlFor="paste" className="block text-sm font-bold">
                Listeyi yapıştır (her satıra bir kişi, sen hariç)
              </label>
              <textarea
                id="paste"
                rows={6}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder={"Veli Demir\nCan Ak\n…"}
                className="w-full rounded-xl border border-line-strong bg-pitch-800 p-3 text-chalk focus:border-turf focus:outline-none"
              />
              <div className="flex gap-2">
                <Button small variant="secondary" onClick={applyPaste}>
                  Listeye aktar
                </Button>
                <Button small variant="quiet" onClick={() => setPasteOpen(false)}>
                  Vazgeç
                </Button>
              </div>
            </div>
          ) : (
            <Button small variant="quiet" className="pt-2" onClick={() => setPasteOpen(true)}>
              WhatsApp listesinden yapıştır
            </Button>
          )}
        </div>

        <footer className="space-y-3 border-t border-line p-5 pt-4">
          {showErrors && invalid > 0 && (
            <Notice tone="error">
              {invalid} oyuncunun ad ve soyadı eksik. Her satıra ad ve soyad yaz.
            </Notice>
          )}
          {error && <Notice tone="error">{error}</Notice>}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onClose}>
              Vazgeç
            </Button>
            <Button onClick={submit} disabled={pending}>
              {pending ? "Kaydediliyor…" : submitLabel}
            </Button>
          </div>
        </footer>
      </div>
    </div>
    </Portal>
  );
}
