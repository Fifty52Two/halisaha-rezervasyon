"use client";

import { useState, useTransition, type FormEvent } from "react";
import { changePhone } from "@/lib/actions/profile";
import { Button, Field, Notice } from "@/components/ui";
import { formatPhone } from "@/lib/phone";

export default function PhoneForm({ currentPhone }: { currentPhone: string | null }) {
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const phone = String(new FormData(e.currentTarget).get("phone") ?? "");
    startTransition(async () => {
      const r = await changePhone({ phone });
      setResult(r.ok ? { ok: true, text: r.message ?? "Kaydedildi." } : { ok: false, text: r.error });
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <Field
        label="Telefon"
        id="phone"
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        placeholder="0532 123 45 67"
        maxLength={30}
        required
        defaultValue={currentPhone ? formatPhone(currentPhone) : ""}
        hint="Sadece yönetim görür; rezervasyon ve dekont için sana ulaşabilsinler diye. Rezervasyon için zorunlu."
      />
      {result && <Notice tone={result.ok ? "success" : "error"}>{result.text}</Notice>}
      <Button type="submit" variant="secondary" disabled={pending}>
        Telefonu kaydet
      </Button>
    </form>
  );
}
