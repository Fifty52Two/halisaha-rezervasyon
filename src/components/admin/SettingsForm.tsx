"use client";

import { useState, type FormEvent } from "react";
import { saveSettings } from "@/lib/actions/admin";
import { Button, Field, Notice } from "@/components/ui";
import { useAdminAction } from "./useAdminAction";
import type { Settings } from "@/types";

type NumberKey = "minPlayers" | "maxPlayers" | "bookingWindowDays" | "minCancelHours" | "maxActiveBookings";
type TimeKey = "weekdayStart" | "weekdayEnd" | "weekendStart" | "weekendEnd";

const NUMBER_FIELDS: { key: NumberKey; label: string; min: number; max: number; hint?: string }[] = [
  { key: "minPlayers", label: "En az oyuncu (rezervasyonu yapan dahil)", min: 1, max: 30 },
  { key: "maxPlayers", label: "En çok oyuncu", min: 1, max: 30 },
  { key: "bookingWindowDays", label: "Rezervasyon kaç gün önceden açılır", min: 1, max: 28 },
  { key: "minCancelHours", label: "En geç iptal (seanstan kaç saat önce)", min: 0, max: 72 },
  {
    key: "maxActiveBookings",
    label: "Kişi başı en fazla aktif rezervasyon",
    min: 0,
    max: 20,
    hint: "0 = sınırsız. Biri çok fazla saat kapatırsa sınır koyabilirsin.",
  },
];

const TIME_FIELDS: { key: TimeKey; label: string }[] = [
  { key: "weekdayStart", label: "Hafta içi ilk seans" },
  { key: "weekdayEnd", label: "Hafta içi kapanış" },
  { key: "weekendStart", label: "Hafta sonu ilk seans" },
  { key: "weekendEnd", label: "Hafta sonu kapanış" },
];

export default function SettingsForm({ initial }: { initial: Settings }) {
  const [values, setValues] = useState<Settings>(initial);
  const { pending, result, run } = useAdminAction();

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (values.autoApprove && !initial.autoApprove) {
      const ok = window.confirm(
        "Otomatik onay açılınca yeni istekler beklemeden onaylanır ve şu an bekleyen istekler de onaylanır. Devam edilsin mi?"
      );
      if (!ok) return;
    }
    run(() => saveSettings(values));
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5 rounded-2xl bg-glass backdrop-blur-md p-5 ring-1 ring-line">
      <div className="rounded-xl bg-pitch-800 p-4 ring-1 ring-line">
        <label htmlFor="autoApprove" className="flex cursor-pointer items-start gap-3">
          <input
            id="autoApprove"
            type="checkbox"
            checked={values.autoApprove}
            onChange={(e) => setValues((v) => ({ ...v, autoApprove: e.target.checked }))}
            className="mt-1 h-5 w-5 shrink-0 accent-[#A9C964]"
          />
          <span>
            <span className="block font-bold">Otomatik onay</span>
            <span className="block text-sm text-chalk-2">
              Açıksa rezervasyon istekleri admin onayı beklemeden kesinleşir. Kapalıyken her istek “Onay bekliyor” olarak
              İstekler sekmesine düşer ve adminlere bildirim gider.
            </span>
          </span>
        </label>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {NUMBER_FIELDS.map((f) => (
          <Field
            key={f.key}
            id={f.key}
            label={f.label}
            type="number"
            min={f.min}
            max={f.max}
            hint={f.hint}
            value={values[f.key]}
            onChange={(e) => setValues((v) => ({ ...v, [f.key]: Number(e.target.value) }))}
            required
          />
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {TIME_FIELDS.map((f) => (
          <Field
            key={f.key}
            id={f.key}
            label={f.label}
            type="time"
            step={3600}
            value={values[f.key]}
            onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value.slice(0, 5) }))}
            required
          />
        ))}
      </div>
      <p className="text-sm text-chalk-2">
        Seanslar 1 saattir; kapanış saati son seansın bittiği saattir (17:00–23:00 → 17, 18, 19, 20, 21, 22 seansları).
        Saat değişikliği rezervasyonu olmayan gelecek seansları yeniden düzenler; rezervasyonlu seanslar korunur. Oyuncu
        sayısı değişikliği mevcut rezervasyonları bozmaz; yeni rezervasyonlara ve listesi güncellenenlere uygulanır.
      </p>
      {result && <Notice tone={result.ok ? "success" : "error"}>{result.text}</Notice>}
      <Button type="submit" disabled={pending}>
        {pending ? "Kaydediliyor…" : "Ayarları kaydet"}
      </Button>
    </form>
  );
}
