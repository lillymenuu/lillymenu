"use client";

import { useEffect, useState } from "react";

export type ViewportVisivel = { topo: number; altura: number };

/* Modais da loja no iPhone (Safari):
   - com o teclado aberto so o visual viewport encolhe/rola; um painel com bottom:0 ou h-dvh fica
     preso no layout viewport e parte dele (ou a pagina) fica atras do teclado. Devolve a area
     VISIVEL (visualViewport.offsetTop e height) pra ancorar o painel nela. (window.innerHeight
     nao serve: no iOS ele ja acompanha o visual viewport.)
   - overflow:hidden no html/body (scroll lock do Base UI) e ignorado pelo iOS: o cardapio de
     tras continua rolando. Trava com body position:fixed e devolve a rolagem ao fechar. */
export function useViewportVisivel(ativo: boolean): ViewportVisivel | null {
  const [visivel, setVisivel] = useState<ViewportVisivel | null>(null);
  useEffect(() => {
    if (!ativo || typeof window === "undefined") return;
    const body = document.body;
    const scrollY = window.scrollY;
    const anterior = { position: body.style.position, top: body.style.top, left: body.style.left, right: body.style.right, width: body.style.width };
    Object.assign(body.style, { position: "fixed", top: `-${scrollY}px`, left: "0", right: "0", width: "100%" });

    const vv = window.visualViewport;
    const atualizar = () => vv && setVisivel({ topo: Math.round(vv.offsetTop), altura: Math.round(vv.height) });
    atualizar();
    vv?.addEventListener("resize", atualizar);
    vv?.addEventListener("scroll", atualizar);
    return () => {
      vv?.removeEventListener("resize", atualizar);
      vv?.removeEventListener("scroll", atualizar);
      Object.assign(body.style, anterior);
      window.scrollTo(0, scrollY);
      setVisivel(null);
    };
  }, [ativo]);
  return visivel;
}

/* iOS com o teclado aberto deixa arrastar (pan) a area visivel mesmo com o body travado, e o modal
   "anda" junto. Enquanto ativo, bloqueia o arrasto fora da area rolavel e, dentro dela, quando ja
   esta no topo/fim (ou nao tem o que rolar) — e ai que o gesto vazava para a pagina. */
export function useBloquearArrasto(ativo: boolean, areaRolavel: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!ativo || typeof window === "undefined") return;
    let inicioY = 0;
    const aoIniciar = (e: TouchEvent) => {
      inicioY = e.touches[0]?.clientY ?? 0;
    };
    const aoMover = (e: TouchEvent) => {
      if (e.touches.length > 1) return; // pinca/zoom
      const area = areaRolavel.current;
      const alvo = e.target as Node | null;
      if (!area || !alvo || !area.contains(alvo)) {
        if (e.cancelable) e.preventDefault();
        return;
      }
      const y = e.touches[0]?.clientY ?? 0;
      const dy = y - inicioY; // > 0: dedo descendo (rolando pra cima); medido desde o ultimo movimento
      inicioY = y;
      const noTopo = area.scrollTop <= 0;
      const noFim = Math.ceil(area.scrollTop + area.clientHeight) >= area.scrollHeight;
      if ((noTopo && dy > 0) || (noFim && dy < 0)) {
        if (e.cancelable) e.preventDefault();
      }
    };
    document.addEventListener("touchstart", aoIniciar, { passive: true });
    document.addEventListener("touchmove", aoMover, { passive: false });
    return () => {
      document.removeEventListener("touchstart", aoIniciar);
      document.removeEventListener("touchmove", aoMover);
    };
  }, [ativo, areaRolavel]);
}
