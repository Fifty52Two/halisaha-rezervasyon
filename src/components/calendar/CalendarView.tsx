"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import SlotRow, { type BookingRules } from "./SlotRow";
import JerseyDayChip from "./JerseyDayChip";
import { dateLong, dayOfMonth, dayShort, monthShort } from "@/lib/time";
import type { SessionView } from "@/types";

/**
 * Tenis sitesindeki düzen: üstte bugünden itibaren rezervasyonu açık günler (forma sırtları),
 * altta seçili günün saatleri.
 */
export default function CalendarView({
  days,
  sessions,
  today,
  now,
  rules,
}: {
  days: string[];
  sessions: SessionView[];
  today: string;
  now: string; // sayfanın sunucuda üretildiği an (ISO)
  rules: BookingRules;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState(days[0] ?? today);

  // Doluluk başkalarının işlemleriyle değişir; sayfa açıkken 30 sn'de bir tazele.
  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 30_000);
    return () => clearInterval(id);
  }, [router]);

  const byDay = useMemo(() => {
    const map = new Map<string, SessionView[]>();
    for (const s of sessions) map.set(s.date, [...(map.get(s.date) ?? []), s]);
    return map;
  }, [sessions]);

  const daySessions = byDay.get(selected) ?? [];

  return (
    <section aria-label="Saha takvimi">
      <div className="-mx-4 mb-8 snap-x snap-mandatory overflow-x-auto px-4 pb-4 pt-2">
        <div className="mx-auto flex w-max gap-2 sm:gap-4" role="group" aria-label="Günler">
          {days.map((d) => {
            const list = byDay.get(d) ?? [];
            const hasMine = list.some((s) => s.myBookingId !== null);
            const free = list.filter((s) => !s.isBooked && !s.isHeld && !s.isClosed && new Date(s.startsAt) > new Date(now)).length;
            return (
              <JerseyDayChip
                key={d}
                dayShort={dayShort(d)}
                dayNum={dayOfMonth(d)}
                month={monthShort(d)}
                label={`${dateLong(d)}${d === today ? ", bugün" : ""}, ${
                  free > 0 ? `${free} boş saat` : "boş saat yok"
                }${hasMine ? ", rezervasyonun var" : ""}`}
                selected={d === selected}
                hasMyReservation={hasMine}
                isToday={d === today}
                onClick={() => setSelected(d)}
              />
            );
          })}
        </div>
      </div>

      <h2 className="sr-only">{dateLong(selected)}</h2>
      {daySessions.length === 0 ? (
        <p className="rounded-2xl bg-glass p-5 text-chalk-2 ring-1 ring-line backdrop-blur-md">Bu gün seans yok.</p>
      ) : (
        <ul className="space-y-3">
          {daySessions.map((s) => (
            <li key={s.id}>
              <SlotRow session={s} today={today} rules={rules} />
            </li>
          ))}
        </ul>
      )}

      <p className="mt-5 text-center text-sm text-chalk-3">
        Seanslar 1 saat · sen dahil {rules.minPlayers}–{rules.maxPlayers} kişi
        {rules.minCancelHours > 0 && ` · iptal en geç ${rules.minCancelHours} saat önce`}
      </p>
    </section>
  );
}
