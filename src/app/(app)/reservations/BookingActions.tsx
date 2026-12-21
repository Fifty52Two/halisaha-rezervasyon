"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { cancel, loadPlayers, updatePlayers } from "@/lib/actions/booking";
import { Button } from "@/components/ui";
import PlayersDialog from "@/components/PlayersDialog";

export default function BookingActions({
  bookingId,
  when,
  canCancel,
  pending: isRequest,
  bookerName,
  minPlayers,
  maxPlayers,
}: {
  bookingId: string;
  when: string;
  canCancel: boolean;
  pending: boolean; // onay bekleyen istek: her zaman geri çekilebilir
  bookerName: string;
  minPlayers: number;
  maxPlayers: number;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [others, setOthers] = useState<string[] | null>(null);

  function openEdit() {
    setError(null);
    startTransition(async () => {
      const r = await loadPlayers({ bookingId });
      if (r.ok) setOthers(r.players.filter((p) => !p.isBooker).map((p) => p.fullName));
      else setError(r.error);
    });
  }

  function onCancel() {
    const question = isRequest
      ? "Saha isteğini geri çekmek istiyor musun?"
      : "Rezervasyonunu iptal etmek istiyor musun? Saat başkalarına açılır.";
    if (!window.confirm(question)) return;
    setError(null);
    startTransition(async () => {
      const r = await cancel({ bookingId });
      if (!r.ok) setError(r.error);
    });
  }

  return (
    <div className="text-right">
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" small onClick={openEdit} disabled={pending}>
          Oyuncular
        </Button>
        <Link
          href={`/dizilis/${bookingId}`}
          className="rounded-lg bg-turf px-3 py-1.5 text-sm font-bold text-turf-ink hover:bg-turf-hover"
        >
          Diziliş
        </Link>
        {canCancel || isRequest ? (
          <Button variant="danger" small onClick={onCancel} disabled={pending}>
            {isRequest ? "İsteği geri çek" : "İptal et"}
          </Button>
        ) : (
          <span className="self-center text-xs text-chalk-2">İptal süresi geçti</span>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-1 text-xs text-card">
          {error}
        </p>
      )}
      {others && (
        <PlayersDialog
          title="Oyuncu listesi"
          subtitle={when}
          bookerName={bookerName}
          minPlayers={minPlayers}
          maxPlayers={maxPlayers}
          initialOthers={others}
          submitLabel="Listeyi kaydet"
          onClose={() => setOthers(null)}
          onSubmit={(list) => updatePlayers({ bookingId, others: list })}
        />
      )}
    </div>
  );
}
