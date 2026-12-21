"use client";

// Diziliş ekranı: langırt masası, köşeden bakış.
// Üst üste binme sorunu burada kökten çözülür: oyuncular serbest x/y yerine
// çubuklara (rod) dizilir ve her çubukta eşit aralıklı slotlara yerleşir.
// Bir oyuncuya, sonra diğerine tıklayınca yer değiştirirler.
import { useMemo, useState } from "react";
import "./foosball.css";

export type Player = { id: string; name: string };
type Team = "a" | "b";
type Props = {
  teamA: Player[];
  teamB: Player[];
  onSwap?: (aId: string, bId: string) => void; // sıralamayı kaydetmek için
};

const initials = (n: string) =>
  n.trim().split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toLocaleUpperCase("tr-TR");
const shortName = (n: string) => {
  const p = n.trim().split(/\s+/);
  return p.length > 1 ? `${p[0]} ${p[p.length - 1][0].toLocaleUpperCase("tr-TR")}.` : p[0];
};

// 1 kaleci + kalanı defans/orta/forvet çubuklarına dağıt (5–7 kişilik takım için)
function toRods(team: Player[]): Player[][] {
  const rest = team.length - 1;
  const def = Math.floor(rest / 3) + (rest % 3 > 0 ? 1 : 0);
  const fwd = Math.floor(rest / 3) + (rest % 3 > 1 ? 1 : 0);
  const mid = rest - def - fwd;
  const counts = [1, def, mid, fwd];
  let i = 0;
  return counts.map((c) => team.slice(i, (i += c)));
}

// Gerçek langırttaki gibi takımların çubukları iç içe geçer
const ROD_ORDER: [Team, number][] = [
  ["a", 0], ["a", 1], ["b", 3], ["a", 2], ["b", 2], ["a", 3], ["b", 1], ["b", 0],
];

export default function FoosballLineup({ teamA, teamB, onSwap }: Props) {
  const [picked, setPicked] = useState<string | null>(null);
  const rods = useMemo(() => ({ a: toRods(teamA), b: toRods(teamB) }), [teamA, teamB]);

  const handlePick = (id: string) => {
    if (!picked) return setPicked(id);
    if (picked !== id) onSwap?.(picked, id);
    setPicked(null);
  };

  return (
    <div className="fb-stage">
      <div className="fb-table" role="group" aria-label="Diziliş">
        <div className="fb-lines" />
        <div className="fb-goal top" />
        <div className="fb-goal bottom" />
        {ROD_ORDER.map(([team, r], idx) => {
          const players = rods[team][r] ?? [];
          return (
            <div key={`${team}${r}`} className="fb-rod" style={{ top: `${((idx + 0.5) / ROD_ORDER.length) * 100}%` }}>
              <div className="fb-bar" />
              <div className="fb-handle left" />
              <div className="fb-handle right" />
              {players.map((p, j) => (
                <button
                  key={p.id}
                  type="button"
                  className={`fb-fig ${team}${picked === p.id ? " is-picked" : ""}`}
                  style={{ left: `${((j + 1) / (players.length + 1)) * 100}%` }}
                  onClick={() => handlePick(p.id)}
                  aria-label={`${p.name}${picked === p.id ? ", seçildi" : ""}`}
                >
                  <span className="fb-body">{initials(p.name)}</span>
                  <span className="fb-label">{shortName(p.name)}</span>
                </button>
              ))}
            </div>
          );
        })}
      </div>
      <p className="fb-hint">Yer değiştirmek için iki oyuncuya sırayla dokun.</p>
    </div>
  );
}
