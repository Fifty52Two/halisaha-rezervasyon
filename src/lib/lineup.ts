import { z } from "zod";

/**
 * Diziliş: oyuncular iki takıma bölünür, her takım bir formasyonla sahaya dizilir.
 * slots[0] kaleci, sonrası formasyon satırları (geriden ileriye) soldan sağa.
 * Her slot bir oyuncunun sıra numarasını (seat) ya da boş (null) tutar.
 * Saklanan veri sadece sıra numarası içerir; isimler her zaman güncel oyuncu listesinden gelir.
 */
export interface TeamLineup {
  formation: string; // "2-3-1": defans-orta-forvet (kaleci hariç)
  slots: (number | null)[];
}

export interface Lineup {
  v: 1;
  teams: [TeamLineup, TeamLineup];
}

export const TEAM_NAMES = ["Yelekliler", "Yeleksizler"] as const;

const formationSchema = z.string().regex(/^[1-9](-[1-9]){0,3}$/);
const teamSchema = z.object({
  formation: formationSchema,
  slots: z.array(z.number().int().min(1).max(30).nullable()).min(1).max(16),
});

export const lineupSchema = z
  .object({ v: z.literal(1), teams: z.tuple([teamSchema, teamSchema]) })
  .refine((l) => l.teams.every((t) => t.slots.length === 1 + rows(t.formation).reduce((a, b) => a + b, 0)), {
    message: "slot_count",
  })
  .refine(
    (l) => {
      const seats = l.teams.flatMap((t) => t.slots).filter((s): s is number => s !== null);
      return new Set(seats).size === seats.length;
    },
    { message: "duplicate_seat" }
  );

export function rows(formation: string): number[] {
  return formation.split("-").map(Number);
}

// Halı sahada yaygın dizilişler; saha oyuncusu sayısına göre (kaleci hariç).
const PRESETS: Record<number, string[]> = {
  1: ["1"],
  2: ["1-1", "2"],
  3: ["2-1", "1-2", "1-1-1"],
  4: ["2-2", "1-2-1", "3-1", "2-1-1"],
  5: ["2-2-1", "3-1-1", "2-1-2", "1-3-1"],
  6: ["2-3-1", "3-2-1", "2-2-2", "3-1-2"],
  7: ["3-3-1", "2-3-2", "3-2-2", "2-4-1"],
  8: ["3-3-2", "3-4-1", "4-3-1"],
  9: ["3-4-2", "4-3-2", "4-4-1"],
  10: ["4-4-2", "4-3-3", "3-5-2"],
};

/** Saha oyuncusu sayısına uygun formasyonlar. Hazır yoksa satırlara eşit bölünmüş bir tane üretilir. */
export function formationsFor(outfield: number): string[] {
  if (outfield <= 0) return [];
  if (PRESETS[outfield]) return PRESETS[outfield];
  const rowCount = Math.min(4, Math.ceil(outfield / 4));
  const base = Math.floor(outfield / rowCount);
  const extra = outfield % rowCount;
  return [Array.from({ length: rowCount }, (_, i) => base + (i < extra ? 1 : 0)).join("-")];
}

/** İki takımın boyutu: ilk takım yarıdan fazlasını alır (kaptan ilk takımda). */
export function teamSizes(playerCount: number): [number, number] {
  return [Math.ceil(playerCount / 2), Math.floor(playerCount / 2)];
}

function emptyTeam(size: number): TeamLineup {
  if (size <= 0) return { formation: "1", slots: [null, null] };
  const formation = size > 1 ? formationsFor(size - 1)[0] : "1";
  const length = size > 1 ? size : 2;
  return { formation, slots: Array.from({ length }, () => null) };
}

/** Varsayılan: sıra numarasına göre ilk yarı Yelekliler, ikinci yarı Yeleksizler. */
export function defaultLineup(seats: number[]): Lineup {
  const [a] = teamSizes(seats.length);
  return fill(seats.slice(0, a), seats.slice(a), seats.length);
}

/** Oyuncuları rastgele iki takıma dağıtır (kaptan her zaman Yeleklilerde). */
export function shuffledLineup(seats: number[]): Lineup {
  const [captain, ...rest] = seats;
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  const [a] = teamSizes(seats.length);
  const all = captain === undefined ? rest : [captain, ...rest];
  return fill(all.slice(0, a), all.slice(a), seats.length);
}

