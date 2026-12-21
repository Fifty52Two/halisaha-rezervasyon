"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { rows, slotPositions, TEAM_NAMES, type Lineup, type TeamLineup } from "@/lib/lineup";

/**
 * Langırt masası: baştan sona hesaplanmış bir SVG çizimi.
 *
 * Kamera masanın yakın ucunun arkasında, yukarıda ve tam ortada; perspektif izdüşüm kullanılır:
 * uzak taraf daralır, yakındaki figürler büyür (gerçek bir masaya bakar gibi).
 * Dünya koordinatı: x masanın eni (0..W), y boyu (0 = uzak kale, L = yakın kale), z yukarı.
 * Formasyon çubuklara dönüşür: kaleci çubuğu + her formasyon satırı bir çubuk (2-3-1 → 1, 2, 3, 1).
 * Takımların çubukları gerçek langırttaki gibi iç içe geçer. Takım 0 (Yelekliler) yakın kaleyi savunur
 * ve çubuklarını sağdan tutar; takım 1 (Yeleksizler) uzak kaleyi savunur ve soldan tutar.
 * Çubuklar kolundan (ya da kendisinden) sürüklenerek sağa sola kayar; figürler duvara kadar gider, kaleci kale
 * ağzı çevresinde kalır, kayan figür topa çarparsa iter. Çubuğa dokununca bir tur döner; önündeki top vurulur ve kayar,
 * duvarlardan seker, kaleye girerse "GOL!" yazar ve ortaya döner. Topa dokununca rastgele yuvarlanır;
 * tutup sürükleyerek istenen yere konur, savurarak bırakılırsa o yöne gider.
 */

// ---- Masa ölçüleri (dünya birimi) ----
const W = 320; // saha eni
const L = 690; // saha boyu
const T = 16; // duvar kalınlığı
const HW = 64; // duvar yüksekliği
const HR = 58; // çubuk yüksekliği (figürün göğsü)
const DEPTH = 46; // kasanın sahanın altında kalan kısmı
const END_MARGIN = 62; // kaleci çubuğunun kale duvarına uzaklığı
const HANDLE = 52; // kolun duvardan taşması
const STUB = 8; // kol olmayan uçtaki taşma (çubuk en içe itilmişken)
const ROD_MARGIN = 20; // en dıştaki figürün merkezinin yan duvara en çok yaklaşabildiği mesafe
const GOALIE_TRAVEL = 72; // kaleci çubuğu (tek figür) kale ağzının biraz dışına kadar kayar
const BALL_R = 11;
const FOOT_R = 9; // figürün ayağının topa çarpan yarıçapı

// ---- Kamera (perspektif) ----
type V3 = [number, number, number];
type P2 = [number, number];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => {
  const n = Math.hypot(a[0], a[1], a[2]);
  return [a[0] / n, a[1] / n, a[2] / n];
};

const CAM: V3 = [W / 2, L + 330, 940];
const TARGET: V3 = [W / 2, L * 0.47, 0];
const FWD = norm(sub(TARGET, CAM));
const RIGHT = norm(cross([0, 0, 1], FWD));
const UP = cross(FWD, RIGHT);
const DIST = Math.hypot(...sub(TARGET, CAM));

function project(x: number, y: number, z: number): P2 {
  const d = sub([x, y, z], CAM);
  const zc = dot(d, FWD);
  return [(DIST * dot(d, RIGHT)) / zc, (-DIST * dot(d, UP)) / zc];
}
/** Çizimdeki bir noktayı, kameradan geçen ışını z = h düzlemiyle keserek masadaki yere çevirir. */
function unproject(sx: number, sy: number, h: number): { x: number; y: number } {
  const d: V3 = [
    FWD[0] * DIST + RIGHT[0] * sx - UP[0] * sy,
    FWD[1] * DIST + RIGHT[1] * sx - UP[1] * sy,
    FWD[2] * DIST + RIGHT[2] * sx - UP[2] * sy,
  ];
  const t = (h - CAM[2]) / d[2];
  return { x: CAM[0] + t * d[0], y: CAM[1] + t * d[1] };
}
/** Çizimdeki bir noktadan geçen ışının y = sabit (çubuğun durduğu dikey düzlem) ile kesiştiği x. */
function unprojectOnY(sx: number, sy: number, y: number): number {
  const d: V3 = [
    FWD[0] * DIST + RIGHT[0] * sx - UP[0] * sy,
    FWD[1] * DIST + RIGHT[1] * sx - UP[1] * sy,
    FWD[2] * DIST + RIGHT[2] * sx - UP[2] * sy,
  ];
  return CAM[0] + ((y - CAM[1]) / d[1]) * d[0];
}

/** Çubuk üzerindeki figürlerin ortadaki (kaydırılmamış) x konumları. */
function rodXs(count: number): number[] {
  return Array.from({ length: count }, (_, j) => ((j + 1) * W) / (count + 1));
}
/** Çubuğun kayabileceği en çok mesafe (iki yöne eşit): figür duvara, kaleci kale kenarına kadar. */
function rodTravel(count: number): number {
  if (count <= 1) return GOALIE_TRAVEL;
  return W - ROD_MARGIN - rodXs(count)[count - 1];
}

/** O noktadaki ölçek: masanın ortasında ~1, yakında büyük, uzakta küçük. */
function scaleAt(x: number, y: number, z: number): number {
  return DIST / dot(sub([x, y, z], CAM), FWD);
}

