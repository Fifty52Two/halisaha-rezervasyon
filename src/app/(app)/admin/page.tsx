import Link from "next/link";
import { redirect } from "next/navigation";
import { getAdminProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  fetchDay,
  fetchMember,
  fetchMemberBookings,
  fetchMembers,
  fetchMissingReceipts,
  fetchOverview,
  fetchPendingRequests,
  fetchRecentReceipts,
  fetchStats,
} from "@/lib/data/admin";
import { fetchSettings } from "@/lib/data/member";
import { formatPhone } from "@/lib/phone";
import { addDays, dateLong, dateWithYear, hoursUntil, isDateString, sessionRange, todayTR } from "@/lib/time";
import { uuidSchema } from "@/lib/validation";
import AdminSessionCard from "@/components/admin/AdminSessionCard";
import CloseDayButton from "@/components/admin/CloseDayButton";
import MemberDetail from "@/components/admin/MemberDetail";
import MissingReceiptRow from "@/components/admin/MissingReceiptRow";
import RequestCard from "@/components/admin/RequestCard";
import SettingsForm from "@/components/admin/SettingsForm";
import StatsView, { PERIODS, type PeriodId } from "@/components/admin/StatsView";
import PushToggle from "@/components/PushToggle";
import { RECEIPT_KEEP_DAYS } from "@/lib/receipts";
import ReceiptViewer from "@/components/receipt/ReceiptViewer";
import type { AdminOverview } from "@/types";

const TABS = [
  { id: "ozet", label: "Özet" },
  { id: "istekler", label: "İstekler" },
  { id: "seanslar", label: "Seanslar" },
  { id: "dekontlar", label: "Dekontlar" },
  { id: "istatistik", label: "İstatistik" },
  { id: "uyeler", label: "Üyeler" },
  { id: "ayarlar", label: "Ayarlar" },
] as const;
type TabId = (typeof TABS)[number]["id"];

type Search = { tab?: string; q?: string; uye?: string; gun?: string; donem?: string };

