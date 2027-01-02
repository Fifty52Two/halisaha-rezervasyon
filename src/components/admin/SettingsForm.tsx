"use client";

import { useState, type FormEvent } from "react";
import { saveSettings } from "@/lib/actions/admin";
import { Button, Field, Notice } from "@/components/ui";
import { useAdminAction } from "./useAdminAction";
import { DEFAULT_PAY_DESCRIPTION, payDescription } from "@/lib/payment";
import { formatIban, isValidTrIban } from "@/lib/iban";
import { addDays, todayTR } from "@/lib/time";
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
  const [values, setValues] = useState<Settings>({ ...initial, payIban: formatIban(initial.payIban) });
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
      <PaymentSettings values={values} set={(patch) => setValues((v) => ({ ...v, ...patch }))} />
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

/** Ödeme bilgileri: kullanıcıya dekont adımında gösterilir. */
function PaymentSettings({ values, set }: { values: Settings; set: (patch: Partial<Settings>) => void }) {
  const ibanBad = values.payIban.trim() !== "" && !isValidTrIban(values.payIban);
  const example = payDescription(values.payDescription, { name: "Ali Yılmaz", date: addDays(todayTR(), 1), time: "19:00" });
  return (
    <div role="group" aria-label="Ödeme ve dekont" className="space-y-4 rounded-xl bg-pitch-800 p-4 ring-1 ring-line">
      <label htmlFor="requireReceipt" className="flex cursor-pointer items-start gap-3">
        <input
          id="requireReceipt"
          type="checkbox"
          checked={values.requireReceipt}
          onChange={(e) => set({ requireReceipt: e.target.checked })}
          className="mt-1 h-5 w-5 shrink-0 accent-[#A9C964]"
        />
        <span>
          <span className="block font-bold">Önce dekont iste</span>
          <span className="block text-sm text-chalk-2">
            Açıksa saha isteği ancak ödeme dekontuyla gönderilir; dekontu İstekler sekmesinde görürsün.
          </span>
        </span>
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          id="payIban"
          label="IBAN"
          value={values.payIban}
          onChange={(e) => set({ payIban: e.target.value })}
          onBlur={() => set({ payIban: formatIban(values.payIban) })}
          placeholder="TR.. .... .... .... .... .... .."
          autoComplete="off"
          maxLength={40}
          required={values.requireReceipt}
          aria-invalid={ibanBad}
          hint={ibanBad ? "IBAN hatalı görünüyor, kontrol et." : undefined}
        />
        <Field
          id="payName"
          label="Alıcı adı soyadı"
          value={values.payName}
          onChange={(e) => set({ payName: e.target.value })}
          autoComplete="off"
          maxLength={100}
          required={values.requireReceipt}
        />
        <Field
          id="payDescription"
          className="sm:col-span-2"
          label="Havale açıklaması"
          value={values.payDescription}
          onChange={(e) => set({ payDescription: e.target.value })}
          placeholder={DEFAULT_PAY_DESCRIPTION}
          maxLength={200}
          hint={`{ad}, {tarih} ve {saat} otomatik dolar. Örnek: ${example}`}
        />
        <div className="sm:col-span-2">
          <label htmlFor="payNote" className="mb-1 block text-sm font-bold">
            Not (isteğe bağlı)
          </label>
          <textarea
            id="payNote"
            rows={2}
            maxLength={500}
            value={values.payNote}
            onChange={(e) => set({ payNote: e.target.value })}
            placeholder="ör. Saha ücreti, iade koşulları"
            className="w-full rounded-xl border border-line-strong bg-pitch-800 px-3 py-2.5 text-chalk placeholder:text-chalk/40 focus:border-turf focus:outline-none"
          />
        </div>
        <Field
          id="payHoldMinutes"
          label="Ödeme için ayrılan süre (dakika)"
          type="number"
          min={5}
          max={60}
          value={values.payHoldMinutes}
          onChange={(e) => set({ payHoldMinutes: Number(e.target.value) })}
          hint="Bu sürede saati başkası alamaz."
          required
        />
      </div>
    </div>
  );
}
