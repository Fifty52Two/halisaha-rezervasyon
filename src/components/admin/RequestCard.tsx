"use client";

import { useState, useTransition } from "react";
import { adminLoadPlayers, approveRequest, rejectRequest } from "@/lib/actions/admin";
import { Button, Notice } from "@/components/ui";
import ContactLinks from "@/components/ContactLinks";
import ReceiptViewer from "@/components/receipt/ReceiptViewer";
import { dateLong, sessionRange } from "@/lib/time";
import { useAdminAction } from "./useAdminAction";
import ReasonDialog from "./ReasonDialog";
import type { PendingRequest, Player } from "@/types";

const requestedAt = (iso: string) =>
  new Intl.DateTimeFormat("tr-TR", {
    timeZone: "Europe/Istanbul",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));

/** Bekleyen bir saha isteği: kim, ne zaman, kaç kişi; onayla / reddet. */
export default function RequestCard({ request }: { request: PendingRequest }) {
  const { pending, result, run, askReason, reasonRequest, cancelReason } = useAdminAction();
  const [players, setPlayers] = useState<Player[] | null>(null);
  const [loading, startLoading] = useTransition();
  const when = `${dateLong(request.date)}, ${sessionRange(request.time)}`;
  const done = result?.ok === true;

  function reject() {
    askReason(`${request.name} adlı kişinin ${when} isteği reddedilecek ve saat boşa çıkacak.`, (reason) =>
      run(() => rejectRequest({ bookingId: request.bookingId, reason }))
    );
  }

  function togglePlayers() {
    if (players) {
      setPlayers(null);
      return;
    }
    startLoading(async () => {
      const r = await adminLoadPlayers({ bookingId: request.bookingId });
      if (r.ok) setPlayers(r.players);
    });
  }

  return (
    <article className="slot-mine rounded-2xl p-4 backdrop-blur-md">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-display text-2xl font-semibold leading-tight">{sessionRange(request.time)}</p>
          <p className="text-sm text-chalk-2">
            {dateLong(request.date)} · {request.playerCount} kişi
          </p>
          <p className="mt-2 font-bold">{request.name}</p>
          <ContactLinks
            email={request.email}
            phone={request.phone}
            whatsappText={`Merhaba ${request.name}, ${when} halı saha isteğin hakkında yazıyorum.`}
          />
          <p className="mt-1 text-xs text-chalk-3">
            İstek: {requestedAt(request.requestedAt)}
            {!request.receiptMime && " · Dekont yok"}
          </p>
        </div>
        {!done && (
          <div className="flex flex-wrap items-start gap-2">
            {request.receiptMime && (
              <ReceiptViewer bookingId={request.bookingId} title={`${request.name} · ${when}`} small={false} />
            )}
            <Button disabled={pending} onClick={() => run(() => approveRequest({ bookingId: request.bookingId }))}>
              Onayla
            </Button>
            <Button variant="danger" disabled={pending} onClick={reject}>
              Reddet
            </Button>
          </div>
        )}
      </div>

      <div className="mt-2">
        <Button small variant="quiet" disabled={loading} onClick={togglePlayers}>
          {players ? "Listeyi gizle" : loading ? "Yükleniyor…" : "Oyuncu listesi"}
        </Button>
        {players && (
          <ol className="mt-2 grid gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
            {players.map((p) => (
              <li key={p.seat} className="flex gap-2">
                <span className="w-5 text-right text-chalk-2">{p.seat}.</span>
                <span className={p.isBooker ? "font-bold" : ""}>{p.fullName}</span>
              </li>
            ))}
          </ol>
        )}
      </div>

      {reasonRequest && (
        <ReasonDialog question={reasonRequest.question} onSubmit={reasonRequest.onSubmit} onCancel={cancelReason} />
      )}
      {result && (
        <div className="mt-3">
          <Notice tone={result.ok ? "success" : "error"}>{result.text}</Notice>
        </div>
      )}
    </article>
  );
}
