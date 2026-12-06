"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "cn";

/**
 * Cabecalho fixo das telas do painel: fica preso no topo ao rolar e ganha efeito de vidro
 * quando a pagina sai do topo. Uso:
 *
 *   const { sentinelaRef, rolou } = useCabecalhoFixo();
 *   <div ref={sentinelaRef} aria-hidden className="-mb-4 h-0" />   // anula o gap do container
 *   <div className={cabecalhoFixoClass(rolou)}>...</div>
 *
 * O container da pagina deve ter p-4 md:p-6 (as margens negativas abaixo cobrem esse padding).
 */
export function useCabecalhoFixo() {
  const sentinelaRef = useRef<HTMLDivElement>(null);
  const [rolou, setRolou] = useState(false);
  useEffect(() => {
    const el = sentinelaRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(([entry]) => setRolou(!entry.isIntersecting));
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  return { sentinelaRef, rolou };
}

/** No celular fica logo abaixo da barra superior do app-shell; no desktop, colado no topo. */
export function cabecalhoFixoClass(rolou: boolean, className?: string) {
  return cn(
    "sticky top-[calc(max(0.5rem,env(safe-area-inset-top))+3.25rem+1px)] z-20 -mx-4 -mt-4 px-4 pt-4 pb-3 transition-[background-color,box-shadow,backdrop-filter] duration-200 md:top-0 md:-mx-6 md:-mt-6 md:px-6 md:pt-6",
    rolou
      ? "bg-background/60 shadow-[0_8px_24px_-12px_rgb(0_0_0/0.12)] backdrop-blur-xl backdrop-saturate-150"
      : "bg-background",
    className,
  );
}