// Çizimin kapladığı alan (viewBox): tüm uç noktalardan hesaplanır.
const EXTREMES: P2[] = [
  project(-T - HANDLE - 8, 0, HR),
  project(-T - HANDLE - 8, L, HR),
  project(W + T + HANDLE + 8, 0, HR),
  project(W + T + HANDLE + 8, L, HR),
  project(-T, -T, HW),
  project(W + T, -T, HW),
  project(-T, L + T, -DEPTH),
  project(W + T, L + T, -DEPTH),
];
const MIN_X = Math.min(...EXTREMES.map((p) => p[0])) - 6;
const MAX_X = Math.max(...EXTREMES.map((p) => p[0])) + 6;
const MIN_Y = Math.min(...EXTREMES.map((p) => p[1])) - 40; // uzak kalecinin ismi için pay
const MAX_Y = Math.max(...EXTREMES.map((p) => p[1])) + 22;
const VIEW = `${MIN_X.toFixed(1)} ${MIN_Y.toFixed(1)} ${(MAX_X - MIN_X).toFixed(1)} ${(MAX_Y - MIN_Y).toFixed(1)}`;

const f = (n: number) => n.toFixed(1);
const pts = (list: V3[]) => list.map(([x, y, z]) => project(x, y, z).map(f).join(",")).join(" ");

// ---- Renkler ----
const C = {
  rim: "#7B5536",
  rimEdge: "#9A6E44",
  faceFront: "#563A24",
  innerFar: "#62432A",
  innerSide: "#573B24",
  innerSideLit: "#6A4A2E",
  field: "#3D6A39",
  stripe: "#46753F",
  line: "rgba(230,233,223,0.62)",
  rod: "#C9CDD0",
  rodDark: "#6F757A",
  handle: "#1B1B1A",
  handleHi: "#3A3A37",
  ink: "#0E1712",
};

const TEAM = [
  { body: "#A9C964", shade: "#86A54A", edge: "#2F4420" }, // Yelekliler: çim yeşili
  { body: "#E4E8DE", shade: "#BBC2B4", edge: "#4E5749" }, // Yeleksizler: kireç
] as const;

type Rod = { team: 0 | 1; depth: number };

function rodSlots(team: TeamLineup): number[][] {
  const out: number[][] = [[0]];
  let i = 1;
  for (const count of rows(team.formation)) {
    out.push(Array.from({ length: count }, (_, k) => i + k));
    i += count;
  }
  return out;
}

/** Uzaktan yakına çubuk sırası: B kaleci, B defans, A forvet, B orta, A orta, B forvet, A defans, A kaleci. */
function rodOrder(depthA: number, depthB: number): Rod[] {
  const order: Rod[] = [{ team: 1, depth: 0 }];
  if (depthB >= 1) order.push({ team: 1, depth: 1 });
  const aSeq = Array.from({ length: depthA }, (_, k) => depthA - k);
  const bSeq = Array.from({ length: Math.max(0, depthB - 1) }, (_, k) => k + 2);
  while (aSeq.length || bSeq.length) {
    const a = aSeq.shift();
    if (a !== undefined) order.push({ team: 0, depth: a });
    const b = bSeq.shift();
    if (b !== undefined) order.push({ team: 1, depth: b });
  }
  order.push({ team: 0, depth: 0 });
  return order;
}

