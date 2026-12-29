"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { logout } from "@/lib/actions/auth";
import { unsubscribePush } from "@/lib/actions/push";
import SoccerBall from "@/components/SoccerBall";
import FeedbackButton from "@/components/FeedbackButton";
import { CalendarIcon, ClipboardIcon, CloseIcon, MenuIcon, ShieldIcon, UserIcon } from "@/components/icons";

const LINKS = [
  { href: "/", label: "Takvim", Icon: CalendarIcon },
  { href: "/reservations", label: "Rezervasyonlarım", Icon: ClipboardIcon },
  { href: "/profile", label: "Profil", Icon: UserIcon },
];

/** Çıkışta bu cihazın bildirimi de kapanır: ortak bilgisayarda sonraki kişi eskisinin bildirimlerini görmesin. */
async function leave() {
  const dropPush = async () => {
    const reg = await navigator.serviceWorker?.getRegistration("/");
    const sub = await reg?.pushManager?.getSubscription();
    if (!sub) return;
    await unsubscribePush({ endpoint: sub.endpoint });
    await sub.unsubscribe();
  };
  await Promise.race([dropPush().catch(() => undefined), new Promise((done) => setTimeout(done, 2500))]);
  await logout();
}

/**
 * Tenis sitesiyle aynı düzen: tam genişlik; menü düğmesi en solda, başlık ortada,
 * geri bildirim en sağda. Menü açılınca arka plan kararır ve bulanıklaşır.
 */
export default function AppHeader({ name, isAdmin }: { name: string; isAdmin: boolean }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const links = isAdmin ? [...LINKS, { href: "/admin", label: "Yönetim", Icon: ShieldIcon }] : LINKS;

  useEffect(() => setOpen(false), [pathname]);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <header className="grid w-full grid-cols-[1fr_auto_1fr] items-center px-[clamp(16px,3vw,40px)] pb-4 pt-[max(16px,env(safe-area-inset-top))]">
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Menüyü aç"
        aria-expanded={open}
        aria-controls="side-menu"
        className="grid h-10 w-10 place-items-center justify-self-start rounded-lg text-chalk hover:bg-pitch-800"
      >
        <MenuIcon />
      </button>
      <Link href="/" className="whitespace-nowrap px-2 font-display text-[24px] font-semibold tracking-wide text-chalk sm:text-[34px]">
        Saha Rezervasyon
      </Link>
      <div className="justify-self-end">
        <FeedbackButton />
      </div>

      {open && (
        <div className="fixed inset-0 z-40 bg-overlay backdrop-blur-[6px] backdrop-saturate-[.8]" onClick={() => setOpen(false)}>
          <nav
            id="side-menu"
            aria-label="Ana menü"
            className="fixed inset-y-0 left-0 z-50 flex w-[min(300px,86vw)] flex-col border-r border-line bg-pitch-900 px-4 py-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-6 flex items-center justify-between px-2">
              <div className="flex items-center gap-3">
                <SoccerBall size={34} />
                <span className="font-display text-2xl font-semibold tracking-wide">GTU Halısaha</span>
              </div>
              <button
                ref={closeRef}
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Menüyü kapat"
                className="grid h-9 w-9 place-items-center rounded-lg text-chalk-2 hover:bg-pitch-800 hover:text-chalk"
              >
                <CloseIcon />
              </button>
            </div>
            <ul className="space-y-1">
              {links.map(({ href, label, Icon }) => {
                const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
                return (
                  <li key={href}>
                    <Link
                      href={href}
                      aria-current={active ? "page" : undefined}
                      className={`flex items-center gap-3 rounded-xl px-3.5 py-3 font-semibold ${
                        active ? "bg-turf-soft text-turf" : "text-chalk-2 hover:bg-pitch-800 hover:text-chalk"
                      }`}
                    >
                      <Icon />
                      {label}
                    </Link>
                  </li>
                );
              })}
            </ul>
            <div className="mt-auto border-t border-line px-2 pt-4">
              <p className="mb-1 truncate text-sm text-chalk-2">{name}</p>
              <form action={leave}>
                <button type="submit" className="font-semibold text-card hover:underline">
                  Çıkış yap
                </button>
              </form>
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
