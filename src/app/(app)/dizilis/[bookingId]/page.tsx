import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { fetchLineup, fetchMyBookingPlayers, fetchMyBookings } from "@/lib/data/member";
import { reconcile } from "@/lib/lineup";
import { dateLong, sessionRange } from "@/lib/time";
import { uuidSchema } from "@/lib/validation";
import LineupEditor from "@/components/lineup/LineupEditor";

export default async function LineupPage({ params }: { params: Promise<{ bookingId: string }> }) {
  const { bookingId } = await params;
  if (!uuidSchema.safeParse(bookingId).success) notFound();

  // Veritabanı sadece kendi rezervasyonlarını döndürür; başkasının rezervasyonu burada bulunmaz.
  const supabase = await createClient();
  const booking = (await fetchMyBookings(supabase)).find((b) => b.id === bookingId && b.status === "active");
  if (!booking) notFound();

  const [players, saved] = await Promise.all([
    fetchMyBookingPlayers(supabase, bookingId),
    fetchLineup(supabase, bookingId),
  ]);
  const lineup = reconcile(saved, players.map((p) => p.seat));
  const title = `${dateLong(booking.date)}, ${sessionRange(booking.time)}`;

  return (
    <div className="space-y-4">
      <div className="dizilis-baslik flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="font-display text-3xl font-semibold leading-tight">Diziliş</h1>
          <p className="text-sm text-chalk-2">{title}</p>
        </div>
        <Link href="/reservations" className="text-sm font-bold text-turf hover:underline">
          ‹ Rezervasyonlarım
        </Link>
      </div>
      <LineupEditor bookingId={bookingId} title={title} players={players} initial={lineup} />
    </div>
  );
}
