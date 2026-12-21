import Link from "next/link";
import type { AdminStats, Settings } from "@/types";

/**
 * Yönetim → İstatistik. Grafikler sunucuda düz SVG olarak çizilir (kütüphane yok).
 * Tek seri: tek renk (saha yeşili), yoğunluk: aynı yeşilin koyudan açığa tonları.
 * Her çubuk/hücre üstüne gelince değerini söyler (title); her grafiğin altında tablo görünümü var.
 */

const MONTHS = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];
const DAYS = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];
const DAYS_LONG = ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"];
const TURF = "#A9C964";

export const PERIODS = [
  { id: "bu-ay", label: "Bu ay" },
  { id: "gecen-ay", label: "Geçen ay" },
  { id: "son-3-ay", label: "Son 3 ay" },
  { id: "bu-yil", label: "Bu yıl" },
] as const;
export type PeriodId = (typeof PERIODS)[number]["id"];

const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : null);
const hourLabel = (h: number) => `${String(h).padStart(2, "0")}:00`;

function Card({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3 rounded-2xl bg-glass p-4 ring-1 ring-line backdrop-blur-md sm:p-5">
      <div>
        <h2 className="font-bold">{title}</h2>
        {note && <p className="text-xs text-chalk-2">{note}</p>}
      </div>
      {children}
    </section>
  );
}