export default async function AdminPage({ searchParams }: { searchParams: Promise<Search> }) {
  const admin = await getAdminProfile();
  if (!admin) redirect("/");

  const sp = await searchParams;
  const tab: TabId = TABS.some((t) => t.id === sp.tab) ? (sp.tab as TabId) : "ozet";
  const overview = await fetchOverview(await createClient());
  const badge: Partial<Record<TabId, number>> = {
    istekler: overview.pendingRequests,
    dekontlar: overview.missingReceipts,
  };

  return (
    <div className="space-y-5">
      <h1 className="font-display text-3xl font-semibold">Yönetim</h1>
      <nav aria-label="Yönetim sekmeleri" className="flex gap-2 overflow-x-auto pb-1">
        {TABS.map((t) => {
          const count = badge[t.id] ?? 0;
          return (
            <Link
              key={t.id}
              href={`/admin?tab=${t.id}`}
              aria-current={tab === t.id ? "page" : undefined}
              className={`flex items-center gap-2 whitespace-nowrap rounded-xl px-4 py-2 font-bold ${
                tab === t.id ? "bg-turf text-turf-ink" : "bg-glass ring-1 ring-line hover:ring-turf"
              }`}
            >
              {t.label}
              {count > 0 && (
                <span
                  className={`min-w-[22px] rounded-full px-1.5 text-center text-xs leading-[22px] ${
                    tab === t.id ? "bg-turf-ink text-turf" : "bg-armband text-turf-ink"
                  }`}
                  aria-label={`${count} bekleyen`}
                >
                  {count}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      {tab === "ozet" && <Overview o={overview} />}
      {tab === "istekler" && <Requests />}
      {tab === "dekontlar" && <Receipts />}
      {tab === "uyeler" && <Members query={(sp.q ?? "").slice(0, 100)} memberId={sp.uye} adminId={admin.id} />}
      {tab === "seanslar" && <Sessions day={isDateString(sp.gun) ? sp.gun : todayTR()} />}
      {tab === "ayarlar" && <SettingsTab />}
      {tab === "istatistik" && <Stats period={PERIODS.some((x) => x.id === sp.donem) ? (sp.donem as PeriodId) : "bu-ay"} />}
    </div>
  );
}

function Overview({ o }: { o: AdminOverview }) {
  const stats = [
    { label: "Onay bekleyen istek", value: o.pendingRequests, href: "/admin?tab=istekler" },
    { label: "Dekontu eksik maç", value: o.missingReceipts, href: "/admin?tab=dekontlar" },
    { label: "Bugünkü rezervasyon", value: o.todayBookings },
    { label: "Bu haftaki rezervasyon", value: o.weekBookings },
    { label: "Yaklaşan rezervasyon", value: o.upcomingBookings },
    { label: "Kayıtlı kullanıcı", value: o.memberCount },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {stats.map((s) => {
        const body = (
          <>
            <p className={`font-display text-4xl font-bold leading-none ${s.href && s.value > 0 ? "text-armband" : ""}`}>{s.value}</p>
            <p className="mt-1 text-sm text-chalk-2">{s.label}</p>
          </>
        );
        return s.href ? (
          <Link key={s.label} href={s.href} className="rounded-2xl bg-glass p-4 ring-1 ring-line backdrop-blur-md hover:ring-turf">
            {body}
          </Link>
        ) : (
          <div key={s.label} className="rounded-2xl bg-glass p-4 ring-1 ring-line backdrop-blur-md">
            {body}
          </div>
        );
      })}
    </div>
  );
}

async function Requests() {
  const supabase = await createClient();
  const [requests, settings] = await Promise.all([fetchPendingRequests(supabase), fetchSettings(supabase)]);
  return (
    <div className="space-y-4">
      <section className="rounded-2xl bg-glass p-4 ring-1 ring-line backdrop-blur-md">
        <PushToggle description="Yeni saha isteği gelince bu cihaza bildirim gelsin." />
      </section>
      {settings.autoApprove && (
        <p className="rounded-2xl bg-glass p-4 text-sm text-chalk-2 ring-1 ring-line backdrop-blur-md">
          Otomatik onay açık: yeni istekler beklemeden onaylanıyor.{" "}
          <Link href="/admin?tab=ayarlar" className="font-bold text-turf hover:underline">
            Ayarlar
          </Link>
          ’dan kapatabilirsin.
        </p>
      )}
      {requests.length === 0 ? (
        <p className="rounded-2xl bg-glass p-5 text-chalk-2 ring-1 ring-line backdrop-blur-md">Bekleyen istek yok.</p>
      ) : (
        <div className="space-y-3">
          {requests.map((r) => (
            <RequestCard key={r.bookingId} request={r} />
          ))}
        </div>
      )}
    </div>
  );
}

async function Receipts() {
  const supabase = await createClient();
  const [missing, recent] = await Promise.all([fetchMissingReceipts(supabase), fetchRecentReceipts(supabase)]);
  const uploaded = (iso: string) =>
    new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(
      new Date(iso)
    );

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <div>
          <h2 className="font-display text-2xl font-semibold">Dekontu eksik maçlar</h2>
          <p className="text-sm text-chalk-2">
            Seansı biten, onaylı ve dekontu yüklenmemiş rezervasyonlar (son 60 gün). Kişiye telefon, WhatsApp ya da
            e-postayla ulaşabilir; dekontu onun adına da yükleyebilirsin.
          </p>
        </div>
        {missing.length === 0 ? (
          <p className="rounded-2xl bg-glass p-5 text-chalk-2 ring-1 ring-line backdrop-blur-md">Eksik dekont yok.</p>
        ) : (
          <ul className="divide-y divide-line rounded-2xl bg-glass ring-1 ring-line backdrop-blur-md">
            {missing.map((m) => (
              <MissingReceiptRow key={m.bookingId} item={m} />
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3">
        <div>
          <h2 className="font-display text-2xl font-semibold">Son yüklenen dekontlar</h2>
          <p className="text-sm text-chalk-2">
            Dosyalar maçtan {RECEIPT_KEEP_DAYS} gün sonra silinir. Saklamak istediğini öncesinde indir.
          </p>
        </div>
        {recent.length === 0 ? (
          <p className="text-chalk-2">Henüz dekont yüklenmedi.</p>
        ) : (
          <ul className="divide-y divide-line rounded-2xl bg-glass ring-1 ring-line backdrop-blur-md">
            {recent.map((r) => {
              const when = `${dateLong(r.date)}, ${sessionRange(r.time)}`;
              return (
                <li key={r.bookingId} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="font-bold">{r.name}</p>
                    <p className="text-sm">{when}</p>
                    <p className="text-xs text-chalk-2">
                      {r.mime === "application/pdf" ? "PDF" : "Resim"} · {Math.max(1, Math.round(r.sizeBytes / 1024))} KB ·{" "}
                      {uploaded(r.uploadedAt)}
                    </p>
                  </div>
                  <ReceiptViewer bookingId={r.bookingId} title={`${r.name} · ${when}`} />
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

async function Members({ query, memberId, adminId }: { query: string; memberId?: string; adminId: string }) {
  const supabase = await createClient();
  const backHref = `/admin?tab=uyeler${query ? `&q=${encodeURIComponent(query)}` : ""}`;

  let detail: React.ReactNode = null;
  if (memberId && uuidSchema.safeParse(memberId).success) {
    const [member, bookings] = await Promise.all([fetchMember(supabase, memberId), fetchMemberBookings(supabase, memberId)]);
    if (member) {
      detail = <MemberDetail member={member} bookings={bookings} isSelf={member.id === adminId} backHref={backHref} />;
    }
  }

  const members = await fetchMembers(supabase, query);

  return (
    <div className="space-y-4">
      {detail}
      <form method="get" action="/admin" className="flex gap-2">
        <input type="hidden" name="tab" value="uyeler" />
        <label htmlFor="q" className="sr-only">
          Üye ara
        </label>
        <input
          id="q"
          name="q"
          defaultValue={query}
          placeholder="İsim, e-posta veya telefon"
          className="flex-1 rounded-xl border border-line-strong bg-pitch-800 px-3 py-2.5 text-chalk focus:border-turf focus:outline-none"
        />
        <button type="submit" className="rounded-xl bg-turf px-4 font-bold text-turf-ink">
          Ara
        </button>
      </form>

      {members.length === 0 ? (
        <p className="text-chalk-2">Üye bulunamadı.</p>
      ) : (
        <ul className="divide-y divide-line rounded-2xl bg-glass backdrop-blur-md ring-1 ring-line">
          {members.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <Link
                  href={`/admin?tab=uyeler&uye=${m.id}${query ? `&q=${encodeURIComponent(query)}` : ""}`}
                  className="font-bold text-turf hover:underline"
                >
                  {m.name}
                </Link>
                {m.isAdmin && <span className="ml-2 text-xs font-bold text-turf">Admin</span>}
                <p className="truncate text-sm text-chalk-2">
                  {m.email}
                  {m.phone ? ` · ${formatPhone(m.phone)}` : ""}
                </p>
                <p className="text-sm text-chalk-2">Kayıt: {dateWithYear(m.createdAt.slice(0, 10))}</p>
              </div>
              <div className="text-right text-sm">
                <p className="font-bold">{m.activeBookings} yaklaşan</p>
                <p className="text-chalk-2">{m.totalBookings} toplam</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

async function Sessions({ day }: { day: string }) {
  const supabase = await createClient();
  const sessions = await fetchDay(supabase, day);
  const dayLink = (d: string) => `/admin?tab=seanslar&gun=${d}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Link href={dayLink(addDays(day, -1))} aria-label="Önceki gün" className="rounded-full bg-glass px-3 py-1 font-display text-2xl ring-1 ring-line">
            ‹
          </Link>
          <h2 className="font-display text-2xl font-semibold">{dateLong(day)}</h2>
          <Link href={dayLink(addDays(day, 1))} aria-label="Sonraki gün" className="rounded-full bg-glass px-3 py-1 font-display text-2xl ring-1 ring-line">
            ›
          </Link>
        </div>
        <form method="get" action="/admin" className="flex gap-2">
          <input type="hidden" name="tab" value="seanslar" />
          <label htmlFor="gun" className="sr-only">
            Tarih seç
          </label>
          <input key={day} id="gun" name="gun" type="date" defaultValue={day} className="rounded-xl border border-line-strong bg-pitch-800 px-2 py-1.5 text-chalk" />
          <button type="submit" className="rounded-xl bg-glass px-3 font-bold ring-1 ring-line">
            Git
          </button>
        </form>
      </div>

      {sessions.length === 0 ? (
        <p className="rounded-2xl bg-glass backdrop-blur-md p-5 text-chalk-2 ring-1 ring-line">Bu gün için seans yok.</p>
      ) : (
        <>
          <CloseDayButton date={day} />
          <div className="space-y-3">
            {sessions.map((s) => (
              <AdminSessionCard key={s.id} session={s} date={day} started={hoursUntil(s.startsAt) <= 0} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

async function SettingsTab() {
  const settings = await fetchSettings(await createClient());
  return <SettingsForm initial={settings} />;
}

/** Dönemin ilk ve son günü (Türkiye tarihi). */
function periodRange(period: PeriodId): { from: string; to: string } {
  const today = todayTR();
  const [y, m] = today.split("-").map(Number);
  const monthStart = (yy: number, mm: number) => {
    const d = new Date(Date.UTC(yy, mm - 1, 1));
    return d.toISOString().slice(0, 10);
  };
  const thisMonth = monthStart(y, m);
  const nextMonth = monthStart(y, m + 1);
  switch (period) {
    case "gecen-ay":
      return { from: monthStart(y, m - 1), to: addDays(thisMonth, -1) };
    case "son-3-ay":
      return { from: monthStart(y, m - 2), to: addDays(nextMonth, -1) };
    case "bu-yil":
      return { from: `${y}-01-01`, to: `${y}-12-31` };
    default:
      return { from: thisMonth, to: addDays(nextMonth, -1) };
  }
}

async function Stats({ period }: { period: PeriodId }) {
  const supabase = await createClient();
  const { from, to } = periodRange(period);
  const [stats, settings] = await Promise.all([fetchStats(supabase, from, to), fetchSettings(supabase)]);
  return <StatsView stats={stats} settings={settings} period={period} rangeLabel={`${dateWithYear(from)} – ${dateWithYear(to)}`} />;
}
