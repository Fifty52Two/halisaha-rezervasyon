import Image from "next/image";

/** Logo topu: gerçek top fotoğrafı, arka planı şeffaf. Aynı top sekme ikonunda (app/icon.png) ve langırt masasında. */
export default function SoccerBall({ size = 34, className }: { size?: number; className?: string }) {
  return <Image src="/top.webp" alt="" width={size} height={size} unoptimized priority className={className} />;
}
