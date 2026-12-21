"use client";

// Gün seçici: her gün bir formanın sırtı. Üstte isim yerine gün, numara = ayın günü.
// Seçili gün = turf renkli forma. Kullanıcının o gün rezervasyonu varsa sol kolda altın kaptan bandı.
type Props = {
  dayShort: string;      // "PZT"
  dayNum: number;        // 16
  month: string;         // "Kas"
  selected?: boolean;
  hasMyReservation?: boolean;
  isToday?: boolean;
  onClick?: () => void;
};

const JERSEY =
  "M34 4 Q48 12 62 4 L78 9 L94 24 L84 40 L74 34 L74 98 Q74 102 70 102 L26 102 Q22 102 22 98 L22 34 L12 40 L2 24 L18 9 Z";

export default function JerseyDayChip({ dayShort, dayNum, month, selected, hasMyReservation, isToday, onClick }: Props) {
  const ink = selected ? "var(--turf-ink)" : "var(--chalk)";
  return (
    <button
      type="button"
      className={`jchip${selected ? " is-selected" : ""}`}
      aria-pressed={selected}
      aria-label={`${dayNum} ${month} ${dayShort}${hasMyReservation ? ", rezervasyonun var" : ""}${isToday ? ", bugün" : ""}`}
      onClick={onClick}
    >
      <svg viewBox="0 0 96 104" aria-hidden="true">
        <path d={JERSEY} fill={selected ? "var(--turf)" : "var(--pitch-800)"}
              stroke={selected ? "none" : "var(--line-strong)"} strokeWidth="1.5" />
        <path d="M34 4 Q48 12 62 4" fill="none" stroke={ink} strokeOpacity=".35" strokeWidth="2" />
        {hasMyReservation && <polygon points="4,22 10,15 20,31 13.5,36.5" fill="var(--armband)" />}
        <text x="48" y="32" textAnchor="middle" fill={ink} fontSize="11" fontWeight="700" letterSpacing="1.5" opacity=".85">
          {dayShort.toLocaleUpperCase("tr-TR")}
        </text>
        <text x="48" y="80" textAnchor="middle" fill={ink} fontSize="44" fontWeight="700" className="jchip-num">
          {dayNum}
        </text>
      </svg>
      <span className="jchip-month">{month}</span>
      {isToday && <span className="jchip-today" />}
    </button>
  );
}
