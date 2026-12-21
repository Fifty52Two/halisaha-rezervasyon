"use client";

import Link from "next/link";
import { useState, useTransition, type FormEvent } from "react";
import { register } from "@/lib/actions/auth";
import { Button, Field, Notice } from "@/components/ui";

export default function RegisterPage() {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const password = String(form.get("password") ?? "");
    if (password !== String(form.get("password2") ?? "")) {
      setError("Şifreler aynı değil.");
      return;
    }
    setError(null);
    startTransition(async () => {
      const result = await register({
        name: String(form.get("name") ?? ""),
        email: String(form.get("email") ?? ""),
        phone: String(form.get("phone") ?? ""),
        password,
      });
      if (result && !result.ok) setError(result.error);
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <h1 className="font-display text-2xl font-semibold">Hesap oluştur</h1>
      <Field
        label="Ad soyad"
        id="name"
        autoComplete="name"
        required
        minLength={3}
        maxLength={60}
        hint="Rezervasyonlarda oyuncu listesinin ilk satırına bu isim yazılır."
      />
      <Field label="E-posta" id="email" type="email" autoComplete="email" required />
      <Field
        label="Telefon"
        id="phone"
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        placeholder="0532 123 45 67"
        required
        maxLength={30}
        hint="Sadece yönetim görür; rezervasyon ve ödeme için sana ulaşabilsinler diye."
      />
      <Field
        label="Şifre"
        id="password"
        type="password"
        autoComplete="new-password"
        required
        minLength={8}
        maxLength={72}
        hint="En az 8 karakter."
      />
      <Field label="Şifre (tekrar)" id="password2" type="password" autoComplete="new-password" required />
      {error && <Notice tone="error">{error}</Notice>}
      <Button type="submit" disabled={pending} className="w-full">
        {pending ? "Hesap oluşturuluyor…" : "Hesap oluştur"}
      </Button>
      <p className="text-sm text-chalk-2">
        Herhangi bir e-posta adresiyle kayıt olabilirsin. Hesabın var mı?{" "}
        <Link href="/login" className="text-turf hover:underline">
          Giriş yap
        </Link>
      </p>
    </form>
  );
}
