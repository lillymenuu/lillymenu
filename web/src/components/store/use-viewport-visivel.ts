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
