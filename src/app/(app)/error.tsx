"use client";

import { Button } from "@/components/ui";

export default function AppError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="space-y-3 rounded-2xl border border-line bg-glass p-5 backdrop-blur-md">
      <h1 className="font-display text-2xl font-semibold">Sayfa yüklenemedi</h1>
      <p className="text-chalk-2">Bağlantını kontrol edip tekrar dene. Sorun sürerse geri bildirim gönder.</p>
      <Button onClick={reset}>Tekrar dene</Button>
    </div>
  );
}
