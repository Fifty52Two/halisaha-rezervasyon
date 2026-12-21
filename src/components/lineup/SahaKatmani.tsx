"use client";

import { useEffect, useRef, useState } from "react";
import { rows, slotPositions, TEAM_NAMES, type Lineup, type TeamLineup } from "@/lib/lineup";

/**
 * Saha modu: oyuncular sayfanın arka planındaki saha fotoğrafının üstüne, çizgilerine göre dizilir.
 * Arka plan `background-size: cover` ile çizildiği için fotoğraftaki bir noktanın ekrandaki yeri
 * hesaplanabilir. Fotoğraflardaki çizgi konumları piksel olarak ölçüldü:
 *   - Yatay (bg-pitch.jpg, 1920×1257): kale çizgileri x=34 ve x=1870, yan çizgiler y=35 ve y=1210.
 *   - Dikey (bg-pitch-portrait.jpg, 1080×1649): yan çizgiler x=30 ve x=1040, kale çizgileri y=40 ve y=1620.
 * Ekran dikeyse (globals.css'teki `orientation: portrait` ile aynı kural) dikey fotoğraf kullanılır.
 * Takım 0 (Yelekliler) yatayda soldaki, dikeyde alttaki kaleyi savunur. Her takım kendi yarısında kalır.
 * Üstteki menü ve alttaki kontrol çubuğu sahayı kapatıyorsa diziliş aradaki alana sıkıştırılır.
 */
const PHOTO = {
  landscape: { w: 1920, h: 1257, goalLeft: 34, goalRight: 1870, side0: 35, side1: 1210 },
  portrait: { w: 1080, h: 1649, side0: 30, side1: 1040, goalTop: 40, goalBottom: 1620 },
};

/** Sahadaki yer: along 0 = üst/sağ kale (takım 1), 1 = alt/sol kale (takım 0); across 0..1 enine. */
function spots(team: TeamLineup, teamIndex: 0 | 1): { along: number; across: number }[] {
  const r = rows(team.formation);
  const out = [{ across: 0.5, along: 0.93 }];
  r.forEach((count, ri) => {
    // Geriden ileriye: defans 0.80'de, en öndeki sıra orta çizginin biraz gerisinde (0.60).
    const along = r.length === 1 ? 0.7 : 0.8 - (ri * 0.2) / (r.length - 1);
    for (let k = 0; k < count; k++) out.push({ across: (k + 1) / (count + 1), along });
  });
  return teamIndex === 0 ? out : out.map((p) => ({ across: 1 - p.across, along: 1 - p.along }));
}

/** Etikete sığan isim: "Ad S." sığmazsa sadece ad, o da sığmazsa kısaltılmış ad. */
function fitName(full: string, maxChars: number): string {
  const parts = full.trim().split(/\s+/);
  const cap = (w: string) => w.charAt(0).toLocaleUpperCase("tr-TR") + w.slice(1);
  const first = cap(parts[0] ?? "");
  if (parts.length > 1) {
    const withInitial = `${first} ${parts[parts.length - 1].charAt(0).toLocaleUpperCase("tr-TR")}.`;
    if (withInitial.length <= maxChars) return withInitial;
  }
  return first.length <= maxChars ? first : `${first.slice(0, Math.max(1, maxChars - 1))}…`;
}

const SHIRT = "M13,4 L7,6.5 L1.5,12.5 L6.5,18 L10,15.5 L10,36 L30,36 L30,15.5 L33.5,18 L38.5,12.5 L33,6.5 L27,4 Q20,9.5 13,4 Z";
const COLORS = [
  { body: "#A9C964", shade: "#86A54A", edge: "#2F4420" }, // Yelekliler
  { body: "#E4E8DE", shade: "#BBC2B4", edge: "#4E5749" }, // Yeleksizler
] as const;

