"use client";

/* Inutilizacao de numeracao da NFC-e (emissor proprio), na tela de NFC-e: numeros sem nota
   (pulados), rejeitadas ainda nao reemitidas, inutilizar uma faixa na SEFAZ e o historico com
   o XML (procInutNFe) pra guardar. Vale pra serie e o ambiente atuais da loja. */

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Ban, Download, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { FaixaNumeracao, ResumoInutilizacao } from "@/db/queries/nfceProprio";

const JUSTIFICATIVA_PADRAO = "Numeracao nao utilizada por falha na emissao da NFC-e";

function textoFaixa(f: FaixaNumeracao): string {
  return f.inicial === f.final ? `Nº ${f.inicial}` : `Nº ${f.inicial} a ${f.final}`;
}

function dataCurta(valor: string): string {
  const [data, hora] = valor.split(/[ T]/);
  const [ano, mes, dia] = data.split("-");
  return `${dia}/${mes}/${ano}${hora ? ` ${hora.slice(0, 5)}` : ""}`;
}

export function InutilizacaoNumeracao() {
  const [resumo, setResumo] = useState<ResumoInutilizacao | null>(null);
  const [faixaAberta, setFaixaAberta] = useState<FaixaNumeracao | null>(null);
  const [dialogAberto, setDialogAberto] = useState(false);

  useEffect(() => {
    let ativo = true;
    fetch("/api/nfce/inutilizacao", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (ativo && d.ok && d.ativo && d.resumo) setResumo(d.resumo);
      })
      .catch(() => {});
    return () => {
      ativo = false;
    };
  }, []);

  if (!resumo) return null;

  function abrir(faixa: FaixaNumeracao | null) {
    setFaixaAberta(faixa);
    setDialogAberto(true);
  }

  const pendencias = resumo.semNota.length + resumo.rejeitadas.length;

  return (
    <div className="space-y-4 rounded-xl border bg-card p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-medium">Inutilização de numeração</h2>
          <p className="text-sm text-muted-foreground">
            Avise a SEFAZ dos números de NFC-e que nunca vão ter nota. Série {resumo.serie}, {resumo.ambiente === 1 ? "produção" : "homologação"}.
          </p>
        </div>
        <Button variant="outline" size="sm" className="cursor-pointer rounded-full font-normal" onClick={() => abrir(null)}>
          <Ban /> Inutilizar faixa
        </Button>
      </div>

      {pendencias === 0 ? (
        <p className="rounded-lg bg-muted/50 px-3 py-2 text-sm text-muted-foreground">Nenhum número pulado. A numeração está em sequência.</p>
      ) : (
        <div className="space-y-3">
          {resumo.semNota.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-sm font-medium">Números sem nota</p>
              <p className="text-xs text-muted-foreground">Foram reservados mas não viraram nota (falha na emissão ou nota trocada por outro número).</p>
              <ul className="divide-y rounded-lg border">
                {resumo.semNota.map((f) => (
                  <li key={f.inicial} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                    <span>{textoFaixa(f)}</span>
                    <Button variant="ghost" size="sm" className="cursor-pointer font-normal text-primary" onClick={() => abrir(f)}>
                      Inutilizar
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {resumo.rejeitadas.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-sm font-medium">Notas rejeitadas ainda não reemitidas</p>
              <p className="text-xs text-muted-foreground">
                Se for emitir a nota do pedido, corrija e use &quot;Reemitir NFCe&quot; (mesmo número). Inutilize só se a nota não for mais emitida — aí o pedido passa a
                usar um número novo.
              </p>
              <ul className="divide-y rounded-lg border">
                {resumo.rejeitadas.map((r) => (
                  <li key={r.numero} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                    <div className="min-w-0">
                      <div>
                        Nº {r.numero} · Pedido {r.pedidoCodigo ?? r.pedidoId}
                        {r.pedidoCancelado && <span className="ml-1.5 rounded-full bg-red-50 px-2 py-0.5 text-xs text-red-700">pedido cancelado</span>}
                      </div>
                      {r.mensagem && <div className="truncate text-xs text-muted-foreground">{r.mensagem}</div>}
                    </div>
                    <Button variant="ghost" size="sm" className="shrink-0 cursor-pointer font-normal text-primary" onClick={() => abrir({ inicial: r.numero, final: r.numero })}>
                      Inutilizar
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {resumo.historico.length > 0 && (
        <div className="space-y-1.5 border-t pt-4">
          <p className="text-sm font-medium">Inutilizações feitas</p>
          <ul className="divide-y rounded-lg border">
            {resumo.historico.map((h) => (
              <li key={h.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                <div className="min-w-0">
                  <div>
                    {textoFaixa(h)} · {dataCurta(h.criadoEm)}
                  </div>
                  <div className="truncate text-xs text-muted-foreground">
                    Protocolo {h.protocolo} · {h.justificativa}
                  </div>
                </div>
                <a
                  href={`/api/nfce/inutilizacao/xml?id=${h.id}`}
                  className="flex h-7 shrink-0 items-center gap-1 rounded-full bg-primary/10 px-2.5 text-xs whitespace-nowrap text-primary transition-colors hover:bg-primary/15"
                >
                  <Download className="size-3.5" /> XML
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}

      <InutilizarDialog
        open={dialogAberto}
        onOpenChange={setDialogAberto}
        faixa={faixaAberta}
        serie={resumo.serie}
        producao={resumo.ambiente === 1}
        onFeito={(novo) => {
          setResumo(novo);
          setDialogAberto(false);
        }}
      />
    </div>
  );
}

type DialogProps = {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  faixa: FaixaNumeracao | null;
  serie: number;
  producao: boolean;
  onFeito: (resumo: ResumoInutilizacao) => void;
};

function InutilizarDialog(props: DialogProps) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent className="max-w-md gap-4 rounded-3xl sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Inutilizar numeração</DialogTitle>
          <DialogDescription>
            Série {props.serie}, {props.producao ? "produção" : "homologação"}. Depois de homologada na SEFAZ, a inutilização não pode ser desfeita.
          </DialogDescription>
        </DialogHeader>
        {/* Corpo montado so com o modal aberto: cada abertura comeca da faixa escolhida. */}
        {props.open && <InutilizarCorpo {...props} />}
      </DialogContent>
    </Dialog>
  );
}

function InutilizarCorpo({ faixa, onOpenChange, onFeito }: DialogProps) {
  const [inicial, setInicial] = useState(faixa ? String(faixa.inicial) : "");
  const [final, setFinal] = useState(faixa ? String(faixa.final) : "");
  const [justificativa, setJustificativa] = useState(JUSTIFICATIVA_PADRAO);
  const [enviando, setEnviando] = useState(false);

  const ini = Number(inicial);
  const fim = Number(final || inicial);
  const valido = Number.isInteger(ini) && ini > 0 && Number.isInteger(fim) && fim >= ini && justificativa.trim().length >= 15;

  async function inutilizar() {
    if (!valido) return;
    setEnviando(true);
    try {
      const res = await fetch("/api/nfce/inutilizacao", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inicial: ini, final: fim, justificativa: justificativa.trim() }),
      });
      const data = await res.json();
      if (!data.ok) {
        toast.error(data.msg ?? "Não foi possível inutilizar.");
        return;
      }
      toast.success(`Numeração inutilizada na SEFAZ. Protocolo ${data.protocolo}.`);
      onFeito(data.resumo);
    } catch {
      toast.error("Falha de conexão ao inutilizar.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="inut-inicial">Número inicial</Label>
          <Input id="inut-inicial" inputMode="numeric" value={inicial} onChange={(e) => setInicial(e.target.value.replace(/\D/g, ""))} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="inut-final">Número final</Label>
          <Input id="inut-final" inputMode="numeric" value={final} placeholder={inicial} onChange={(e) => setFinal(e.target.value.replace(/\D/g, ""))} />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="inut-just">Justificativa</Label>
        <textarea
          id="inut-just"
          value={justificativa}
          onChange={(e) => setJustificativa(e.target.value)}
          rows={3}
          maxLength={255}
          className="w-full rounded-2xl border-0 bg-muted/60 px-4 py-2.5 text-sm outline-none placeholder:text-muted-foreground/70"
        />
        <p className="text-xs text-muted-foreground">Mínimo de 15 caracteres. Vai no pedido enviado à SEFAZ.</p>
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="outline" className="cursor-pointer rounded-full font-normal" onClick={() => onOpenChange(false)} disabled={enviando}>
          Cancelar
        </Button>
        <Button className="cursor-pointer rounded-full font-normal" onClick={inutilizar} disabled={!valido || enviando}>
          {enviando && <Loader2 className="animate-spin" />}
          {enviando ? "Enviando…" : ini && fim > ini ? `Inutilizar ${fim - ini + 1} números` : "Inutilizar"}
        </Button>
      </div>
    </div>
  );
}