const ROW_NAMES = ["kaleci", "defans", "orta saha", "ofansif orta saha", "forvet"];
function rodName(team: TeamLineup, depth: number): string {
  if (depth === 0) return "kaleci";
  const count = rows(team.formation).length;
  if (depth === count) return "forvet";
  return ROW_NAMES[Math.min(depth, 3)] ?? "orta saha";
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

// ---- Langırt adamı (çubuğun geçtiği nokta = 0,0; ekran birimi) ----
const BODY = "M-10,2 Q-10,-2.5 -6,-2.5 L6,-2.5 Q10,-2.5 10,2 L8.6,12.5 L6.2,21 L-6.2,21 L-8.6,12.5 Z";
const BODY_SHADE = "M1.5,-2.5 L6,-2.5 Q10,-2.5 10,2 L8.6,12.5 L6.2,21 L1.5,21 Z";

function ManShape({ team, captain }: { team: 0 | 1; captain: boolean }) {
  const c = TEAM[team];
  return (
    <>
      <path d={BODY} fill={c.body} stroke={c.edge} strokeWidth="1.3" strokeLinejoin="round" />
      <path d={BODY_SHADE} fill={c.shade} />
      <rect x="-7.2" y="20" width="14.4" height="5.4" rx="2" fill="#1C1F1A" />
      <circle cx="0" cy="-8.5" r="6.8" fill={c.body} stroke={c.edge} strokeWidth="1.3" />
      <path d="M1.2,-15.2 A6.8,6.8 0 0 1 1.2,-1.8 Z" fill={c.shade} />
      <circle cx="-2.3" cy="-10.8" r="1.7" fill="#FFFFFF" opacity="0.4" />
      <circle cx="0" cy="3.2" r="2" fill="#8E949A" stroke="#4E5458" strokeWidth="0.8" />
      {captain && (
        <rect x="-10.4" y="3.6" width="3.4" height="4" rx="0.8" fill="#CDAA5E" stroke="#6E5626" strokeWidth="0.6" />
      )}
    </>
  );
}

function EmptyShape() {
  const dashed = {
    fill: "rgba(14,23,18,0.28)",
    stroke: "#E4E8DE",
    strokeOpacity: 0.7,
    strokeWidth: 1.4,
    strokeDasharray: "3 2.6",
  };
  return (
    <>
      <path d={BODY} {...dashed} />
      <circle cx="0" cy="-8.5" r="6.8" {...dashed} />
      <path d="M-4,9 H4 M0,5 V13" stroke="#E4E8DE" strokeOpacity="0.85" strokeWidth="1.8" strokeLinecap="round" />
    </>
  );
}

/** Takım kartlarında kullanılan küçük figür. */
export function FoosMan({ team, className }: { team: 0 | 1; className?: string }) {
  return (
    <svg viewBox="-13 -17 26 44" width="22" height="37" className={className} aria-hidden="true">
      <ManShape team={team} captain={false} />
    </svg>
  );
}

/** Top: beyaz, siyah beşgenli, üstten ışıklı. */
function Ball({ at, s }: { at: P2; s: number }) {
  const r = BALL_R * s;
  return (
    <g transform={`translate(${f(at[0])} ${f(at[1])})`} aria-hidden="true">
      <circle r={r} fill="url(#fb-ball)" stroke="#2A2F2B" strokeWidth={0.8 * s} />
      <g fill="#20241F" transform={`scale(${r / 10})`}>
        <path d="M0,-3.4 L3.2,-1 L2,2.8 L-2,2.8 L-3.2,-1 Z" />
        <path d="M0,-10 L2.6,-8.4 L0,-6.2 L-2.6,-8.4 Z" opacity="0.85" />
        <path d="M8.8,-3.6 L9.6,0.4 L6.4,1.4 L6.2,-2.6 Z" opacity="0.8" />
        <path d="M-8.8,-3.6 L-6.2,-2.6 L-6.4,1.4 L-9.6,0.4 Z" opacity="0.8" />
        <path d="M5,8.4 L2,9.8 L3,6.6 L6.2,5.8 Z" opacity="0.7" />
        <path d="M-5,8.4 L-6.2,5.8 L-3,6.6 L-2,9.8 Z" opacity="0.7" />
      </g>
      <ellipse cx={-3 * s} cy={-3.6 * s} rx={2.8 * s} ry={1.8 * s} fill="#FFFFFF" opacity="0.7" />
    </g>
  );
}

const SPIN_MS = 750;
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

export default function FoosballTable({
  lineup,
  names,
  picked,
  hasSelection,
  onSlot,
}: {
  lineup: Lineup;
  names: Map<number, string>;
  picked: { team: 0 | 1; index: number } | null;
  hasSelection: boolean;
  onSlot: (team: 0 | 1, index: number) => void;
}) {
  const slots = [rodSlots(lineup.teams[0]), rodSlots(lineup.teams[1])];
  const order = rodOrder(slots[0].length - 1, slots[1].length - 1);
  const roles = [slotPositions(lineup.teams[0], 0), slotPositions(lineup.teams[1], 1)];

  // ---- Çubuk çevirme animasyonu: çubuk başına başlangıç zamanı ----
  const [spins, setSpins] = useState<Record<number, number>>({});
  const [now, setNow] = useState(0);
  const frame = useRef<number | null>(null);
  const active = Object.values(spins).some((t0) => now - t0 < SPIN_MS);

  useEffect(() => {
    if (Object.keys(spins).length === 0) return;
    const tick = (t: number) => {
      setNow(t);
      const running = Object.values(spins).some((t0) => t - t0 < SPIN_MS);
      if (running) frame.current = requestAnimationFrame(tick);
      else setSpins({});
    };
    frame.current = requestAnimationFrame(tick);
    return () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
    };
  }, [spins]);

  // ---- Çubukları kaydırma (ileri/geri itme-çekme): takım + sıra başına kayma miktarı ----
  const [offsets, setOffsets] = useState<Record<string, number>>({});
  const rodKey = (i: number) => `${order[i].team}-${order[i].depth}`;
  const rodCount = (i: number) => (slots[order[i].team][order[i].depth] ?? []).length;
  const offOf = (i: number) => {
    const max = rodTravel(rodCount(i));
    return Math.max(-max, Math.min(max, offsets[rodKey(i)] ?? 0));
  };

  function spin(rodIndex: number) {
    if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t0 = performance.now();
    setNow(t0);
    setSpins((s) => ({ ...s, [rodIndex]: t0 }));
    kickFromRod(rodIndex);
  }

  /** Çubuğun dönüş açısı (0 = figürler dik). */
  function angleOf(rodIndex: number): number {
    const t0 = spins[rodIndex];
    if (t0 === undefined || !active) return 0;
    const p = Math.min(1, Math.max(0, (now - t0) / SPIN_MS));
    return easeOut(p) * Math.PI * 2;
  }

  const rodY = (i: number) => (order.length === 1 ? L / 2 : END_MARGIN + (i * (L - 2 * END_MARGIN)) / (order.length - 1));

  // Topun dinlendiği yer: masanın ortasına en yakın iki çubuğun arasında, ortada.
  const restY = (() => {
    const ys = order.map((_, i) => rodY(i));
    let best = L / 2;
    let bestD = Infinity;
    for (let i = 0; i < ys.length - 1; i++) {
      const mid = (ys[i] + ys[i + 1]) / 2;
      if (Math.abs(mid - L / 2) < bestD) {
        bestD = Math.abs(mid - L / 2);
        best = mid;
      }
    }
    return best;
  })();

  // Ayağın dönerken yetiştiği mesafe: iki komşu çubuk aradaki boşluğu birlikte kapatır.
  const spacing = order.length > 1 ? (L - 2 * END_MARGIN) / (order.length - 1) : L / 2;
  const reach = Math.max(46, spacing * 0.58);

  /** Herhangi bir çubuktaki bir figür (kaydırılarak) bu noktaya yetişebilir mi? */
  function reachable(p: { x: number; y: number }): boolean {
    return order.some((_, i) => {
      if (Math.abs(rodY(i) - p.y) > reach) return false;
      const xs = rodXs(rodCount(i));
      const travel = rodTravel(rodCount(i));
      const hit = BALL_R + 20;
      return p.x >= xs[0] - travel - hit && p.x <= xs[xs.length - 1] + travel + hit;
    });
  }

  // ---- Top: vurulunca kayar, duvarlardan seker, sürtünmeyle durur; kaleye girerse gol ----
  const [ball, setBall] = useState<{ x: number; y: number } | null>(null); // null = ortada dinleniyor
  const [goal, setGoal] = useState<0 | 1 | null>(null);
  const ballPos = useRef<{ x: number; y: number } | null>(null);
  const vel = useRef({ vx: 0, vy: 0 });
  const ballFrame = useRef<number | null>(null);
  // Figürlerin sahadaki yerleri (top çarpınca seksin diye); her çizimde güncellenir.
  const feet = useRef<{ x: number; y: number }[]>([]);
  feet.current = order.flatMap(({ team, depth }, i) => {
    const off = offOf(i);
    return rodXs((slots[team][depth] ?? []).length).map((x) => ({ x: x + off, y: rodY(i) }));
  });
  const timers = useRef<number[]>([]);
  const pos = ball ?? { x: W / 2, y: restY };
  const ballY = pos.y;

  useEffect(
    () => () => {
      if (ballFrame.current !== null) cancelAnimationFrame(ballFrame.current);
      timers.current.forEach((t) => window.clearTimeout(t));
    },
    []
  );

  function resetBall() {
    if (ballFrame.current !== null) cancelAnimationFrame(ballFrame.current);
    ballFrame.current = null;
    ballPos.current = null;
    vel.current = { vx: 0, vy: 0 };
    setBall(null);
    setGoal(null);
  }

  function kick(vx: number, vy: number) {
    if (goal !== null) return;
    ballPos.current = ballPos.current ?? { x: pos.x, y: pos.y };
    vel.current = { vx, vy };
    if (ballFrame.current !== null) return;
    let last = performance.now();
    const step = (t: number) => {
      const dt = Math.min(0.032, (t - last) / 1000);
      last = t;
      const p = ballPos.current;
      if (!p) return;
      const v = vel.current;
      const friction = Math.exp(-1.5 * dt);
      v.vx *= friction;
      v.vy *= friction;
      p.x += v.vx * dt;
      p.y += v.vy * dt;
      // Figürler: ayağa çarpan top, çarpma yönünde seker.
      for (const foot of feet.current) {
        const dx = p.x - foot.x;
        const dy = p.y - foot.y;
        const d = Math.hypot(dx, dy);
        const min = BALL_R + FOOT_R;
        if (d > 0 && d < min) {
          const nx = dx / d;
          const ny = dy / d;
          p.x = foot.x + nx * min;
          p.y = foot.y + ny * min;
          const vn = v.vx * nx + v.vy * ny;
          if (vn < 0) {
            v.vx -= 1.7 * vn * nx;
            v.vy -= 1.7 * vn * ny;
          }
        }
      }
      // Yan duvarlar
      if (p.x < BALL_R) {
        p.x = BALL_R;
        v.vx = Math.abs(v.vx) * 0.75;
      } else if (p.x > W - BALL_R) {
        p.x = W - BALL_R;
        v.vx = -Math.abs(v.vx) * 0.75;
      }
      // Kale duvarları: kale ağzındaysa gol, değilse seker.
      const inMouth = Math.abs(p.x - W / 2) < GOAL_W / 2 - BALL_R;
      if (p.y < BALL_R || p.y > L - BALL_R) {
        if (inMouth) {
          const scorer: 0 | 1 = p.y < BALL_R ? 0 : 1; // uzak kale Yeleksizlerin: oraya giren Yeleklilerin golü
          p.y = p.y < BALL_R ? -BALL_R : L + BALL_R;
          setBall({ x: p.x, y: Math.min(L - BALL_R, Math.max(BALL_R, p.y)) });
          setGoal(scorer);
          ballFrame.current = null;
          timers.current.push(window.setTimeout(resetBall, 1400));
          return;
        }
        p.y = p.y < BALL_R ? BALL_R : L - BALL_R;
        v.vy = -v.vy * 0.75;
      }
      setBall({ x: p.x, y: p.y });
      if (Math.hypot(v.vx, v.vy) < 14) {
        // Hiçbir oyuncunun yetişemediği köşede durduysa, gerçek masalardaki eğimli köşeler gibi
        // top yavaşça ortaya doğru yuvarlanır (sıkışıp kalmaz).
        if (!drag.current && !reachable(p)) {
          const tx = W / 2 - p.x;
          const ty = restY - p.y;
          v.vx = Math.sign(tx) * Math.max(90, Math.min(260, Math.abs(tx) * 1.6));
          v.vy = Math.sign(ty) * Math.max(60, Math.min(200, Math.abs(ty) * 0.5));
        } else {
          ballFrame.current = null;
          return;
        }
      }
      ballFrame.current = requestAnimationFrame(step);
    };
    ballFrame.current = requestAnimationFrame(step);
  }

  /** Dönen çubuğun figürlerinden biri topa denk geliyorsa topa vurur. */
  function kickFromRod(rodIndex: number) {
    const { team } = order[rodIndex];
    const off = offOf(rodIndex);
    const xs = rodXs(rodCount(rodIndex)).map((x) => x + off);
    const p = ballPos.current ?? pos;
    const nearest = xs.reduce((a, b) => (Math.abs(b - p.x) < Math.abs(a - p.x) ? b : a), xs[0] ?? W / 2);
    // Figürün ayağı dönerken önündeki ve arkasındaki şeride değer. Gerçek masadaki gibi iki komşu çubuğun
    // ayakları aradaki boşluğun tamamını kapatır (erişim = çubuk aralığının biraz yarısından fazlası).
    if (Math.abs(rodY(rodIndex) - p.y) > reach || Math.abs(nearest - p.x) > BALL_R + 20) return;
    // Dönen ayak topu bulunduğu taraftan iter: rakip kaleye bakan taraftaysa ileri, arkadaysa geri.
    const dir = Math.sign(p.y - rodY(rodIndex)) || (team === 0 ? -1 : 1);
    const power = 750 + Math.random() * 250;
    const side = (p.x - nearest) * 9 + (Math.random() - 0.5) * 120;
    timers.current.push(window.setTimeout(() => kick(side, dir * power), 140));
  }

  const svgRef = useRef<SVGSVGElement>(null);
  /** Sürüklerken işaretçi elementten çıksa da olaylar gelsin; desteklenmezse sürükleme yine çalışır. */
  function capture(e: PointerEvent<SVGGElement>) {
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // yok say
    }
  }
  const rodDrag = useRef<{
    i: number;
    id: number;
    cx: number;
    cy: number;
    startX: number;
    startOff: number;
    lastOff: number;
    lastT: number;
    moved: boolean;
  } | null>(null);

  function svgPoint(clientX: number, clientY: number) {
    const m = svgRef.current?.getScreenCTM();
    return m ? new DOMPoint(clientX, clientY).matrixTransform(m.inverse()) : null;
  }

  function setRodOffset(i: number, off: number, dt: number, prev: number) {
    const max = rodTravel(rodCount(i));
    const next = Math.max(-max, Math.min(max, off));
    setOffsets((o) => ({ ...o, [rodKey(i)]: next }));
    // Kayan figür topa çarparsa topu iter.
    const p = ballPos.current ?? { ...pos };
    const delta = next - prev;
    if (delta === 0) return next;
    for (const x0 of rodXs(rodCount(i))) {
      const fx = x0 + next;
      const dx = p.x - fx;
      const dy = p.y - rodY(i);
      const min = BALL_R + FOOT_R;
      if (Math.hypot(dx, dy) < min) {
        const push = Math.sign(delta) || Math.sign(dx) || 1;
        p.x = fx + push * Math.sqrt(Math.max(0, min * min - dy * dy));
        p.x = Math.max(BALL_R, Math.min(W - BALL_R, p.x));
        ballPos.current = p;
        setBall({ ...p });
        const rodV = Math.max(-1200, Math.min(1200, delta / Math.max(dt, 0.008)));
        kick(rodV * 1.1, dy * 4 + (Math.random() - 0.5) * 80);
      }
    }
    return next;
  }

  function onRodDown(i: number, e: PointerEvent<SVGGElement>) {
    if (e.button > 0) return;
    const pt = svgPoint(e.clientX, e.clientY);
    if (!pt) return;
    capture(e);
    const off = offOf(i);
    rodDrag.current = {
      i,
      id: e.pointerId,
      cx: e.clientX,
      cy: e.clientY,
      startX: unprojectOnY(pt.x, pt.y, rodY(i)),
      startOff: off,
      lastOff: off,
      lastT: performance.now(),
      moved: false,
    };
  }

  function onRodMove(e: PointerEvent<SVGGElement>) {
    const d = rodDrag.current;
    if (!d || d.id !== e.pointerId) return;
    if (!d.moved && Math.hypot(e.clientX - d.cx, e.clientY - d.cy) < 5) return;
    d.moved = true;
    const pt = svgPoint(e.clientX, e.clientY);
    if (!pt) return;
    const t = performance.now();
    const x = unprojectOnY(pt.x, pt.y, rodY(d.i));
    d.lastOff = setRodOffset(d.i, d.startOff + (x - d.startX), (t - d.lastT) / 1000, d.lastOff);
    d.lastT = t;
  }

  function onRodUp(e: PointerEvent<SVGGElement>) {
    const d = rodDrag.current;
    if (!d || d.id !== e.pointerId) return;
    rodDrag.current = null;
    if (!d.moved) spin(d.i);
  }

  function onRodKey(i: number, e: KeyboardEvent<SVGGElement>) {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      const off = offOf(i);
      setRodOffset(i, off + (e.key === "ArrowRight" ? 18 : -18), 0.06, off);
    } else onKey(e, () => spin(i));
  }

  function nudgeBall() {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const a = Math.random() * Math.PI * 2;
    kick(Math.cos(a) * 420, Math.sin(a) * 620);
  }

  // ---- Topu tutup sürükleme: bırakınca yerinde kalır; savurarak bırakılırsa o yöne gider ----
  const drag = useRef<{ id: number; cx: number; cy: number; moved: boolean; samples: { t: number; x: number; y: number }[] } | null>(
    null
  );

  function toTable(clientX: number, clientY: number) {
    const svg = svgRef.current;
    const m = svg?.getScreenCTM();
    if (!svg || !m) return null;
    const pt = new DOMPoint(clientX, clientY).matrixTransform(m.inverse());
    const w = unproject(pt.x, pt.y, BALL_R);
    return { x: Math.min(W - BALL_R, Math.max(BALL_R, w.x)), y: Math.min(L - BALL_R, Math.max(BALL_R, w.y)) };
  }

  /** Figürün ayağının içine bırakılan topu dışarı iter. */
  function clearOfFeet(p: { x: number; y: number }) {
    for (const foot of feet.current) {
      const dx = p.x - foot.x;
      const dy = p.y - foot.y;
      const d = Math.hypot(dx, dy) || 0.01;
      const min = BALL_R + FOOT_R;
      if (d < min) {
        p.x = foot.x + (dx / d) * min;
        p.y = foot.y + (dy / d) * min;
      }
    }
    p.x = Math.min(W - BALL_R, Math.max(BALL_R, p.x));
    p.y = Math.min(L - BALL_R, Math.max(BALL_R, p.y));
    return p;
  }

  function onBallDown(e: PointerEvent<SVGGElement>) {
    if (goal !== null || e.button > 0) return;
    e.preventDefault();
    if (ballFrame.current !== null) cancelAnimationFrame(ballFrame.current);
    ballFrame.current = null;
    vel.current = { vx: 0, vy: 0 };
    ballPos.current = { x: pos.x, y: pos.y };
    capture(e);
    drag.current = { id: e.pointerId, cx: e.clientX, cy: e.clientY, moved: false, samples: [] };
  }

  function onBallMove(e: PointerEvent<SVGGElement>) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    if (!d.moved && Math.hypot(e.clientX - d.cx, e.clientY - d.cy) < 5) return;
    d.moved = true;
    const w = toTable(e.clientX, e.clientY);
    if (!w) return;
    ballPos.current = w;
    setBall({ ...w });
    const t = performance.now();
    d.samples.push({ t, ...w });
    d.samples = d.samples.filter((smp) => t - smp.t < 120);
  }

  function onBallUp(e: PointerEvent<SVGGElement>) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    if (!d.moved) {
      nudgeBall();
      return;
    }
    const p = clearOfFeet({ ...(ballPos.current ?? pos) });
    ballPos.current = p;
    setBall({ ...p });
    // Son ~120 ms'deki hareketten savurma hızı.
    const first = d.samples[0];
    const last = d.samples[d.samples.length - 1];
    if (first && last && last.t - first.t > 16) {
      const dt = (last.t - first.t) / 1000;
      let vx = (last.x - first.x) / dt;
      let vy = (last.y - first.y) / dt;
      const speed = Math.hypot(vx, vy);
      if (speed > 1100) {
        vx = (vx / speed) * 1100;
        vy = (vy / speed) * 1100;
      }
      if (speed > 80) kick(vx, vy);
    }
  }

  // Figürler: uzaktan yakına (yakındaki uzaktakinin üstüne çizilir).
  const figures = order.flatMap(({ team, depth }, i) => {
    const indexes = slots[team][depth] ?? [];
    const maxChars = indexes.length >= 4 ? 7 : indexes.length === 3 ? 9 : indexes.length === 2 ? 12 : 14;
    const off = offOf(i);
    return indexes.map((slotIndex, j) => {
      const x = ((j + 1) * W) / (indexes.length + 1) + off;
      const y = rodY(i);
      const seat = lineup.teams[team].slots[slotIndex];
      const name = seat !== null ? names.get(seat) : undefined;
      return {
        rod: i,
        team,
        slotIndex,
        seat,
        name,
        maxChars,
        y,
        s: scaleAt(x, y, HR),
        at: project(x, y, HR),
        foot: project(x, y, 0),
      };
    });
  });

  const onKey = (e: KeyboardEvent<SVGGElement>, run: () => void) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      run();
    }
  };

  // Çim şeritleri
  const BANDS = 10;
  const stripes = Array.from({ length: BANDS / 2 }, (_, k) => {
    const y0 = ((2 * k + 1) * L) / BANDS;
    const y1 = ((2 * k + 2) * L) / BANDS;
    return pts([
      [0, y0, 0],
      [W, y0, 0],
      [W, y1, 0],
      [0, y1, 0],
    ]);
  });
  const circle = Array.from({ length: 48 }, (_, k) => {
    const a = (k / 48) * Math.PI * 2;
    return project(W / 2 + 46 * Math.cos(a), L / 2 + 46 * Math.sin(a), 0).map(f).join(",");
  }).join(" ");
  const BOX_W = 150;
  const BOX_D = 78;
  const GOAL_W = 104;

  const ballAt = project(pos.x, ballY, BALL_R);
  const ballS = scaleAt(pos.x, ballY, BALL_R);
  const ballFoot = project(pos.x, ballY, 0);
  const goalAt = project(W / 2, L / 2, 150);

  const renderFigure = (m: (typeof figures)[number]) => {
    const isPicked = picked?.team === m.team && picked.index === m.slotIndex;
    const label = m.name ? fitName(m.name, m.maxChars) : "";
    const a = angleOf(m.rod);
    // Çubuk ekseni etrafında dönüş: ekranda boy kısalır, ters döner ve geri gelir.
    const sy = Math.cos(a);
    const k = 1.3 * m.s;
    const fs = 15 * Math.sqrt(m.s);
    return (
      <g
        key={`${m.team}-${m.slotIndex}`}
        className={`fb-fig${isPicked ? " is-picked" : ""}${!isPicked && hasSelection ? " is-target" : ""}`}
        transform={`translate(${f(m.at[0])} ${f(m.at[1])})`}
        role="button"
        tabIndex={0}
        aria-pressed={isPicked}
        aria-label={`${TEAM_NAMES[m.team]}, ${roles[m.team][m.slotIndex]?.role ?? ""}: ${m.name ?? "boş"}`}
        onClick={() => onSlot(m.team, m.slotIndex)}
        onKeyDown={(e) => onKey(e, () => onSlot(m.team, m.slotIndex))}
      >
        <rect x={-24 * k} y={-34 * k} width={48 * k} height={64 * k} fill="transparent" />
        <ellipse
          className="fb-ring"
          cx="0"
          cy={25 * k}
          rx={15 * k}
          ry={6 * k}
          fill="none"
          stroke="#CDAA5E"
          strokeWidth="2.5"
          opacity={isPicked ? 1 : 0}
        />
        <g className="fb-sprite" transform={`scale(${f(k)} ${(k * sy).toFixed(3)})`}>
          {m.name ? <ManShape team={m.team} captain={m.seat === 1} /> : <EmptyShape />}
        </g>
        {label && (
          <g className="fb-name" fontSize={f(fs)} fontWeight="700" textAnchor="middle">
            <text x="0" y={f(-21 * k - 4)} fill="none" stroke={C.ink} strokeOpacity="0.92" strokeWidth="4.2" strokeLinejoin="round">
              {label}
            </text>
            <text x="0" y={f(-21 * k - 4)} fill={isPicked ? "#CDAA5E" : "#E4E8DE"}>
              {label}
            </text>
          </g>
        )}
      </g>
    );
  };

  const farFigures = figures.filter((m) => m.y < ballY);
  const nearFigures = figures.filter((m) => m.y >= ballY);

  return (
    <svg ref={svgRef} xmlns="http://www.w3.org/2000/svg" viewBox={VIEW} className="fb-svg" role="group" aria-label="Diziliş: langırt masası">
      <defs>
        <radialGradient id="fb-ball" cx="0.38" cy="0.32" r="0.75">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="0.7" stopColor="#E9ECE6" />
          <stop offset="1" stopColor="#B9C0B6" />
        </radialGradient>
        <linearGradient id="fb-front" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#6A472B" />
          <stop offset="1" stopColor="#3E2918" />
        </linearGradient>
        <linearGradient id="fb-field" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#000000" stopOpacity="0.28" />
          <stop offset="0.35" stopColor="#000000" stopOpacity="0" />
          <stop offset="1" stopColor="#000000" stopOpacity="0.08" />
        </linearGradient>
      </defs>

      {/* Zemin gölgesi */}
      <polygon
        points={pts([
          [-T, -T, -DEPTH],
          [W + T, -T, -DEPTH],
          [W + T, L + T, -DEPTH],
          [-T, L + T, -DEPTH],
        ])}
        transform="translate(0 16)"
        fill="#000000"
        opacity="0.35"
      />

      {/* Saha */}
      <polygon points={pts([[0, 0, 0], [W, 0, 0], [W, L, 0], [0, L, 0]])} fill={C.field} />
      {stripes.map((p, k) => (
        <polygon key={k} points={p} fill={C.stripe} />
      ))}
      <g fill="none" stroke={C.line} strokeWidth="2" strokeLinejoin="round">
        <polygon points={pts([[10, 10, 0], [W - 10, 10, 0], [W - 10, L - 10, 0], [10, L - 10, 0]])} />
        <polyline points={pts([[10, L / 2, 0], [W - 10, L / 2, 0]])} />
        <polygon points={circle} />
        <polyline
          points={pts([
            [W / 2 - BOX_W / 2, 10, 0],
            [W / 2 - BOX_W / 2, 10 + BOX_D, 0],
            [W / 2 + BOX_W / 2, 10 + BOX_D, 0],
            [W / 2 + BOX_W / 2, 10, 0],
          ])}
        />
        <polyline
          points={pts([
            [W / 2 - BOX_W / 2, L - 10, 0],
            [W / 2 - BOX_W / 2, L - 10 - BOX_D, 0],
            [W / 2 + BOX_W / 2, L - 10 - BOX_D, 0],
            [W / 2 + BOX_W / 2, L - 10, 0],
          ])}
        />
      </g>
      {/* Duvarların sahaya düşen gölgesi (uzak uç koyu) */}
      <polygon points={pts([[0, 0, 0], [W, 0, 0], [W, L, 0], [0, L, 0]])} fill="url(#fb-field)" />

      {/* Görünen iç duvarlar: uzak kale duvarı (kale ağzıyla) ve iki yan duvar */}
      <polygon points={pts([[0, 0, 0], [W, 0, 0], [W, 0, HW], [0, 0, HW]])} fill={C.innerFar} />
      <polygon
        points={pts([
          [W / 2 - GOAL_W / 2, 0, 0],
          [W / 2 + GOAL_W / 2, 0, 0],
          [W / 2 + GOAL_W / 2, 0, 34],
          [W / 2 - GOAL_W / 2, 0, 34],
        ])}
        fill="#140F0A"
      />
      <polygon points={pts([[0, 0, 0], [0, L, 0], [0, L, HW], [0, 0, HW]])} fill={C.innerSideLit} />
      <polygon points={pts([[W, 0, 0], [W, L, 0], [W, L, HW], [W, 0, HW]])} fill={C.innerSide} />

      {/* Çubukların, figürlerin ve topun zemindeki gölgeleri */}
      {order.map((_, i) => (
        <polyline
          key={i}
          points={pts([
            [4, rodY(i) + 6, 0],
            [W - 4, rodY(i) + 6, 0],
          ])}
          stroke="#000000"
          strokeOpacity="0.2"
          strokeWidth={f(4 * scaleAt(W / 2, rodY(i), 0))}
          strokeLinecap="round"
        />
      ))}
      {figures.map((m) => (
        <ellipse
          key={`s${m.team}-${m.slotIndex}`}
          cx={f(m.foot[0] + 2 * m.s)}
          cy={f(m.foot[1] + 4 * m.s)}
          rx={f(12 * m.s)}
          ry={f(4.6 * m.s)}
          fill="#000000"
          opacity={m.name ? 0.3 : 0.1}
        />
      ))}
      <ellipse cx={f(ballFoot[0] + 2)} cy={f(ballFoot[1] + 3)} rx={f(9 * ballS)} ry={f(3.6 * ballS)} fill="#000000" opacity="0.35" />

      {/* Yakın kale tarafındaki dış yüz (sahanın yakın kenarını örter) */}
      <polygon points={pts([[-T, L + T, HW], [W + T, L + T, HW], [W + T, L + T, -DEPTH], [-T, L + T, -DEPTH]])} fill="url(#fb-front)" />
      <polygon points={pts([[W / 2 - 36, L + T, 14], [W / 2 + 36, L + T, 14], [W / 2 + 36, L + T, -18], [W / 2 - 36, L + T, -18]])} fill="#1E140C" />

      {/* Çubuklar (duvarın içinde kalan kısım üst kenarın altında kalır) */}
      {order.map(({ team }, i) => {
        const off = offOf(i);
        const travel = rodTravel(rodCount(i));
        const left = (team === 1 ? -T - HANDLE : -T - STUB - travel) + off;
        const right = (team === 0 ? W + T + HANDLE : W + T + STUB + travel) + off;
        const s = scaleAt(W / 2, rodY(i), HR);
        return (
          <g key={i} strokeLinecap="round">
            <polyline points={pts([[left, rodY(i), HR], [right, rodY(i), HR]])} stroke={C.rodDark} strokeWidth={f(6 * s)} />
            <polyline points={pts([[left, rodY(i), HR], [right, rodY(i), HR]])} stroke={C.rod} strokeWidth={f(4 * s)} />
            <polyline points={pts([[left, rodY(i), HR + 1.6], [right, rodY(i), HR + 1.6]])} stroke="#F4F6F5" strokeWidth={f(1.1 * s)} />
          </g>
        );
      })}

      {/* Duvarların üst yüzü */}
      <path
        fillRule="evenodd"
        fill={C.rim}
        d={`M${pts([[-T, -T, HW], [W + T, -T, HW], [W + T, L + T, HW], [-T, L + T, HW]]).replace(/ /g, " L")}Z M${pts([
          [0, 0, HW],
          [W, 0, HW],
          [W, L, HW],
          [0, L, HW],
        ]).replace(/ /g, " L")}Z`}
      />
      <polygon points={pts([[0, 0, HW], [W, 0, HW], [W, L, HW], [0, L, HW]])} fill="none" stroke={C.rimEdge} strokeWidth="1.2" />
      <polygon
        points={pts([[-T, -T, HW], [W + T, -T, HW], [W + T, L + T, HW], [-T, L + T, HW]])}
        fill="none"
        stroke="#3A2616"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />

      {/* Kollar ve dokunma alanları: Yeleksizler solda, Yelekliler sağda. Dokununca çubuk döner. */}
      {order.map(({ team, depth }, i) => {
        const y = rodY(i);
        const off = offOf(i);
        const s = scaleAt(W / 2, y, HR);
        const a = team === 1 ? project(-T - HANDLE + off, y, HR) : project(W + T + HANDLE - 34 + off, y, HR);
        const b = team === 1 ? project(-T - HANDLE + 34 + off, y, HR) : project(W + T + HANDLE + off, y, HR);
        const l = project(-T - HANDLE - 20, y, HR);
        const r = project(W + T + HANDLE + 20, y, HR);
        const label = `${TEAM_NAMES[team]} ${rodName(lineup.teams[team], depth)} çubuğu: sürükleyerek kaydır, dokunarak çevir`;
        return (
          <g
            key={i}
            className="fb-rod"
            role="button"
            tabIndex={0}
            aria-label={label}
            onPointerDown={(e) => onRodDown(i, e)}
            onPointerMove={onRodMove}
            onPointerUp={onRodUp}
            onPointerCancel={onRodUp}
            onKeyDown={(e) => onRodKey(i, e)}
          >
            <line x1={f(l[0])} y1={f(l[1])} x2={f(r[0])} y2={f(r[1])} stroke="transparent" strokeWidth={f(16 * s)} />
            <line x1={f(a[0])} y1={f(a[1])} x2={f(b[0])} y2={f(b[1])} stroke={C.handle} strokeWidth={f(15 * s)} strokeLinecap="round" />
            <line
              className="fb-grip"
              x1={f(a[0])}
              y1={f(a[1] - 2 * s)}
              x2={f(b[0])}
              y2={f(b[1] - 2 * s)}
              stroke={C.handleHi}
              strokeWidth={f(4 * s)}
              strokeLinecap="round"
            />
          </g>
        );
      })}

      {/* Figürler (uzaktan yakına) ve top */}
      {farFigures.map(renderFigure)}
      <g
        className="fb-ball"
        role="button"
        tabIndex={0}
        aria-label="Top: dokununca yuvarlanır, sürükleyip istediğin yere koyabilirsin"
        onPointerDown={onBallDown}
        onPointerMove={onBallMove}
        onPointerUp={onBallUp}
        onPointerCancel={onBallUp}
        onKeyDown={(e) => onKey(e, nudgeBall)}
      >
        <circle cx={f(ballAt[0])} cy={f(ballAt[1])} r={f(24 * ballS)} fill="transparent" />
        <Ball at={ballAt} s={ballS} />
      </g>
      {nearFigures.map(renderFigure)}

      {goal !== null && (
        <g className="fb-goal" textAnchor="middle" aria-live="polite">
          <text x={f(goalAt[0])} y={f(goalAt[1])} fontSize="64" fontWeight="800" fill="none" stroke={C.ink} strokeWidth="8" strokeLinejoin="round">
            GOL!
          </text>
          <text x={f(goalAt[0])} y={f(goalAt[1])} fontSize="64" fontWeight="800" fill="#CDAA5E">
            GOL!
          </text>
          <text x={f(goalAt[0])} y={f(goalAt[1] + 30)} fontSize="20" fontWeight="700" fill="none" stroke={C.ink} strokeWidth="5" strokeLinejoin="round">
            {TEAM_NAMES[goal]}
          </text>
          <text x={f(goalAt[0])} y={f(goalAt[1] + 30)} fontSize="20" fontWeight="700" fill="#E4E8DE">
            {TEAM_NAMES[goal]}
          </text>
        </g>
      )}
    </svg>
  );
}
