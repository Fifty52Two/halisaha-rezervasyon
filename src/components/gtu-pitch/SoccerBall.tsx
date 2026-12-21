"use client";

// Klasik siyah-beyaz beşgen parçalı top. Emoji yerine logo olarak kullan.
import { useId } from "react";

export default function SoccerBall({ size = 34, className }: { size?: number; className?: string }) {
  const id = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" className={className} role="img" aria-label="Futbol topu">
      <defs><clipPath id={id}><circle cx="50" cy="50" r="46" /></clipPath></defs>
      <circle cx="50" cy="50" r="46" fill="#F1F1EC"/>
<g clipPath={`url(#${id})`}>
<g fill="#1C1C1A"><polygon points="50.0,37.5 61.9,46.1 57.3,60.1 42.7,60.1 38.1,46.1" /><polygon points="50.0,24.0 37.6,15.0 42.4,0.5 57.6,0.5 62.4,15.0" /><polygon points="74.7,42.0 79.4,27.4 94.7,27.4 99.5,42.0 87.1,50.9" /><polygon points="65.3,71.0 80.6,71.0 85.3,85.6 72.9,94.6 60.6,85.6" /><polygon points="34.7,71.0 39.4,85.6 27.1,94.6 14.7,85.6 19.4,71.0" /><polygon points="25.3,42.0 12.9,50.9 0.5,42.0 5.3,27.4 20.6,27.4" /></g>
<g stroke="#1C1C1A" strokeWidth="2.2" strokeLinecap="round"><line x1="50.0" y1="37.5" x2="50.0" y2="24.0" /><line x1="61.9" y1="46.1" x2="74.7" y2="42.0" /><line x1="57.3" y1="60.1" x2="65.3" y2="71.0" /><line x1="42.7" y1="60.1" x2="34.7" y2="71.0" /><line x1="38.1" y1="46.1" x2="25.3" y2="42.0" /><line x1="62.4" y1="15.0" x2="79.4" y2="27.4" /><line x1="87.1" y1="50.9" x2="80.6" y2="71.0" /><line x1="60.6" y1="85.6" x2="39.4" y2="85.6" /><line x1="19.4" y1="71.0" x2="12.9" y2="50.9" /><line x1="20.6" y1="27.4" x2="37.6" y2="15.0" /></g>
</g>
<circle cx="50" cy="50" r="46" fill="none" stroke="#1C1C1A" strokeWidth="3"/>
    </svg>
  );
}