function DataTable({ head, rows }: { head: [string, string]; rows: [string, number][] }) {
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-chalk-2 hover:text-chalk">Tablo olarak gör</summary>
      <table className="mt-2 w-full max-w-xs">
        <thead>
          <tr className="text-left text-chalk-2">
            <th className="py-1 font-semibold">{head[0]}</th>
            <th className="py-1 text-right font-semibold">{head[1]}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([k, v]) => (
            <tr key={k} className="border-t border-line">
              <td className="py-1">{k}</td>
              <td className="py-1 text-right tabular-nums">{v}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

/**
 * Dikey çubuk grafik (HTML/CSS: yazılar her ekranda aynı boyutta kalır, çubuklar genişliğe yayılır).
 * Sadece en yüksek çubuğun değeri yazılır; diğerleri üstüne gelince/dokununca görünür.
 */
function BarChart({ bars, unit }: { bars: { label: string; value: number; title: string }[]; unit: string }) {
  const max = Math.max(1, ...bars.map((b) => b.value));
  const step = max <= 4 ? 1 : Math.ceil(max / 4);
  const ticks = Array.from({ length: Math.floor(max / step) + 1 }, (_, i) => i * step).filter((t) => t > 0);
  const maxIndex = bars.findIndex((b) => b.value === max);
  // Etiket sığmıyorsa (çok çubuk) her ikinci etiket gösterilir.
  const every = bars.length > 14 ? 2 : 1;

  return (
    <div className="st-chart pt-5" role="img" aria-label={`${unit} grafiği`}>
      <div className="relative h-40">
        {ticks.map((t) => (
          <div key={t} className="absolute inset-x-0 border-t border-line" style={{ bottom: `${(t / max) * 100}%` }}>
            <span className="absolute -top-4 left-0 text-[10px] text-chalk-3">{t}</span>
          </div>
        ))}
        <div className="absolute inset-0 flex items-end gap-[3px] border-b border-line-strong sm:gap-1.5">
          {bars.map((b, i) => (
            <div key={b.label} title={b.title} className="st-bar relative flex h-full flex-1 items-end justify-center">
              {b.value > 0 && (
                <div
                  className="w-full max-w-[28px] rounded-t-[4px]"
                  style={{ height: `${(b.value / max) * 100}%`, background: TURF }}
                />
              )}
              {i === maxIndex && b.value > 0 && (
                <span className="absolute text-xs font-bold text-chalk" style={{ bottom: `calc(${(b.value / max) * 100}% + 2px)` }}>
                  {b.value}
                </span>
              )}
            </div>
          ))}
        </div>
      </div>
      <div className="mt-1 flex gap-[3px] sm:gap-1.5">
        {bars.map((b, i) => (
          <span key={b.label} className="flex-1 truncate text-center text-[11px] text-chalk-2">
            {i % every === 0 ? b.label : ""}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Gün × saat yoğunluk haritası (CSS grid; hücreler genişliğe göre kare kalır). */
function Heatmap({ heat, hours }: { heat: AdminStats["heat"]; hours: number[] }) {
  const max = Math.max(1, ...heat.map((c) => c.n));
  const at = new Map(heat.map((c) => [`${c.d}-${c.h}`, c.n]));
  const cols = { gridTemplateColumns: `2rem repeat(${hours.length}, minmax(0, 1fr))` };

  return (
    <div role="img" aria-label="Gün ve saate göre kiralama yoğunluğu">
      <div className="grid gap-[3px]" style={cols}>
        <span />
        {hours.map((h) => (
          <span key={h} className="text-center text-[10px] text-chalk-3">
            {h}
          </span>
        ))}
        {DAYS.map((day, i) => (
          <div key={day} className="contents">
            <span className="self-center text-[11px] text-chalk-2">{day}</span>
            {hours.map((h) => {
              const n = at.get(`${i + 1}-${h}`) ?? 0;
              return (
                <span
                  key={h}
                  title={`${DAYS_LONG[i]} ${hourLabel(h)} — ${n} kiralama`}
                  className="st-cell aspect-square max-h-9 rounded-[4px]"
                  style={n === 0 ? { background: "#1A2B21" } : { background: TURF, opacity: 0.18 + 0.82 * (n / max) }}
                />
              );
            })}
          </div>
        ))}
      </div>
      <div className="mt-2 flex items-center gap-2 text-xs text-chalk-2" aria-hidden="true">
        az
        <span className="h-2.5 w-24 rounded-full" style={{ background: `linear-gradient(90deg, rgba(169,201,100,0.18), ${TURF})` }} />
        çok
      </div>
    </div>
  );
}

export default function StatsView({
  stats,
  settings,
  period,
  rangeLabel,
}: {
  stats: AdminStats;
  settings: Settings;
  period: PeriodId;
  rangeLabel: string;
}) {
  const occupancy = pct(stats.played, stats.capacityPast);
  const receiptRate = pct(stats.withReceipt, stats.played);
  const avgPlayers = stats.bookings > 0 ? (stats.players / stats.bookings).toFixed(1).replace(".", ",") : "–";
  const lost = stats.cancelledByUser + stats.rejected + stats.cancelledByAdmin;

  const tiles = [
    { label: "Kiralama", value: String(stats.bookings), note: `${stats.played} tanesi oynandı` },
    { label: "Doluluk", value: occupancy === null ? "–" : `%${occupancy}`, note: "geçmiş saatlerde, mevcut programa göre" },
    { label: "Ortalama oyuncu", value: avgPlayers, note: `toplam ${stats.players} kişi` },
    { label: "Farklı kiralayan", value: String(stats.bookers), note: "kişi" },
    { label: "İptal / ret", value: String(lost), note: `${stats.cancelledByUser} üye iptali · ${stats.rejected} ret · ${stats.cancelledByAdmin} yönetim iptali` },
    { label: "Dekont", value: receiptRate === null ? "–" : `%${receiptRate}`, note: `oynanan ${stats.played} maçın ${stats.withReceipt} tanesinde` },
  ];

  // Saat ekseni: mevcut programın tüm saatleri (veri olmayan saatler de 0 olarak görünür).
  const startH = Math.min(Number(settings.weekdayStart.slice(0, 2)), Number(settings.weekendStart.slice(0, 2)));
  const endH = Math.max(Number(settings.weekdayEnd.slice(0, 2)), Number(settings.weekendEnd.slice(0, 2)));
  const hourSet = new Set<number>(stats.byHour.map((b) => b.h));
  for (let h = startH; h < endH; h++) hourSet.add(h);
  const hours = [...hourSet].sort((a, b) => a - b);
  const byHour = new Map(stats.byHour.map((b) => [b.h, b.n]));
  const byDay = new Map(stats.byWeekday.map((b) => [b.d, b.n]));
  const busiestHour = stats.byHour.reduce<{ h: number; n: number } | null>((m, b) => (!m || b.n > m.n ? b : m), null);
  const busiestDay = stats.byWeekday.reduce<{ d: number; n: number } | null>((m, b) => (!m || b.n > m.n ? b : m), null);
  const monthName = (m: string) => `${MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
  const monthShort = (m: string) => MONTHS[Number(m.slice(5, 7)) - 1];
  const topMax = Math.max(1, ...stats.top.map((t) => t.n));

  return (
    <div className="space-y-4">
      <nav aria-label="Dönem" className="flex flex-wrap items-center gap-2">
        {PERIODS.map((p) => (
          <Link
            key={p.id}
            href={`/admin?tab=istatistik&donem=${p.id}`}
            aria-current={period === p.id ? "page" : undefined}
            className={`rounded-lg px-3 py-1.5 text-sm font-bold ${
              period === p.id ? "bg-turf text-turf-ink" : "bg-glass ring-1 ring-line hover:ring-turf"
            }`}
          >
            {p.label}
          </Link>
        ))}
        <span className="text-sm text-chalk-2">{rangeLabel}</span>
      </nav>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        {tiles.map((t) => (
          <div key={t.label} className="rounded-2xl bg-glass p-4 ring-1 ring-line backdrop-blur-md">
            <p className="text-sm text-chalk-2">{t.label}</p>
            <p className="font-display text-4xl font-bold leading-tight">{t.value}</p>
            <p className="text-xs text-chalk-3">{t.note}</p>
          </div>
        ))}
      </div>

      <Card title="Aylara göre kiralama" note="Son 12 ay, seçilen dönemden bağımsız.">
        <BarChart
          unit="Aylık kiralama"
          bars={stats.byMonth.map((m) => ({ label: monthShort(m.m), value: m.n, title: `${monthName(m.m)}: ${m.n} kiralama` }))}
        />
        <DataTable head={["Ay", "Kiralama"]} rows={stats.byMonth.map((m) => [monthName(m.m), m.n])} />
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card
          title="Saatlere göre"
          note={busiestHour ? `En çok tercih edilen: ${hourLabel(busiestHour.h)} (${busiestHour.n} kiralama)` : "Bu dönemde kiralama yok."}
        >
          <BarChart
            unit="Saatlik kiralama"
            bars={hours.map((h) => ({ label: String(h), value: byHour.get(h) ?? 0, title: `${hourLabel(h)}: ${byHour.get(h) ?? 0} kiralama` }))}
          />
          <DataTable head={["Saat", "Kiralama"]} rows={hours.map((h) => [hourLabel(h), byHour.get(h) ?? 0])} />
        </Card>
        <Card
          title="Günlere göre"
          note={busiestDay ? `En yoğun gün: ${DAYS_LONG[busiestDay.d - 1]} (${busiestDay.n} kiralama)` : "Bu dönemde kiralama yok."}
        >
          <BarChart
            unit="Günlük kiralama"
            bars={DAYS.map((d, i) => ({ label: d, value: byDay.get(i + 1) ?? 0, title: `${DAYS_LONG[i]}: ${byDay.get(i + 1) ?? 0} kiralama` }))}
          />
          <DataTable head={["Gün", "Kiralama"]} rows={DAYS_LONG.map((d, i) => [d, byDay.get(i + 1) ?? 0])} />
        </Card>
      </div>

      <Card title="Gün ve saat yoğunluğu" note="Koyu kare: o gün ve saatte hiç kiralama yok.">
        <Heatmap heat={stats.heat} hours={hours} />
      </Card>

      <Card title="En çok kiralayanlar" note="Seçilen dönemde, onaylı kiralama sayısına göre.">
        {stats.top.length === 0 ? (
          <p className="text-sm text-chalk-2">Bu dönemde kiralama yok.</p>
        ) : (
          <ol className="space-y-2">
            {stats.top.map((t, i) => (
              <li key={t.name + i} className="grid grid-cols-[1.5rem_minmax(0,9rem)_1fr_auto] items-center gap-3 text-sm">
                <span className="text-right text-chalk-3">{i + 1}.</span>
                <span className="truncate font-semibold">{t.name}</span>
                <span className="h-2.5 rounded-full bg-pitch-800">
                  <span className="block h-full rounded-full" style={{ width: `${(t.n / topMax) * 100}%`, background: TURF }} />
                </span>
                <span className="tabular-nums text-chalk-2">{t.n}</span>
              </li>
            ))}
          </ol>
        )}
      </Card>
    </div>
  );
}
