"use client";

import { useState, useTransition } from "react";
import {
  adminCancelBooking,
  adminLoadPlayers,
  approveRequest,
  closeSession,
  rejectRequest,
  reopenSession,
} from "@/lib/actions/admin";
import { Button, Notice } from "@/components/ui";
import ContactLinks from "@/components/ContactLinks";
import ReceiptUpload from "@/components/receipt/ReceiptUpload";
import ReceiptViewer from "@/components/receipt/ReceiptViewer";
import { dateLong, sessionRange } from "@/lib/time";
import { useAdminAction } from "./useAdminAction";
import ReasonDialog from "./ReasonDialog";
import type { AdminSession, Player } from "@/types";

export default function AdminSessionCard({
  session,
  date,
  started,
}: {
  session: AdminSession;
  date: string;
  started: boolean;
}) {
  const { pending, result, run, askReason, reasonRequest, cancelReason } = useAdminAction();
  const [players, setPlayers] = useState<Player[] | null>(null);
  const [loading, startLoading] = useTransition();
  const [loadError, setLoadError] = useState<string | null>(null);
  const b = session.booking;
  const when = `${dateLong(date)}, ${sessionRange(session.time)}`;

  function close() {
    const question = b
      ? `${sessionRange(session.time)} seansı kapatılacak ve ${b.name} adlı kişinin ${b.approved ? "rezervasyonu" : "isteği"} iptal edilecek.`
      : `${sessionRange(session.time)} seansı kapatılacak.`;
    askReason(question, (reason) => run(() => closeSession({ sessionId: session.id, reason })));
  }

  function cancelBooking() {
    if (!b) return;
    askReason(`${b.name} adlı kişinin rezervasyonu iptal edilecek; saat tekrar boşa çıkacak.`, (reason) =>
      run(() => adminCancelBooking({ bookingId: b.id, reason }))
    );
  }

  function reject() {
    if (!b) return;
    askReason(`${b.name} adlı kişinin isteği reddedilecek; saat tekrar boşa çıkacak.`, (reason) =>
      run(() => rejectRequest({ bookingId: b.id, reason }))
    );
  }

  function togglePlayers() {
    if (!b) return;
    if (players) {
      setPlayers(null);
      return;
    }
    setLoadError(null);
    startLoading(async () => {
      const r = await adminLoadPlayers({ bookingId: b.id });
      if (r.ok) setPlayers(r.players);
      else setLoadError(r.error);
    });
  }

  return (
    <article className={`rounded-2xl bg-glass backdrop-blur-md p-4 ring-1 ring-line ${started && !b ? "opacity-60" : ""}`}>
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-2xl font-semibold leading-none">{sessionRange(session.time)}</h3>
          <p className="mt-1 text-sm">
            {session.isClosed ? (
              <span className="font-bold text-card">Kapalı: {session.closureReason}</span>
            ) : b ? (
              b.approved ? (
                <span className="font-bold text-armband">Dolu · {b.playerCount} kişi</span>
              ) : (
                <span className="font-bold text-chalk">Onay bekliyor · {b.playerCount} kişi</span>
              )
            ) : (
              <span className="text-turf">Boş</span>
            )}
          </p>
        </div>
        {!started &&
          (session.isClosed ? (
            <Button small variant="secondary" disabled={pending} onClick={() => run(() => reopenSession({ sessionId: session.id }))}>
              Seansı aç
            </Button>
          ) : (
            <Button small variant="danger" disabled={pending} onClick={close}>
              Seansı kapat
            </Button>
          ))}
      </header>

      {b && (
        <div className="mt-3 space-y-3 rounded-xl bg-pitch-800 p-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="font-bold">{b.name}</p>
              <ContactLinks email={b.email} phone={b.phone} />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button small variant="secondary" disabled={loading} onClick={togglePlayers}>
                {players ? "Listeyi gizle" : loading ? "Yükleniyor…" : "Oyuncu listesi"}
              </Button>
              {!started && !b.approved && (
                <>
                  <Button small disabled={pending} onClick={() => run(() => approveRequest({ bookingId: b.id }))}>
                    Onayla
                  </Button>
                  <Button small variant="danger" disabled={pending} onClick={reject}>
                    Reddet
                  </Button>
                </>
              )}
              {!started && b.approved && (
                <Button small variant="danger" disabled={pending} onClick={cancelBooking}>
                  İptal et
                </Button>
              )}
            </div>
          </div>

          {(b.approved || b.receiptMime) && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-sm">
              <span className={b.receiptMime ? "font-semibold text-turf" : started && !b.receiptPurged ? "font-semibold text-card" : "text-chalk-2"}>
                {b.receiptMime
                  ? `Dekont yüklendi (${b.receiptMime === "application/pdf" ? "PDF" : "resim"})`
                  : b.receiptPurged
                    ? "Dekont yüklenmişti, süresi dolduğu için silindi"
                    : started
                      ? "Dekont bekleniyor"
                      : "Dekont henüz yok"}
              </span>
              <div className="flex flex-wrap items-start gap-2">
                {b.receiptMime && <ReceiptViewer bookingId={b.id} title={`${b.name} · ${when}`} />}
                {!b.receiptPurged && <ReceiptUpload bookingId={b.id} replace={Boolean(b.receiptMime)} />}
              </div>
            </div>
          )}

          {loadError && <Notice tone="error">{loadError}</Notice>}
          {players && (
            <ol className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
              {players.map((p) => (
                <li key={p.seat} className="flex gap-2">
                  <span className="w-5 text-right text-chalk-2">{p.seat}.</span>
                  <span className={p.isBooker ? "font-bold" : ""}>{p.fullName}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}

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
