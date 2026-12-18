"use client";

/* Painel de contingencia da NFC-e (emissor proprio) nas telas de NFC-e: mostra se a loja esta
   emitindo em contingencia, quantas notas aguardam envio a SEFAZ (prazo de 24 h), as rejeitadas
   depois do envio (a corrigir e reemitir) e o botao "Transmitir agora". Some quando nao ha nada. */

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { CloudOff, Loader2, RefreshCw, TriangleAlert } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import type { ResumoContingencia } from "@/db/queries/nfceProprio";

const PRAZO_HORAS = 24;

function dataHoraCurta(valor: string): string {
  const d = new Date(valor.includes("T") ? valor : valor.replace(" ", "T"));
  if (Number.isNaN(d.getTime())) return valor;
  return d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

/** Horas desde a pendente mais antiga (criado_em vem na hora da loja, lido como hora local). */
function horasDesde(valor: string): number {
  const d = new Date(valor.replace(" ", "T"));
  return Number.isNaN(d.getTime()) ? 0 : (Date.now() - d.getTime()) / 3_600_000;
}

export function ContingenciaPainel({ onTransmitido }: { onTransmitido?: () => void }) {
  const [resumo, setResumo] = useState<ResumoContingencia | null>(null);
  const [transmitindo, setTransmitindo] = useState(false);

  useEffect(() => {
    let ativo = true;
    fetch("/api/nfce/contingencia", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (ativo && d.ok && d.ativo) setResumo(d.resumo);
      })
      .catch(() => {});
    return () => {
      ativo = false;
    };
  }, []);

  async function transmitir() {
    setTransmitindo(true);
    try {
      const res = await fetch("/api/nfce/contingencia", { method: "POST" });
      const d = await res.json();
      if (!d.ok) {
        toast.error(d.msg ?? "Não foi possível transmitir agora.");
        return;
      }
      setResumo(d.resumo);
      const t = d.transmissao as { autorizadas: number; rejeitadas: number; pendentes: number; sefazFora: boolean };
      if (t.sefazFora) toast.error("A SEFAZ continua sem responder. As notas seguem guardadas e serão enviadas assim que ela voltar.");
      else if (t.autorizadas === 0 && t.rejeitadas === 0) toast.info("Nenhuma nota pendente de envio.");
      else toast.success(`${t.autorizadas} autorizada(s)${t.rejeitadas ? `, ${t.rejeitadas} rejeitada(s)` : ""}.`);
      onTransmitido?.();
    } catch {
      toast.error("Falha de conexão ao transmitir.");
    } finally {
      setTransmitindo(false);
    }
  }

  if (!resumo || (!resumo.simulacao && !resumo.emContingenciaDesde && resumo.pendentes === 0 && resumo.rejeitadas.length === 0)) return null;

  const horas = resumo.maisAntiga ? horasDesde(resumo.maisAntiga) : 0;
  const prazoPerto = resumo.pendentes > 0 && horas >= PRAZO_HORAS - 4;

  return (
    <Card className="rounded-2xl border-amber-300 bg-amber-50/60">
      <CardContent className="space-y-3 py-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-700">
              <CloudOff size={16} />
            </div>
            <div className="space-y-0.5">
              <div className="text-sm font-medium">
                {resumo.emContingenciaDesde ? `NFC-e em contingência desde ${dataHoraCurta(resumo.emContingenciaDesde)}` : "NFC-e emitidas em contingência"}
              </div>
              <p className="text-xs text-muted-foreground">
                {resumo.pendentes > 0
                  ? `${resumo.pendentes} ${resumo.pendentes === 1 ? "nota aguardando" : "notas aguardando"} envio à SEFAZ${resumo.maisAntiga ? ` (a mais antiga é de ${dataHoraCurta(resumo.maisAntiga)})` : ""}. O envio é automático quando a SEFAZ voltar; o prazo é de ${PRAZO_HORAS} h.`
                  : resumo.emContingenciaDesde
                    ? "A SEFAZ não estava respondendo. As próximas notas tentam o envio normal primeiro."
                    : "Nenhuma nota em contingência no momento."}
              </p>
              {resumo.simulacao && (
                <p className="text-xs font-medium text-amber-800">
                  Teste ligado: a SEFAZ está sendo simulada fora do ar (só em homologação). O envio só acontece depois de desligar o teste no suporte.
                </p>
              )}
              {prazoPerto && (
                <p className="flex items-center gap-1 text-xs font-medium text-red-700">
                  <TriangleAlert className="size-3.5" /> Prazo de {PRAZO_HORAS} h perto do fim. Tente transmitir agora.
                </p>
              )}
            </div>
          </div>
          {resumo.pendentes > 0 && (
            <Button variant="outline" size="sm" className="cursor-pointer rounded-full bg-white font-normal" onClick={transmitir} disabled={transmitindo}>
              {transmitindo ? <Loader2 className="animate-spin" /> : <RefreshCw />} {transmitindo ? "Transmitindo…" : "Transmitir agora"}
            </Button>
          )}
        </div>

        {resumo.rejeitadas.length > 0 && (
          <div className="rounded-xl border border-red-200 bg-white p-3">
            <p className="text-sm font-medium text-red-700">
              {resumo.rejeitadas.length === 1 ? "1 nota de contingência rejeitada" : `${resumo.rejeitadas.length} notas de contingência rejeitadas`} depois do envio
            </p>
            <p className="mb-2 text-xs text-muted-foreground">Corrija o motivo (ex.: cadastro fiscal do produto) e use &quot;Reemitir NFCe&quot; no pedido. A nota sai de novo com o mesmo número.</p>
            <ul className="space-y-1 text-xs">
              {resumo.rejeitadas.map((r) => (
                <li key={r.pedidoId}>
                  <span className="font-medium">Pedido {r.pedidoCodigo ?? r.pedidoId}</span>
                  {r.numero ? ` · NFC-e nº ${r.numero}` : ""}
                  {r.mensagem ? <span className="text-muted-foreground"> · {r.mensagem}</span> : null}
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
