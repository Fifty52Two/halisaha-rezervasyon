import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getProfile } from "@/lib/auth";
import { fetchMyBookings, fetchSettings } from "@/lib/data/member";
import { dateLong, hoursUntil, sessionRange } from "@/lib/time";
import ReceiptUpload from "@/components/receipt/ReceiptUpload";
import ReceiptViewer from "@/components/receipt/ReceiptViewer";
import BookingActions from "./BookingActions";
import type { MyBooking } from "@/types";

/** Seans bitti mi (seanslar 1 saat). */
const ended = (b: MyBooking) => hoursUntil(b.startsAt) <= -1;

function statusText(b: MyBooking): string {
  if (b.status === "cancelled_by_user") return b.approved ? "İptal ettin" : "İsteği geri çektin";
  if (b.status === "cancelled_by_admin")
    return `${b.approved ? "Yönetim iptal etti" : "İsteğin onaylanmadı"}${b.cancelReason ? `: ${b.cancelReason}` : ""}`;
  if (!b.approved) return "Onaylanmadı (seans saati geçti)";
  return `Oynandı · ${b.playerCount} kişi`;
}

/** Onaylı rezervasyonun dekont durumu ve düğmeleri. */
function ReceiptCell({ b }: { b: MyBooking }) {
  if (b.status !== "active" || !b.approved) return null;
  const title = `${dateLong(b.date)}, ${sessionRange(b.time)}`;
  if (b.receipt) {
    return (
      <div className="flex flex-wrap items-center justify-end gap-2">
        <span className="text-sm font-semibold text-turf">Dekont yüklendi</span>
        <ReceiptViewer bookingId={b.id} title={title} />
        <ReceiptUpload bookingId={b.id} replace />
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {ended(b) && <span className="text-sm font-semibold text-armband">Dekont bekleniyor</span>}
      <ReceiptUpload bookingId={b.id} />
    </div>
  );
}

export default async function ReservationsPage() {
  const supabase = await createClient();
  const [bookings, settings, profile] = await Promise.all([
    fetchMyBookings(supabase),
    fetchSettings(supabase),
    getProfile(),
  ]);

  const upcoming = bookings
    .filter((b) => b.status === "active" && hoursUntil(b.startsAt) > 0)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const history = bookings.filter((b) => !upcoming.includes(b));
  const missing = history.filter((b) => b.status === "active" && b.approved && !b.receipt && ended(b));

  return (
    <div className="space-y-8">
      {missing.length > 0 && (
        <div className="slot-mine rounded-2xl p-4 backdrop-blur-md">
          <p className="font-bold text-armband">
            {missing.length === 1 ? "1 maçın dekontu bekleniyor." : `${missing.length} maçın dekontu bekleniyor.`}
          </p>
          <p className="text-sm text-chalk-2">
            Ödeme dekontunun fotoğrafını ya da PDF’ini aşağıdaki Geçmiş listesinden yükleyebilirsin.
          </p>
        </div>
      )}

      {profile && !profile.phone && (
        <p className="rounded-2xl bg-glass p-4 text-sm text-chalk-2 ring-1 ring-line backdrop-blur-md">
          Rezervasyon yapabilmek ve yönetimin sana ulaşabilmesi için{" "}
          <Link href="/profile" className="font-bold text-turf hover:underline">
            profiline telefon numaranı ekle
          </Link>
          .
        </p>
      )}

      <section>
        <h1 className="mb-3 font-display text-3xl font-semibold">Yaklaşan rezervasyonların</h1>
        {upcoming.length === 0 ? (
          <p className="rounded-2xl bg-glass backdrop-blur-md p-5 text-chalk-2 ring-1 ring-line">
            Yaklaşan rezervasyonun yok. Takvimden boş bir saat seçebilirsin.
          </p>
        ) : (
          <ul className="space-y-3">
            {upcoming.map((b) => (
              <li key={b.id} className="slot-mine space-y-3 rounded-2xl p-4 backdrop-blur-md">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-display text-2xl font-semibold leading-tight">{sessionRange(b.time)}</p>
                    <p className="text-sm text-chalk-2">
                      {dateLong(b.date)} · {b.playerCount} kişi
                      {!b.approved && <span className="ml-2 font-semibold text-chalk">· Onay bekliyor</span>}
                    </p>
                  </div>
                  <BookingActions
                    bookingId={b.id}
                    when={`${dateLong(b.date)}, ${sessionRange(b.time)}`}
                    canCancel={hoursUntil(b.startsAt) >= settings.minCancelHours}
                    pending={!b.approved}
                    bookerName={profile?.name ?? ""}
                    minPlayers={settings.minPlayers}
                    maxPlayers={settings.maxPlayers}
                  />
                </div>
                {b.approved && (
                  <div className="border-t border-line pt-3">
                    <ReceiptCell b={b} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-sm text-chalk-2">
          {!settings.autoApprove && "İstekler yönetim onayından sonra kesinleşir; onaylanınca e-posta gelir. "}
          Oyuncu listesini seans başlayana kadar değiştirebilirsin.
          {settings.minCancelHours > 0 && ` Onaylı rezervasyon en geç ${settings.minCancelHours} saat önce iptal edilebilir.`}{" "}
          Maçtan sonra ödeme dekontunu yüklemeyi unutma.
        </p>
      </section>

      <section>
        <h2 className="mb-3 font-display text-2xl font-semibold">Geçmiş</h2>
        {history.length === 0 ? (
          <p className="text-chalk-2">Henüz geçmiş rezervasyonun yok.</p>
        ) : (
          <ul className="divide-y divide-line rounded-2xl bg-glass backdrop-blur-md ring-1 ring-line">
            {history.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                <div className="min-w-0">
                  <p>
                    {dateLong(b.date)}, {sessionRange(b.time)}
                  </p>
                  <p className={`text-sm ${b.status === "active" && b.approved ? "text-chalk-2" : "text-card"}`}>
                    {statusText(b)}
                  </p>
                </div>
                <ReceiptCell b={b} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
