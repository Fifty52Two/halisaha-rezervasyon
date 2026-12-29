"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { rows, slotPositions, TEAM_NAMES, type Lineup, type TeamLineup } from "@/lib/lineup";
import { loadPlayerModel } from "./langirt/model";
import { loadBallTexture } from "./langirt/textures";
import { FoosballScene, manKey, TABLE_ASPECT, type LabelPlace, type RodSpec } from "./langirt/scene";

/**
 * Langırt masası: 3B sahne (langirt/scene.ts) + üstündeki isim etiketleri.
 *
 * Formasyon çubuklara dönüşür: kaleci çubuğu + her formasyon satırı bir çubuk (2-3-1 → 1, 2, 3, 1).
 * Takımların çubukları gerçek langırttaki gibi iç içe geçer. Takım 0 (Yelekliler) yakın kaleyi savunur ve çubuklarını
 * sağdan tutar; takım 1 (Yeleksizler) uzak kaleyi savunur ve soldan tutar.
 * Fare ve dokunma tuvalde işlenir; etiketler ve görünmez çubuk düğmeleri klavye ve ekran okuyucu içindir.
 */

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
function rodOrder(depthA: number, depthB: number): { team: 0 | 1; depth: number }[] {
  const order: { team: 0 | 1; depth: number }[] = [{ team: 1, depth: 0 }];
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

function rodName(team: TeamLineup, depth: number): string {
  if (depth === 0) return "kaleci";
  if (depth === rows(team.formation).length) return "forvet";
  return ["kaleci", "defans", "orta saha", "ofansif orta saha"][Math.min(depth, 3)];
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

export default function FoosballTable({
  lineup,
  names,
  picked,
  onSlot,
}: {
  lineup: Lineup;
  names: Map<number, string>;
  picked: { team: 0 | 1; index: number } | null;
  onSlot: (team: 0 | 1, index: number) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const ballButton = useRef<HTMLButtonElement>(null);
  const labelEls = useRef(new Map<string, HTMLButtonElement>());
  const scene = useRef<FoosballScene | null>(null);
  const pick = useRef(onSlot);
  pick.current = onSlot;
  const nameOf = useRef(new Map<string, string>());
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [goal, setGoal] = useState<0 | 1 | null>(null);

  const rods = useMemo<RodSpec[]>(() => {
    const slots = lineup.teams.map(rodSlots);
    return rodOrder(slots[0].length - 1, slots[1].length - 1).map(({ team, depth }) => ({
      team,
      depth,
      men: slots[team][depth].map((slot) => ({ slot, seat: lineup.teams[team].slots[slot] })),
    }));
  }, [lineup]);
  const roles = [slotPositions(lineup.teams[0], 0), slotPositions(lineup.teams[1], 1)];
  const men = rods.flatMap((r) =>
    r.men.map((m) => ({ ...m, team: r.team, key: manKey(r.team, m.slot), name: m.seat !== null ? names.get(m.seat) : undefined }))
  );
  nameOf.current = new Map(men.map((m) => [m.key, m.name ?? ""]));
  const latest = useRef({ rods, picked });
  latest.current = { rods, picked };

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const abort = new AbortController();
    let table: FoosballScene | null = null;
    let observer: ResizeObserver | null = null;

    function place(labels: LabelPlace[], ball: { x: number; y: number; r: number }) {
      for (const l of labels) {
        const b = labelEls.current.get(l.key);
        if (!b) continue;
        const text = fitName(nameOf.current.get(l.key) ?? "", Math.max(3, Math.floor((l.room - 8) / (l.size * 0.56)))) || "+";
        if (b.textContent !== text) b.textContent = text;
        b.style.fontSize = `${l.size.toFixed(1)}px`;
        b.style.transform = `translate(${l.x.toFixed(1)}px, ${l.y.toFixed(1)}px) translate(-50%, -100%)`;
      }
      if (ballButton.current) {
        const r = Math.max(20, ball.r * 1.5);
        ballButton.current.style.width = ballButton.current.style.height = `${2 * r}px`;
        ballButton.current.style.transform = `translate(${(ball.x - r).toFixed(1)}px, ${(ball.y - r).toFixed(1)}px)`;
      }
    }

    async function start(target: HTMLCanvasElement) {
      const font = getComputedStyle(document.documentElement).getPropertyValue("--font-display").trim() || "sans-serif";
      const [model, ballMap] = await Promise.all([
        loadPlayerModel(abort.signal),
        loadBallTexture(),
        document.fonts.load(`700 40px ${font}`, "0123456789").catch(() => []),
      ]);
      if (abort.signal.aborted) return;
      table = new FoosballScene(
        target,
        model,
        ballMap,
        {
          onPick: (team, slot) => pick.current(team, slot),
          onPlace: place,
          onGoal: setGoal,
          onCursor: (c) => (target.style.cursor = c),
        },
        { font, reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches }
      );
      const t = table;
      t.setRods(latest.current.rods);
      const p = latest.current.picked;
      t.setPicked(p ? manKey(p.team, p.index) : null);
      observer = new ResizeObserver(() => t.resize(target.clientWidth, target.clientHeight, window.devicePixelRatio));
      observer.observe(target);
      scene.current = t;
      setState("ready");
    }

    start(el).catch((err: unknown) => {
      if (abort.signal.aborted) return;
      console.error("Langırt masası açılamadı:", err);
      setState("failed");
    });
    return () => {
      abort.abort();
      observer?.disconnect();
      table?.dispose();
      scene.current = null;
    };
  }, []);

  useEffect(() => scene.current?.setRods(rods), [rods]);
  const pickedKey = picked ? manKey(picked.team, picked.index) : null;
  useEffect(() => scene.current?.setPicked(pickedKey), [pickedKey]);

  // ---- Top: tutup sürükle, savur; dokununca yuvarlanır ----
  const drag = useRef<{ id: number; cx: number; cy: number; moved: boolean; path: { t: number; x: number; y: number }[] } | null>(null);

  function onBallDown(e: PointerEvent<HTMLButtonElement>) {
    if (e.button > 0 || !scene.current?.grabBall()) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // desteklenmezse sürükleme yine çalışır
    }
    drag.current = { id: e.pointerId, cx: e.clientX, cy: e.clientY, moved: false, path: [] };
  }
  function onBallMove(e: PointerEvent<HTMLButtonElement>) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    if (!d.moved && Math.hypot(e.clientX - d.cx, e.clientY - d.cy) < 5) return;
    d.moved = true;
    scene.current?.moveBall(e.clientX, e.clientY);
    const t = e.timeStamp;
    d.path = [...d.path.filter((p) => t - p.t < 120), { t, x: e.clientX, y: e.clientY }];
  }
  function onBallUp(e: PointerEvent<HTMLButtonElement>) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    const first = d.path[0];
    const last = d.path[d.path.length - 1];
    const dt = first && last ? (last.t - first.t) / 1000 : 0;
    const flick = d.moved && dt > 0.016 && e.timeStamp - last.t < 80;
    scene.current?.releaseBall(flick ? (last.x - first.x) / dt : 0, flick ? (last.y - first.y) / dt : 0);
    if (!d.moved) scene.current?.nudgeBall();
  }

  function onRodKey(i: number, e: KeyboardEvent) {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    scene.current?.nudgeRod(i, e.key === "ArrowRight" ? 18 : -18);
  }

  if (state === "failed") {
    return (
      <p role="status" className="rounded-2xl bg-glass px-4 py-10 text-center text-sm text-chalk-2 ring-1 ring-line">
        Tarayıcın 3B masayı açamadı. Dizilişi Saha görünümünde düzenleyebilirsin.
      </p>
    );
  }

  return (
    <div
      role="group"
      aria-label="Diziliş: langırt masası"
      aria-busy={state === "loading"}
      className={`fb-table${state === "ready" ? " is-ready" : ""}`}
      style={{ aspectRatio: TABLE_ASPECT, width: `min(100%, calc(86vh * ${TABLE_ASPECT.toFixed(4)}))` }}
    >
      <canvas ref={canvas} aria-hidden="true" />
      {men.map((m) => (
        <button
          key={m.key}
          ref={(el) => {
            if (el) labelEls.current.set(m.key, el);
            else labelEls.current.delete(m.key);
          }}
          type="button"
          className={`fb-name${m.key === pickedKey ? " is-picked" : ""}${m.name ? "" : " is-empty"}`}
          aria-pressed={m.key === pickedKey}
          aria-label={`${TEAM_NAMES[m.team]}, ${roles[m.team][m.slot]?.role ?? ""}: ${m.name ?? "boş"}`}
          onClick={() => onSlot(m.team, m.slot)}
        />
      ))}
      <button
        ref={ballButton}
        type="button"
        className="fb-ball"
        aria-label="Top"
        onPointerDown={onBallDown}
        onPointerMove={onBallMove}
        onPointerUp={onBallUp}
        onPointerCancel={onBallUp}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") scene.current?.nudgeBall();
        }}
      />
      {rods.map((r, i) => (
        <button
          key={`${r.team}-${r.depth}`}
          type="button"
          className="sr-only"
          aria-label={`${TEAM_NAMES[r.team]} ${rodName(lineup.teams[r.team], r.depth)} çubuğu: çevir; ok tuşlarıyla kaydır`}
          onFocus={() => scene.current?.highlightRod(i)}
          onBlur={() => scene.current?.highlightRod(null)}
          onClick={() => scene.current?.spinRod(i)}
          onKeyDown={(e) => onRodKey(i, e)}
        />
      ))}
      <div aria-live="polite">
        {goal !== null && (
          <p className="fb-goal">
            GOL!<span>{TEAM_NAMES[goal]}</span>
          </p>
        )}
      </div>
    </div>
  );
}
