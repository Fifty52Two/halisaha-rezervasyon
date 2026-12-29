"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { saveLineup } from "@/lib/actions/lineup";
import {
  changeFormation,
  defaultLineup,
  formationsFor,
  shareText,
  shuffledLineup,
  TEAM_NAMES,
  type Lineup,
} from "@/lib/lineup";
import { Button, Notice } from "@/components/ui";
import SahaKatmani, { usePortrait } from "./SahaKatmani";
import type { Player } from "@/types";

// 3B masa (three.js) yalnızca langırt görünümü açılınca iner; sunucuda çizilmez.
const FoosballTable = dynamic(() => import("./FoosballTable"), {
  ssr: false,
  loading: () => <div className="min-h-[60vh]" aria-busy="true" />,
});

type Selection = { kind: "slot"; team: 0 | 1; index: number } | { kind: "bench"; seat: number } | null;

type View = "foosball" | "pitch";
const VIEWS: { id: View; label: string }[] = [
  { id: "foosball", label: "Langırt" },
  { id: "pitch", label: "Saha" },
];
const TEAM_IMAGES = ["/oyuncu-yelekli.webp", "/oyuncu-yeleksiz.webp"] as const;
const VIEW_KEY = "gtu-dizilis-gorunum";

/**
 * Diziliş düzenleyici. İki görünüm:
 * - Langırt: masa solda, takımlar/yedek/eylemler sağda.
 * - Saha: oyuncular sayfanın arka planındaki sahanın üstünde (SahaKatmani); bütün kontroller
 *   ekranın altındaki küçük çubukta, ayrıntılar "Takımlar" panelinde. Arka plan bu modda netleşir
 *   (body.saha-modu, globals.css).
 */
