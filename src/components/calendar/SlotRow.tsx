"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { book, cancel, loadPlayers, startPayment, updatePlayers } from "@/lib/actions/booking";
import { Button, Notice } from "@/components/ui";
import PaymentDialog from "@/components/PaymentDialog";
import PlayersDialog from "@/components/PlayersDialog";
import type { PaymentInfo } from "@/lib/payment";
import { dateLong, hoursUntil, sessionRange } from "@/lib/time";
import type { SessionView } from "@/types";

export interface BookingRules {
  bookerName: string;
  minPlayers: number;
  maxPlayers: number;
  minCancelHours: number;
  autoApprove?: boolean; // kapalıysa rezervasyon bir istektir, admin onaylar
  payment?: PaymentInfo | null; // doluysa istek ancak ödeme dekontuyla gönderilir
}

const ROW = "flex w-full items-center justify-between gap-4 rounded-2xl px-5 py-4 backdrop-blur-md sm:px-6";

/** Tek bir saat satırı. Boşsa satırın tamamı rezervasyon penceresini açar. */
export default function SlotRow({ session, today, rules }: { session: SessionView; today: string; rules: BookingRules }) {
  const [pending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [dialog, setDialog] = useState<{ mode: "book" } | { mode: "edit"; others: string[] } | null>(null);
  // Dekontlu akış: 1) oyuncular, 2) ödeme. draft, geri dönülürse isimler kaybolmasın diye tutulur.
  const [draft, setDraft] = useState<string[]>([]);
  const [paying, setPaying] = useState<{ holdUntil: string | null } | null>(null);

  const started = hoursUntil(session.startsAt) <= 0;
  const notOpen = today < session.opensOn;
  const mine = session.myBookingId !== null;
  const isRequest = mine && session.myPending;
  // Bekleyen istek seans başlayana kadar her zaman geri çekilebilir; onaylıda iptal süresi geçerli.
  const canCancel = mine && !started && (isRequest || hoursUntil(session.startsAt) >= rules.minCancelHours);
  const bookable = !mine && !started && !notOpen && !session.isBooked && !session.isHeld && !session.isClosed;
  const needsApproval = rules.autoApprove === false;
  const payment = rules.payment ?? null;
  const when = `${dateLong(session.date)}, ${sessionRange(session.time)}`;
  const time = (
    <span className={`block font-display text-[28px] font-semibold leading-tight tracking-wide sm:text-[32px] ${started && !mine ? "text-chalk-3" : ""}`}>
      {sessionRange(session.time)}
    </span>
  );

  function onCancel() {
    const bookingId = session.myBookingId;
    if (!bookingId) return;
    const question = isRequest
      ? "Saha isteğini geri çekmek istiyor musun?"
      : "Rezervasyonunu iptal etmek istiyor musun? Saat başkalarına açılır.";
    if (!window.confirm(question)) return;
    setFeedback(null);
    startTransition(async () => {
      const r = await cancel({ bookingId });
      setFeedback(r.ok ? { ok: true, text: r.message ?? "İptal edildi." } : { ok: false, text: r.error });
    });
  }

  function openEdit() {
    const bookingId = session.myBookingId;
    if (!bookingId) return;
    setFeedback(null);
    startTransition(async () => {
      const r = await loadPlayers({ bookingId });
      if (!r.ok) {
        setFeedback({ ok: false, text: r.error });
        return;
      }
      setDialog({ mode: "edit", others: r.players.filter((p) => !p.isBooker).map((p) => p.fullName) });
    });
  }

  // Durum her satırda aynı yerde (saatin altında), eylem sağda. Vurgu rengi idareli kullanılır.
  let status: React.ReactNode;
  if (isRequest) status = <span className="font-semibold text-chalk">Onay bekliyor · {session.myPlayerCount} kişi</span>;
  else if (mine) status = <span className="font-semibold text-armband">Saha senin · {session.myPlayerCount} kişi</span>;
  else if (started) status = <span className="text-chalk-3">Geçmiş</span>;
  else if (session.isClosed)
    status = <span className="font-semibold text-card">Kapalı{session.closureReason ? `: ${session.closureReason}` : ""}</span>;
  else if (session.isBooked) status = <span className="font-semibold text-card">Dolu</span>;
  else if (session.isHeld) status = <span className="text-chalk-2">Şu an biri ödeme yapıyor</span>;
  else if (notOpen) status = <span className="text-chalk-2">{dateLong(session.opensOn)} açılır</span>;
  else
    status = (
      <span className="inline-flex items-center gap-2 text-chalk-2">
        <span className="h-2 w-2 rounded-full bg-turf" aria-hidden="true" />
        Boş
      </span>
    );

  const info = (
    <div className="min-w-0">
      {time}
      <p className="mt-0.5 text-[15px]">{status}</p>
    </div>
  );

  let row: React.ReactNode;
  if (bookable) {
    // Satırın tamamı tıklanır; sağdaki düğme görsel ipucu.
    row = (
      <button
        type="button"
        onClick={() => setDialog({ mode: "book" })}
        disabled={pending}
        className={`${ROW} group bg-glass text-left ring-1 ring-line transition-colors hover:bg-pitch-800`}
      >
        {info}
        <span className="shrink-0 rounded-xl border border-line-strong bg-pitch-700 px-4 py-2.5 text-[15px] font-semibold text-chalk transition-colors group-hover:border-turf group-hover:text-turf">
          {needsApproval && !payment ? "İstek gönder" : "Rezerve et"}
        </span>
      </button>
    );
  } else if (mine) {
    row = (
      <div className={`${ROW} slot-mine flex-wrap`}>
        {info}
        <div className="flex flex-wrap justify-end gap-2">
          {!started && (
            <Button variant="secondary" onClick={openEdit} disabled={pending}>
              Oyuncular
            </Button>
          )}
          <Link
            href={`/dizilis/${session.myBookingId}`}
            className="rounded-xl bg-turf px-4 py-2.5 font-bold text-turf-ink hover:bg-turf-hover"
          >
            Diziliş
          </Link>
          {canCancel && (
            <Button variant="danger" onClick={onCancel} disabled={pending}>
              {isRequest ? "Geri çek" : "İptal et"}
            </Button>
          )}
        </div>
      </div>
    );
  } else {
    row = <div className={`${ROW} bg-glass ring-1 ring-line`}>{info}</div>;
  }

  return (
    <>
      {row}
      {mine && !canCancel && !started && (
        <p className="mt-1 px-2 text-right text-xs text-chalk-2">İptal süresi geçti</p>
      )}
      {feedback && (
        <div className="mt-2">
          <Notice tone={feedback.ok ? "success" : "error"}>{feedback.text}</Notice>
        </div>
      )}

      {dialog?.mode === "book" && (
        <PlayersDialog
          title={needsApproval && !payment ? "Saha isteği gönder" : "Sahayı rezerve et"}
          subtitle={needsApproval ? `${when} · yönetim onayından sonra kesinleşir` : when}
          bookerName={rules.bookerName}
          minPlayers={rules.minPlayers}
          maxPlayers={rules.maxPlayers}
          initialOthers={draft}
          submitLabel={payment ? "Ödemeye geç" : needsApproval ? "İsteği gönder" : "Rezervasyonu tamamla"}
          onClose={() => setDialog(null)}
          onSubmit={async (others) => {
            if (payment) {
              const held = await startPayment({ sessionId: session.id, others });
              if (held.ok) {
                setFeedback(null);
                setDraft(others);
                setPaying({ holdUntil: held.holdUntil });
              }
              return held;
            }
            const r = await book({ sessionId: session.id, others });
            if (r.ok) setFeedback({ ok: true, text: r.message ?? "Rezervasyon tamam." });
            return r;
          }}
        />
      )}
      {paying && payment && (
        <PaymentDialog
          sessionId={session.id}
          others={draft}
          when={when}
          date={session.date}
          time={session.time}
          bookerName={rules.bookerName}
          payment={payment}
          holdUntil={paying.holdUntil}
          needsApproval={needsApproval}
          onBack={() => {
            setPaying(null);
            setDialog({ mode: "book" });
          }}
          onClose={() => setPaying(null)}
          onDone={(text) => {
            setPaying(null);
            setDraft([]);
            setFeedback({ ok: true, text });
          }}
        />
      )}
      {dialog?.mode === "edit" && session.myBookingId && (
        <PlayersDialog
          title="Oyuncu listesi"
          subtitle={when}
          bookerName={rules.bookerName}
          minPlayers={rules.minPlayers}
          maxPlayers={rules.maxPlayers}
          initialOthers={dialog.others}
          submitLabel="Listeyi kaydet"
          onClose={() => setDialog(null)}
          onSubmit={async (others) => {
            const r = await updatePlayers({ bookingId: session.myBookingId as string, others });
            if (r.ok) setFeedback({ ok: true, text: r.message ?? "Liste güncellendi." });
            return r;
          }}
        />
      )}
    </>
  );
}
