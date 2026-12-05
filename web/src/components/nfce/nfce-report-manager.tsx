"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Check, Copy, FileDown, Loader2, Printer, FileText } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DateRangePicker } from "@/components/order-list/date-range-picker";
import { imprimirDanfeNfce, mensagemErroQZ } from "@/lib/impressao-qz";
import { cn } from "cn";
import {
  FILTROS_STATUS,
  PAGAMENTO_LABELS,
  STATUS_NFCE_INFO,
  contarPorFiltro,
  filtrarPorStatus,
  formatBRL,
  formatDataHora,
  resumir,
  type FiltroStatus,
  type NotaRelatorio,
} from "@/lib/nfceRelatorio";

type Dados = { notas: NotaRelatorio[]; inicio: string; fim: string };

const PERIODO_ITEMS: Record<string, string> = {
  hoje: "Hoje",
  "7dias": "Últimos 7 dias",
  "30dias": "Últimos 30 dias",
  customizado: "Personalizado",
};

function pct(v: number): string {
  return `${v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
}

function Kpi({ rotulo, valor, detalhe, destaque }: { rotulo: string; valor: string; detalhe?: string; destaque?: boolean }) {
  return (
    <Card className="gap-1 rounded-2xl px-5 py-4 shadow-none">
      <p className="text-xs text-muted-foreground">{rotulo}</p>
      <p className={cn("text-2xl font-semibold tracking-tight tabular-nums", destaque && "text-primary")}>{valor}</p>
      {detalhe ? <p className="text-xs text-muted-foreground">{detalhe}</p> : <p className="text-xs text-transparent select-none">.</p>}
    </Card>
  );
}

export function NfceReportManager({ dadosIniciais }: { dadosIniciais: Dados }) {
  const [periodo, setPeriodo] = useState("hoje");
  const [dataIni, setDataIni] = useState(dadosIniciais.inicio.slice(0, 10));
  const [dataFim, setDataFim] = useState(dadosIniciais.fim.slice(0, 10));
  const [filtroStatus, setFiltroStatus] = useState<FiltroStatus>("todas");
  const [dados, setDados] = useState(dadosIniciais);
  const [carregando, setCarregando] = useState(false);
  const primeiraRenderRef = useRef(true);
  const [imprimindo, setImprimindo] = useState<number | null>(null);
  const [copiada, setCopiada] = useState<string | null>(null);

  async function copiarChave(chave: string) {
    try {
      await navigator.clipboard.writeText(chave);
      setCopiada(chave);
      toast.success("Chave copiada.");
      setTimeout(() => setCopiada((c) => (c === chave ? null : c)), 2000);
    } catch {
      toast.error("Não foi possível copiar a chave.");
    }
  }

  const contagem = useMemo(() => contarPorFiltro(dados.notas), [dados.notas]);
  const notas = useMemo(() => filtrarPorStatus(dados.notas, filtroStatus), [dados.notas, filtroStatus]);
  /* Indicadores do periodo inteiro (autorizadas x canceladas), independentes do filtro de status da lista. */
  const resumo = useMemo(() => resumir(dados.notas), [dados.notas]);
  const cargaPct = resumo.valorComTributos > 0 ? (resumo.tributos.total / resumo.valorComTributos) * 100 : 0;
  const semTributos = resumo.autorizadas - resumo.autorizadasComTributos;

  const paramsExport = useMemo(() => {
    const qs = new URLSearchParams({ periodo, status: filtroStatus });
    if (periodo === "customizado") {
      qs.set("data_ini", dataIni);
      qs.set("data_fim", dataFim);
    }
    return qs.toString();
  }, [periodo, dataIni, dataFim, filtroStatus]);

  /* Nota do emissor proprio: DANFE em ESC/POS na termica dos pedidos (QZ Tray). Nota de
     provedor externo (PlugNotas/Focus) so tem o PDF deles: abre numa aba. */
  async function imprimir(pedidoId: number, pdfUrl: string) {
    if (!pdfUrl.startsWith("/api/nfce/danfe")) {
      window.open(pdfUrl, "_blank", "noreferrer");
      return;
    }
    setImprimindo(pedidoId);
    try {
      toast.success(await imprimirDanfeNfce(pedidoId));
    } catch (e) {
      toast.error(mensagemErroQZ(e), { action: { label: "Abrir PDF", onClick: () => window.open(pdfUrl, "_blank", "noreferrer") } });
    } finally {
      setImprimindo(null);
    }
  }

  async function carregar() {
    setCarregando(true);
    try {
      const qs = new URLSearchParams({ periodo });
      if (periodo === "customizado") {
        qs.set("data_ini", dataIni);
        qs.set("data_fim", dataFim);
      }
      const res = await fetch(`/api/nfce/relatorio?${qs.toString()}`, { cache: "no-store" });
      const data = await res.json();
      if (!data.ok) {
        toast.error(data.msg ?? "Erro ao carregar o relatório.");
        return;
      }
      setDados(data);
    } catch {
      toast.error("Erro ao carregar o relatório.");
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => {
    if (primeiraRenderRef.current) {
      primeiraRenderRef.current = false;
      return;
    }
    carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [periodo, dataIni, dataFim]);

  const tributos = resumo.tributos;
  const esferas = [
    { nome: "Federal", valor: tributos.federal, cor: "bg-primary" },
    { nome: "Estadual", valor: tributos.estadual, cor: "bg-primary/55" },
    { nome: "Municipal", valor: tributos.municipal, cor: "bg-primary/25" },
  ].filter((e) => e.nome !== "Municipal" || e.valor > 0);

  return (
    <div className="flex w-full flex-col gap-5 p-4 md:p-6">
      {/* Cabecalho + filtros de periodo */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-xl font-semibold">Relatório NFC-e</h1>
          <p className="text-sm text-muted-foreground">Notas fiscais de consumidor emitidas pela sua loja e os tributos de cada venda.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select items={PERIODO_ITEMS} value={periodo} onValueChange={(v) => setPeriodo(v ?? "hoje")}>
            <SelectTrigger className="w-44 rounded-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(PERIODO_ITEMS).map(([value, label]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {periodo === "customizado" ? (
            <DateRangePicker
              dataIni={dataIni}
              dataFim={dataFim}
              onChange={(ini, fim) => {
                setDataIni(ini);
                setDataFim(fim);
              }}
            />
          ) : (
            <span className="flex h-8 items-center rounded-full border border-input px-3 text-xs text-muted-foreground tabular-nums">
              {formatDataHora(dados.inicio).slice(0, 10)} — {formatDataHora(dados.fim).slice(0, 10)}
            </span>
          )}
          <Button variant="outline" className="gap-1.5 rounded-full font-normal" nativeButton={false} render={<a href={`/api/nfce/relatorio/pdf?${paramsExport}`} />}>
            <FileDown className="size-4" /> Exportar PDF
          </Button>
        </div>
      </div>

      {/* Indicadores */}
      <div className={cn("grid grid-cols-2 gap-3 transition-opacity lg:grid-cols-4", carregando && "opacity-50")}>
        <Kpi rotulo="Notas autorizadas" valor={String(resumo.autorizadas)} detalhe={`de ${dados.notas.length} ${dados.notas.length === 1 ? "nota no período" : "notas no período"}`} />
        <Kpi rotulo="Valor autorizado" valor={formatBRL(resumo.valorAutorizado)} />
        <Kpi
          rotulo="Tributos aproximados"
          valor={formatBRL(tributos.total)}
          detalhe={tributos.total > 0 ? `${pct(cargaPct)} do valor das vendas` : "Sem tributos informados"}
          destaque
        />
        <Kpi rotulo="Canceladas" valor={String(resumo.canceladas)} detalhe={resumo.canceladas > 0 ? formatBRL(resumo.valorCancelado) : undefined} />
      </div>

      {/* Tributos por esfera */}
      <Card className={cn("gap-4 rounded-2xl px-5 py-5 shadow-none transition-opacity", carregando && "opacity-50")}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <p className="text-sm font-medium">Tributos por esfera</p>
            <p className="text-xs text-muted-foreground">Valores aproximados das notas autorizadas · Lei 12.741/2012, tabela IBPT</p>
          </div>
          <p className="text-sm text-muted-foreground tabular-nums">
            Total <span className="font-medium text-foreground">{formatBRL(tributos.total)}</span>
          </p>
        </div>
        {tributos.total > 0 ? (
          <>
            <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted">
              {esferas.map((e) => (
                <div key={e.nome} className={cn("h-full transition-[width] duration-500", e.cor)} style={{ width: `${(e.valor / tributos.total) * 100}%` }} />
              ))}
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {esferas.map((e) => (
                <div key={e.nome} className="flex items-center gap-2.5">
                  <span className={cn("size-2.5 shrink-0 rounded-full", e.cor)} />
                  <div className="min-w-0">
                    <p className="text-xs text-muted-foreground">{e.nome}</p>
                    <p className="text-sm font-medium tabular-nums">
                      {formatBRL(e.valor)} <span className="font-normal text-muted-foreground">· {pct((e.valor / tributos.total) * 100)}</span>
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">Nenhuma nota autorizada com tributos informados neste período.</p>
        )}
        {semTributos > 0 && (
          <p className="text-xs text-muted-foreground">
            {semTributos} {semTributos === 1 ? "nota autorizada não traz" : "notas autorizadas não trazem"} os tributos no sistema (emitidas por provedor externo) e
            {semTributos === 1 ? " ficou" : " ficaram"} fora deste total.
          </p>
        )}
      </Card>

      {/* Lista com filtro de status */}
      <Card className="gap-0 rounded-2xl py-0 shadow-none">
        <div className="flex flex-wrap gap-1.5 border-b px-4 py-3">
          {FILTROS_STATUS.map((f) => {
            const ativo = filtroStatus === f.id;
            const n = contagem[f.id];
            if (f.id !== "todas" && n === 0 && !ativo) return null;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setFiltroStatus(f.id)}
                className={cn(
                  "flex h-8 items-center gap-1.5 rounded-full px-3 text-sm transition-colors",
                  ativo ? "bg-foreground text-background" : "text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
              >
                {f.label}
                <span className={cn("text-xs tabular-nums", ativo ? "text-background/70" : "text-muted-foreground/70")}>{n}</span>
              </button>
            );
          })}
        </div>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="pl-5 font-normal text-muted-foreground">Data</TableHead>
                <TableHead className="font-normal text-muted-foreground">Pedido</TableHead>
                <TableHead className="font-normal text-muted-foreground">NFC-e</TableHead>
                <TableHead className="font-normal text-muted-foreground">Chave de acesso</TableHead>
                <TableHead className="font-normal text-muted-foreground">Status</TableHead>
                <TableHead className="font-normal text-muted-foreground">Pagamento</TableHead>
                <TableHead className="text-right font-normal text-muted-foreground">Tributos</TableHead>
                <TableHead className="text-right font-normal text-muted-foreground">Valor</TableHead>
                <TableHead className="pr-5 text-right font-normal text-muted-foreground">
                  <span className="sr-only">Ações</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {carregando ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <TableRow key={i}>
                    <TableCell colSpan={9} className="px-5">
                      <div className="h-5 w-full animate-pulse rounded-md bg-muted" />
                    </TableCell>
                  </TableRow>
                ))
              ) : notas.length === 0 ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={9} className="py-14 text-center text-sm text-muted-foreground">
                    Nenhuma nota {filtroStatus === "todas" ? "" : "com esse status "}no período selecionado.
                  </TableCell>
                </TableRow>
              ) : (
                notas.map((n) => {
                  const info = STATUS_NFCE_INFO[n.status] ?? STATUS_NFCE_INFO.erro;
                  return (
                    <TableRow key={n.pedidoId}>
                      <TableCell className="pl-5 whitespace-nowrap text-muted-foreground tabular-nums">{formatDataHora(n.criadoEm)}</TableCell>
                      <TableCell className="font-medium">{n.pedidoCodigo ?? `#${n.pedidoId}`}</TableCell>
                      <TableCell className="whitespace-nowrap tabular-nums">
                        {n.numero ? (
                          <>
                            {Number(n.numero) || n.numero}
                            {n.serie ? <span className="text-muted-foreground"> / {n.serie}</span> : null}
                          </>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell>
                        {n.chave ? (
                          <div className="flex items-center gap-1">
                            <div className="min-w-0">
                              <p className="max-w-44 truncate font-mono text-xs" title={n.chave}>
                                {n.chave}
                              </p>
                              {n.protocolo ? <p className="text-[11px] whitespace-nowrap text-muted-foreground tabular-nums">Protocolo {n.protocolo}</p> : null}
                            </div>
                            <button
                              type="button"
                              title="Copiar chave"
                              onClick={() => void copiarChave(n.chave!)}
                              className="flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                            >
                              {copiada === n.chave ? <Check className="size-3.5 text-emerald-600" /> : <Copy className="size-3.5" />}
                            </button>
                          </div>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <span className="flex items-center gap-1.5">
                          <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs whitespace-nowrap", info.classe)}>
                            <span className={cn("size-1.5 rounded-full", info.ponto)} />
                            {info.label}
                          </span>
                          {n.homologacao && <span className="rounded-full border px-2 py-0.5 text-[11px] whitespace-nowrap text-muted-foreground">Homologação</span>}
                        </span>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-muted-foreground">
                        {n.pagamentos.length > 0 ? n.pagamentos.map((p) => PAGAMENTO_LABELS[p] ?? p).join(" + ") : "—"}
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap text-muted-foreground tabular-nums">
                        {n.status === "concluido" && n.tributos ? formatBRL(n.tributos.total) : "—"}
                      </TableCell>
                      <TableCell className={cn("text-right whitespace-nowrap tabular-nums", n.status === "cancelado" ? "text-muted-foreground line-through" : "font-medium")}>
                        {formatBRL(n.valorTotal)}
                      </TableCell>
                      <TableCell className="pr-5">
                        {n.pdfUrl ? (
                          <div className="flex justify-end gap-1">
                            <a
                              href={n.pdfUrl}
                              target="_blank"
                              rel="noreferrer"
                              title="Abrir DANFE (PDF)"
                              className="flex size-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                            >
                              <FileText className="size-4" />
                            </a>
                            <button
                              type="button"
                              title="Imprimir NFC-e"
                              disabled={imprimindo === n.pedidoId}
                              onClick={() => void imprimir(n.pedidoId, n.pdfUrl!)}
                              className="flex size-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-60"
                            >
                              {imprimindo === n.pedidoId ? <Loader2 className="size-4 animate-spin" /> : <Printer className="size-4" />}
                            </button>
                          </div>
                        ) : null}
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
      </Card>
    </div>
  );
}
