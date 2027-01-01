import { createClient } from "@/lib/supabase/server";
import { getProfile } from "@/lib/auth";
import { fetchSettings, fetchWeek } from "@/lib/data/member";
import { addDays, todayTR, weekStart } from "@/lib/time";
import Link from "next/link";
import CalendarView from "@/components/calendar/CalendarView";

export default async function CalendarPage() {
  const supabase = await createClient();
  const [settings, profile] = await Promise.all([fetchSettings(supabase), getProfile()]);

  // Bugünden rezervasyon penceresinin son gününe kadar (tenis sitesindeki gibi tek şerit).
  const today = todayTR();
  const days = Array.from({ length: settings.bookingWindowDays + 1 }, (_, i) => addDays(today, i));

  // Veritabanı haftalık döndürür; aralığı kapsayan haftaları paralel çek.
  const weeks: string[] = [];
  for (let w = weekStart(today); w <= days[days.length - 1]; w = addDays(w, 7)) weeks.push(w);
  const sessions = (await Promise.all(weeks.map((w) => fetchWeek(supabase, w))))
    .flat()
    .filter((s) => s.date >= today && s.date <= days[days.length - 1]);

  return (
    <>
      {profile && !profile.phone && (
        <p className="mb-4 rounded-2xl bg-glass p-4 text-sm text-chalk-2 ring-1 ring-line backdrop-blur-md">
          Rezervasyon yapabilmek için{" "}
          <Link href="/profile" className="font-bold text-turf hover:underline">
            profiline telefon numaranı ekle
          </Link>
          . Numaranı sadece yönetim görür.
        </p>
      )}
      <CalendarView
      days={days}
      sessions={sessions}
      today={today}
      now={new Date().toISOString()}
      rules={{
        bookerName: profile?.name ?? "",
        minPlayers: settings.minPlayers,
        maxPlayers: settings.maxPlayers,
        minCancelHours: settings.minCancelHours,
        autoApprove: settings.autoApprove,
        payment: settings.requireReceipt
          ? { iban: settings.payIban, name: settings.payName, description: settings.payDescription, note: settings.payNote }
          : null,
      }}
    />
    </>
  );
}