export default function LineupEditor({
  bookingId,
  title,
  players,
  initial,
}: {
  bookingId: string;
  title: string;
  players: Player[];
  initial: Lineup;
}) {
  const [lineup, setLineup] = useState<Lineup>(initial);
  const [selected, setSelected] = useState<Selection>(null);
  const [dirty, setDirty] = useState(false);
  const [view, setView] = useState<View>("foosball");
  const [panelOpen, setPanelOpen] = useState(false);
  const [dockHeight, setDockHeight] = useState(140);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const dock = useRef<HTMLDivElement>(null);
  const portrait = usePortrait();

  const names = useMemo(() => new Map(players.map((p) => [p.seat, p.fullName])), [players]);
  const seats = useMemo(() => players.map((p) => p.seat), [players]);
  const placed = new Set(lineup.teams.flatMap((t) => t.slots).filter((s): s is number => s !== null));
  const bench = seats.filter((s) => !placed.has(s));

  // Seçilen görünüm bu tarayıcıda hatırlanır (sadece kolaylık; depolama kapalıysa varsayılan langırt).
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(VIEW_KEY);
      if (saved === "pitch" || saved === "foosball") setView(saved);
    } catch {
      // yok say
    }
  }, []);

  function chooseView(v: View) {
    setView(v);
    setPanelOpen(false);
    try {
      window.localStorage.setItem(VIEW_KEY, v);
    } catch {
      // yok say
    }
  }

  // Saha modunda arka plan netleşir, sayfa başlığı gizlenir (globals.css: body.saha-modu).
  useEffect(() => {
    if (view !== "pitch") return;
    document.body.classList.add("saha-modu");
    window.scrollTo({ top: 0 });
    return () => document.body.classList.remove("saha-modu");
  }, [view]);

  // Alttaki çubuğun yüksekliği: oyuncular onun altında kalmasın.
  useEffect(() => {
    const el = dock.current;
    if (view !== "pitch" || !el) return;
    const measure = () => setDockHeight(window.innerHeight - el.getBoundingClientRect().top);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [view]);

  // Kaydedilmemiş değişiklik varken sayfadan çıkılırsa uyar.
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  function update(next: Lineup) {
    setLineup(next);
    setDirty(true);
    setResult(null);
  }

  function setSlot(l: Lineup, team: 0 | 1, index: number, seat: number | null): Lineup {
    const teams = l.teams.map((t, ti) =>
      ti === team ? { ...t, slots: t.slots.map((s, si) => (si === index ? seat : s)) } : t
    ) as Lineup["teams"];
    return { ...l, teams };
  }

  function onSlot(team: 0 | 1, index: number) {
    const current = lineup.teams[team].slots[index];
    if (selected?.kind === "bench") {
      // Yedekteki oyuncuyu yerleştir; pozisyondaki oyuncu yedeğe geçer.
      update(setSlot(lineup, team, index, selected.seat));
      setSelected(null);
    } else if (selected?.kind === "slot") {
      if (selected.team === team && selected.index === index) {
        setSelected(null);
        return;
      }
      // İki pozisyonu değiştir (takımlar arası da olabilir).
      const other = lineup.teams[selected.team].slots[selected.index];
      update(setSlot(setSlot(lineup, team, index, other), selected.team, selected.index, current));
      setSelected(null);
    } else if (current !== null) {
      setSelected({ kind: "slot", team, index });
    }
  }

  function toBench() {
    if (selected?.kind !== "slot") return;
    update(setSlot(lineup, selected.team, selected.index, null));
    setSelected(null);
  }

  function onSave() {
    startTransition(async () => {
      const r = await saveLineup({ bookingId, lineup });
      setResult(r.ok ? { ok: true, text: r.message ?? "Kaydedildi." } : { ok: false, text: r.error });
      if (r.ok) setDirty(false);
    });
  }

  async function onCopy() {
    const text = shareText(lineup, names, `GTU Halısaha · ${title}`);
    try {
      await navigator.clipboard.writeText(text);
      setCopied("Kopyalandı. WhatsApp grubuna yapıştırabilirsin.");
    } catch {
      // Pano izni yoksa metni göster; kullanıcı elle kopyalar.
      setCopied(text);
    }
  }

  const selectedSeat =
    selected?.kind === "bench"
      ? selected.seat
      : selected?.kind === "slot"
        ? lineup.teams[selected.team].slots[selected.index]
        : null;
  const picked = selected?.kind === "slot" ? { team: selected.team, index: selected.index } : null;
  const teamSizes = lineup.teams.map((t) => t.slots.length);
  const sideLabel = (ti: number) =>
    view === "pitch" && !portrait ? (ti === 0 ? "Soldaki kale" : "Sağdaki kale") : ti === 0 ? "Alttaki kale" : "Üstteki kale";

  // ---------- Ortak parçalar ----------

  const viewToggle = (
    <div role="radiogroup" aria-label="Görünüm" className="flex w-fit gap-1 rounded-xl bg-pitch-900/80 p-1 ring-1 ring-line">
      {VIEWS.map((v) => {
        const active = view === v.id;
        return (
          <button
            key={v.id}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => chooseView(v.id)}
            className={`rounded-lg px-2.5 py-1.5 text-sm font-bold transition-colors sm:px-3.5 ${
              active ? "bg-turf text-turf-ink" : "text-chalk-2 hover:text-chalk"
            }`}
          >
            {v.label}
          </button>
        );
      })}
    </div>
  );

  const selectionBar = selected ? (
    <>
      <span className="min-w-0 text-sm">
        <span className="font-bold text-armband">{selectedSeat !== null ? names.get(selectedSeat) : ""}</span> seçili.{" "}
        {selected.kind === "bench" ? "Yerleştirmek için bir oyuncuya dokun." : "Yer değiştireceği oyuncuya dokun."}
      </span>
      <div className="flex shrink-0 gap-2">
        {selected.kind === "slot" && (
          <Button small variant="secondary" onClick={toBench}>
            Yedeğe al
          </Button>
        )}
        <Button small variant="quiet" onClick={() => setSelected(null)}>
          Vazgeç
        </Button>
      </div>
    </>
  ) : null;

  const teamCards = lineup.teams.map((team, ti) => {
    const options = formationsFor(team.slots.length - 1);
    const count = team.slots.filter((s) => s !== null).length;
    return (
      <section key={ti} className="rounded-2xl bg-glass p-4 ring-1 ring-line backdrop-blur-md">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <Image src={TEAM_IMAGES[ti]} alt="" width={30} height={60} unoptimized className="shrink-0" />
            <div className="min-w-0">
              <h2 className="font-bold leading-tight">{TEAM_NAMES[ti]}</h2>
              <p className="text-xs text-chalk-2">
                {sideLabel(ti)} · {count}/{teamSizes[ti]} oyuncu
              </p>
            </div>
          </div>
          <label className="sr-only" htmlFor={`formation-${ti}`}>
            {TEAM_NAMES[ti]} formasyonu
          </label>
          <select
            id={`formation-${ti}`}
            value={team.formation}
            onChange={(e) => {
              const teams = [...lineup.teams] as Lineup["teams"];
              teams[ti] = changeFormation(team, e.target.value);
              update({ ...lineup, teams });
            }}
            className="rounded-lg border border-line-strong bg-pitch-800 px-3 py-1.5 font-display text-lg font-semibold text-chalk"
          >
            {options.includes(team.formation) ? null : <option value={team.formation}>{team.formation}</option>}
            {options.map((fm) => (
              <option key={fm} value={fm}>
                {fm}
              </option>
            ))}
          </select>
        </div>
      </section>
    );
  });

  const benchSection = (
    <section className="rounded-2xl bg-glass p-4 ring-1 ring-line backdrop-blur-md">
      <h2 className="mb-2 font-bold">
        Yedek {bench.length > 0 && <span className="font-normal text-chalk-2">({bench.length})</span>}
      </h2>
      {bench.length === 0 ? (
        <p className="text-sm text-chalk-2">Herkes sahada.</p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {bench.map((s) => {
            const isSelected = selected?.kind === "bench" && selected.seat === s;
            return (
              <li key={s}>
                <button
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => {
                    setSelected(isSelected ? null : { kind: "bench", seat: s });
                    if (view === "pitch") setPanelOpen(false);
                  }}
                  className={`rounded-full px-3 py-1.5 text-sm font-semibold ring-1 ${
                    isSelected ? "bg-armband text-turf-ink ring-armband" : "bg-pitch-700 ring-line hover:ring-turf"
                  }`}
                >
                  {names.get(s)}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );

  const saveButton = (
    <Button onClick={onSave} disabled={pending || !dirty} className="w-full">
      {pending ? "Kaydediliyor…" : dirty ? "Dizilişi kaydet" : "Kaydedildi"}
    </Button>
  );
  // Saha modundaki alt çubuk için kısa hâli (telefonda tek satıra sığsın).
  const compactSave = (
    <Button small onClick={onSave} disabled={pending || !dirty} className="h-9 w-full whitespace-nowrap">
      {pending ? "…" : dirty ? "Kaydet" : "Kaydedildi"}
    </Button>
  );

  const secondaryActions = (
    <>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="secondary" onClick={onCopy}>
          WhatsApp’a kopyala
        </Button>
        <Button
          variant="secondary"
          onClick={() => {
            update(shuffledLineup(seats));
            setSelected(null);
          }}
        >
          Rastgele dağıt
        </Button>
      </div>
      <div className="text-right">
        <Button
          small
          variant="quiet"
          onClick={() => {
            update(defaultLineup(seats));
            setSelected(null);
          }}
        >
          Baştan diz
        </Button>
      </div>
    </>
  );

  const copiedNotice = (
    <>
      {copied && (
        <div className="space-y-2">
          {copied.startsWith("Kopyalandı") ? (
            <Notice tone="success">{copied}</Notice>
          ) : (
            <>
              <Notice tone="info">Otomatik kopyalanamadı; metni seçip kopyala.</Notice>
              <textarea
                readOnly
                rows={10}
                value={copied}
                className="w-full rounded-xl border border-line-strong bg-pitch-800 p-3 text-sm text-chalk"
                onFocus={(e) => e.currentTarget.select()}
              />
            </>
          )}
        </div>
      )}
    </>
  );

  // ---------- Saha modu ----------

  if (view === "pitch") {
    return (
      <>
        <SahaKatmani
          lineup={lineup}
          names={names}
          picked={picked}
          hasSelection={selected !== null}
          onSlot={onSlot}
          bottomInset={dockHeight}
        />
        <div ref={dock} className="saha-dock">
          {panelOpen && (
            <div className="saha-panel space-y-3" role="region" aria-label="Takımlar ve yedekler">
              <div className="flex items-baseline justify-between gap-2 px-1">
                <p className="text-sm text-chalk-2">{title}</p>
                <Link href="/reservations" className="text-sm font-bold text-turf hover:underline">
                  ‹ Rezervasyonlarım
                </Link>
              </div>
              {teamCards}
              {benchSection}
              {secondaryActions}
              {copiedNotice}
            </div>
          )}
          {result && <Notice tone={result.ok ? "success" : "error"}>{result.text}</Notice>}
          {/* Seçim yapılınca düğmelerin yerini seçim satırı alır: çubuğun boyu, dolayısıyla oyuncuların yeri oynamaz. */}
          {selectionBar && <div className="flex min-h-9 items-center justify-between gap-2 px-1">{selectionBar}</div>}
          <div className={selectionBar ? "hidden" : "grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2"}>
            {viewToggle}
            {compactSave}
            <Button
              variant="secondary"
              aria-expanded={panelOpen}
              small
              onClick={() => setPanelOpen((o) => !o)}
              className="relative h-9 whitespace-nowrap"
            >
              Takımlar
              {bench.length > 0 && (
                <span className="absolute -right-1.5 -top-1.5 min-w-[20px] rounded-full bg-armband px-1 text-center text-xs leading-5 text-turf-ink">
                  {bench.length}
                </span>
              )}
            </Button>
          </div>
        </div>
      </>
    );
  }

  // ---------- Langırt modu ----------

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
      {/* Sol: görünüm seçici, masa ve seçim şeridi. Arkasında panel yok; masa doğrudan sayfanın üstünde. */}
      <div className="space-y-3">
        <div className="mx-auto w-fit">{viewToggle}</div>
        <div className="px-1 sm:px-4">
          <FoosballTable lineup={lineup} names={names} picked={picked} onSlot={onSlot} />
        </div>
        {selectionBar && (
          <div className="fb-secim flex flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-3">{selectionBar}</div>
        )}
      </div>

      {/* Sağ: takımlar, yedekler, eylemler */}
      <div className="space-y-4">
        {teamCards}
        {benchSection}
        {result && <Notice tone={result.ok ? "success" : "error"}>{result.text}</Notice>}
        <div className="space-y-2">
          {saveButton}
          {secondaryActions}
        </div>
        {copiedNotice}
      </div>
    </div>
  );
}
