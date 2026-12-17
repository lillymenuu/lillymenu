"use client";

/* Monitor de contingencia da NFC-e (emissor proprio), montado no layout do painel: enquanto houver
   nota emitida em contingencia (ou processando), pede ao servidor pra transmitir a cada 3 min; sem
   pendencia, confere a cada 10 min. Avisa quando notas forem autorizadas ou rejeitadas. */

import { useEffect } from "react";
import { toast } from "sonner";

type Resposta = { ok: boolean; ativo?: boolean; transmissao?: { autorizadas: number; rejeitadas: number; pendentes: number; sefazFora: boolean } | null };

const COM_PENDENTE_MS = 3 * 60_000;
const SEM_PENDENTE_MS = 10 * 60_000;

export function ContingenciaMonitor() {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let parado = false;

    async function sincronizar() {
      let proximo = SEM_PENDENTE_MS;
      try {
        const res = await fetch("/api/nfce/contingencia/sincronizar", { method: "POST" });
        const data: Resposta = await res.json();
        if (!data.ok || data.ativo === false) return; // sem emissor proprio/permissao: para de conferir
        const t = data.transmissao;
        if (t) {
          if (t.autorizadas > 0) toast.success(t.autorizadas === 1 ? "1 NFC-e de contingência foi autorizada pela SEFAZ." : `${t.autorizadas} NFC-e de contingência foram autorizadas pela SEFAZ.`);
          if (t.rejeitadas > 0)
            toast.error(t.rejeitadas === 1 ? "1 NFC-e de contingência foi rejeitada pela SEFAZ." : `${t.rejeitadas} NFC-e de contingência foram rejeitadas pela SEFAZ.`, {
              description: "Corrija e reemita pelo pedido (mesmo número). A lista está em Notas emitidas.",
              duration: 15_000,
            });
          if (t.pendentes > 0) proximo = COM_PENDENTE_MS;
        }
      } catch {
        proximo = COM_PENDENTE_MS;
      }
      if (!parado) timer = setTimeout(sincronizar, proximo);
    }

    timer = setTimeout(sincronizar, 15_000);
    return () => {
      parado = true;
      clearTimeout(timer);
    };
  }, []);

  return null;
}
