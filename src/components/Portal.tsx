"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * Pencereleri (dialog) doğrudan <body>'ye çizer. Gerekli, çünkü `backdrop-filter` (cam paneller)
 * kullanan bir ata, içindeki `position: fixed` öğeler için yeni bir kapsayıcı olur: pencere tam ekran
 * yerine o panelin içine sıkışır, sonraki öğelerin altında kalır ve kaydırılamaz.
 * Açıkken sayfanın arkası kaydırılmaz.
 */
export default function Portal({ children }: { children: ReactNode }) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
    };
  }, []);

  return mounted ? createPortal(children, document.body) : null;
}