function fill(teamA: number[], teamB: number[], total: number): Lineup {
  const [sa, sb] = teamSizes(total);
  const t1 = emptyTeam(sa);
  const t2 = emptyTeam(sb);
  teamA.forEach((s, i) => (t1.slots[i] = s));
  teamB.forEach((s, i) => (t2.slots[i] = s));
  return { v: 1, teams: [t1, t2] };
}

/**
 * Kaydedilmiş dizilişi güncel oyuncu listesine uydurur: listeden çıkan oyuncular
 * boşaltılır, takım boyutu değiştiyse formasyon yeniden seçilir ve mevcut sıralama korunur.
 */
export function reconcile(saved: unknown, seats: number[]): Lineup {
  const parsed = lineupSchema.safeParse(saved);
  if (!parsed.success) return defaultLineup(seats);
  const valid = new Set(seats);
  const sizes = teamSizes(seats.length);
  const teams = parsed.data.teams.map((t, i) => {
    const kept = t.slots.map((s) => (s !== null && valid.has(s) ? s : null));
    if (kept.length === Math.max(sizes[i], 2)) return { formation: t.formation, slots: kept };
    const fresh = emptyTeam(sizes[i]);
    kept.filter((s): s is number => s !== null).slice(0, fresh.slots.length).forEach((s, j) => (fresh.slots[j] = s));
    return fresh;
  }) as [TeamLineup, TeamLineup];
  return { v: 1, teams };
}

/** Formasyon değişince oyuncular yeni sıraya aynı düzende yerleşir. */
export function changeFormation(team: TeamLineup, formation: string): TeamLineup {
  const length = 1 + rows(formation).reduce((a, b) => a + b, 0);
  const slots: (number | null)[] = Array.from({ length }, (_, i) => team.slots[i] ?? null);
  return { formation, slots };
}

/** Pozisyonun saha üstündeki yeri (yüzde). Takım 0 aşağıda, takım 1 yukarıda. */
export function slotPositions(team: TeamLineup, teamIndex: 0 | 1): { x: number; y: number; role: string }[] {
  const r = rows(team.formation);
  const labels = rowLabels(r.length);
  const out: { x: number; y: number; role: string }[] = [{ x: 50, y: 93, role: "Kaleci" }];
  r.forEach((count, ri) => {
    const y = r.length === 1 ? 72 : 82 - (ri * 30) / (r.length - 1);
    for (let k = 0; k < count; k++) out.push({ x: ((k + 1) * 100) / (count + 1), y, role: labels[ri] });
  });
  return teamIndex === 0 ? out : out.map((p) => ({ ...p, x: 100 - p.x, y: 100 - p.y }));
}

function rowLabels(count: number): string[] {
  if (count === 1) return ["Saha"];
  if (count === 2) return ["Defans", "Forvet"];
  if (count === 3) return ["Defans", "Orta saha", "Forvet"];
  return ["Defans", "Orta saha", "Ofansif orta saha", "Forvet"];
}

/** WhatsApp'a yapıştırılacak metin. */
export function shareText(lineup: Lineup, names: Map<number, string>, title: string): string {
  const lines = [`⚽ ${title}`];
  const placed = new Set<number>();
  lineup.teams.forEach((team, ti) => {
    const positions = slotPositions(team, 0);
    lines.push("", `${ti === 0 ? "🟢" : "⚪"} ${TEAM_NAMES[ti]} (${team.formation})`);
    const groups = new Map<string, string[]>();
    team.slots.forEach((seat, i) => {
      if (seat === null) return;
      placed.add(seat);
      const role = positions[i]?.role ?? "Saha";
      groups.set(role, [...(groups.get(role) ?? []), names.get(seat) ?? "?"]);
    });
    for (const [role, list] of groups) lines.push(`${role}: ${list.join(", ")}`);
  });
  const bench = [...names.keys()].filter((s) => !placed.has(s)).map((s) => names.get(s));
  if (bench.length > 0) lines.push("", `Yedek: ${bench.join(", ")}`);
  return lines.join("\n");
}