function Shirt({ team, captain, empty }: { team: 0 | 1; captain: boolean; empty: boolean }) {
  const c = COLORS[team];
  if (empty) {
    return (
      <svg viewBox="0 0 40 40" className="pv-shirt" aria-hidden="true">
        <path d={SHIRT} fill="rgba(14,23,18,0.45)" stroke="#E4E8DE" strokeOpacity="0.85" strokeWidth="1.6" strokeDasharray="3 2.6" strokeLinejoin="round" />
        <path d="M15.5,23 H24.5 M20,18.5 V27.5" stroke="#E4E8DE" strokeWidth="2" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 40 40" className="pv-shirt" aria-hidden="true">
      <path d={SHIRT} fill={c.body} stroke={c.edge} strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M20,8.5 Q24,8 27,4 L33,6.5 L38.5,12.5 L33.5,18 L30,15.5 L30,36 L20,36 Z" fill={c.shade} opacity="0.55" />
      <path d="M13,4 Q20,9.5 27,4" fill="none" stroke={c.edge} strokeWidth="1.4" />
      {captain && (
        <rect x="3.6" y="11.2" width="5.4" height="3.6" rx="0.8" fill="#CDAA5E" stroke="#6E5626" strokeWidth="0.6" transform="rotate(-42 6.3 13)" />
      )}
    </svg>
  );
}

/** Ekran yönü: dikeyse true (CSS'teki `orientation: portrait` = yükseklik ≥ genişlik). */
export function usePortrait(): boolean {
  const [portrait, setPortrait] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(orientation: portrait)");
    const update = () => setPortrait(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return portrait;
}

/** Bir aralığı gerekirse güvenli bölgeye sıkıştırır (sıra ve oranlar korunur). */
function fit(values: number[], min: number, max: number): (v: number) => number {
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  if (lo >= min && hi <= max) return (v) => v;
  if (hi - lo <= max - min) {
    const shift = lo < min ? min - lo : max - hi;
    return (v) => v + shift;
  }
  return (v) => min + ((v - lo) / (hi - lo)) * (max - min);
}

export default function SahaKatmani({
  lineup,
  names,
  picked,
  hasSelection,
  onSlot,
  bottomInset,
}: {
  lineup: Lineup;
  names: Map<number, string>;
  picked: { team: 0 | 1; index: number } | null;
  hasSelection: boolean;
  onSlot: (team: 0 | 1, index: number) => void;
  /** Alttaki kontrol çubuğunun ekranın altından yüksekliği (px). */
  bottomInset: number;
}) {
  const layer = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ w: number; h: number; top: number } | null>(null);
  const portrait = usePortrait();

  useEffect(() => {
    const el = layer.current;
    if (!el) return;
    const measure = () => {
      const header = document.querySelector("header");
      setBox({ w: el.clientWidth, h: el.clientHeight, top: header ? header.getBoundingClientRect().bottom : 0 });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  const roles = [slotPositions(lineup.teams[0], 0), slotPositions(lineup.teams[1], 1)];

  let placed: { team: 0 | 1; si: number; seat: number | null; x: number; y: number; maxChars: number }[] = [];
  if (box) {
    const { w: W, h: H } = box;
    const photo = portrait ? PHOTO.portrait : PHOTO.landscape;
    const s = Math.max(W / photo.w, H / photo.h);
    const ox = (W - photo.w * s) / 2;
    const oy = (H - photo.h * s) / 2;
    const toScreen = (along: number, across: number) => {
      if (portrait) {
        const p = PHOTO.portrait;
        return { x: ox + (p.side0 + across * (p.side1 - p.side0)) * s, y: oy + (p.goalTop + along * (p.goalBottom - p.goalTop)) * s };
      }
      const p = PHOTO.landscape;
      return { x: ox + (p.goalLeft + (1 - along) * (p.goalRight - p.goalLeft)) * s, y: oy + (p.side0 + across * (p.side1 - p.side0)) * s };
    };

    placed = lineup.teams.flatMap((team, ti) => {
      const widest = Math.max(1, ...rows(team.formation));
      const maxChars = widest >= 4 ? 7 : widest === 3 ? 10 : 12;
      return spots(team, ti as 0 | 1).map((p, si) => ({
        team: ti as 0 | 1,
        si,
        seat: team.slots[si] ?? null,
        maxChars: si === 0 ? 12 : maxChars,
        ...toScreen(p.along, p.across),
      }));
    });

    // Güvenli bölge: formanın yarısı + isim için pay bırakılır.
    const half = Math.min(42, Math.max(30, W * 0.085)) / 2;
    const fx = fit(placed.map((p) => p.x), 44, W - 44);
    const fy = fit(placed.map((p) => p.y), box.top + half + 6, H - bottomInset - half - 26);
    placed = placed.map((p) => ({ ...p, x: fx(p.x), y: fy(p.y) }));
  }

  return (
    <div ref={layer} className="saha-katman" role="group" aria-label="Diziliş: saha">
      {placed.map((p) => {
        const name = p.seat !== null ? names.get(p.seat) : undefined;
        const isPicked = picked?.team === p.team && picked.index === p.si;
        const label = name ? fitName(name, p.maxChars) : "";
        return (
          <button
            key={`${p.team}-${p.si}`}
            type="button"
            className={`pv-man${isPicked ? " is-picked" : ""}${!isPicked && hasSelection ? " is-target" : ""}`}
            style={{ left: `${p.x.toFixed(1)}px`, top: `${p.y.toFixed(1)}px` }}
            aria-pressed={isPicked}
            aria-label={`${TEAM_NAMES[p.team]}, ${roles[p.team][p.si]?.role ?? ""}: ${name ?? "boş"}`}
            onClick={() => onSlot(p.team, p.si)}
          >
            <Shirt team={p.team} captain={p.seat === 1} empty={!name} />
            {label && <span className="pv-name">{label}</span>}
          </button>
        );
      })}
    </div>
  );
}
