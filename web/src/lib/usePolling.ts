"use client";

import { useEffect, useRef } from "react";

/*
 * Repete `fn` a cada `ms` so enquanto a aba esta visivel (aba em segundo plano/minimizada nao
 * consulta o servidor — economia de banco). Ao voltar pra aba, roda na hora pra tela nao ficar
 * desatualizada. Nao roda ao montar: quem precisa da primeira carga chama por conta propria.
 * Nao usar no que precisa avisar em segundo plano (alarme de pedido novo, fila de impressao).
 */
export function usePolling(fn: () => unknown, ms: number, ativo = true): void {
  const fnRef = useRef(fn);
  useEffect(() => {
    fnRef.current = fn;
  });

  useEffect(() => {
    if (!ativo) return;
    const visivel = () => document.visibilityState === "visible";
    const t = setInterval(() => {
      if (visivel()) void fnRef.current();
    }, ms);
    const aoVoltar = () => {
      if (visivel()) void fnRef.current();
    };
    document.addEventListener("visibilitychange", aoVoltar);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", aoVoltar);
    };
  }, [ms, ativo]);
}
