"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Plus, RotateCcw, Loader2, Filter, Search, SlidersHorizontal } from "lucide-react";
import { imprimirManual, mensagemErroQZ } from "@/lib/impressao-qz";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { OrderDetailDialog } from "@/components/ordermanager/order-detail-dialog";
import { usePosOverlay } from "@/components/pos/pos-overlay-provider";
import { ConfirmDialog } from "@/components/ordermanager/confirm-dialog";
import { formatBRL, formatDataHora } from "@/components/ordermanager/constants";
import { DateRangePicker } from "./date-range-picker";
import { OrderListFiltrosDialog, FILTROS_VAZIOS, contarFiltros, type FiltrosAvancados } from "./order-list-filtros-dialog";
import type { Motoboy, Pedido, PedidosListarResposta } from "@/lib/pedidos";
import { cn } from "cn";
import { useCabecalhoFixo, cabecalhoFixoClass } from "@/components/use-cabecalho-fixo";

/* Rotulos/cores desta tabela seguem o mesmo padrao visual da tela legada
 * (admin/pedidos.php: mapStatus/mapPagamento + .badge-pill), por isso tem
 * mapas proprios em vez de reaproveitar STATUS_LABELS/TIPO_CORES usados no
 * kanban e no modal de detalhe (que usam outra convencao de cores/rotulos). */
const STATUS_LABELS_TABELA: Record<string, string> = {
  pendente: "Pendente",
  aceito: "Aceito",
  preparando: "Em preparo",
  entrega: "Em entrega",
  finalizado: "Finalizado",
  cancelado: "Cancelado",
};

const PAGAMENTO_LABELS: Record<string, string> = {
  pix: "Transferência Pix",
  dinheiro: "Dinheiro",
  credito: "Cartão de crédito",
  debito: "Cartão de débito",
};

/* Visual minimalista: pilulas pequenas, fundo bem suave e texto na cor do grupo. */
const PAGAMENTO_CORES: Record<string, string> = {
  pix: "bg-teal-50 text-teal-700",
  dinheiro: "bg-emerald-50 text-emerald-700",
  credito: "bg-violet-50 text-violet-700",
  debito: "bg-slate-100 text-slate-600",
};

const STATUS_PILL: Record<string, { pill: string; ponto: string }> = {
  pendente: { pill: "bg-slate-100 text-slate-600", ponto: "bg-slate-400" },
  aceito: { pill: "bg-sky-50 text-sky-700", ponto: "bg-sky-500" },
  preparando: { pill: "bg-amber-50 text-amber-700", ponto: "bg-amber-500" },
  entrega: { pill: "bg-orange-50 text-orange-700", ponto: "bg-orange-500" },
  finalizado: { pill: "bg-emerald-50 text-emerald-700", ponto: "bg-emerald-500" },
  cancelado: { pill: "bg-red-50 text-red-600", ponto: "bg-red-500" },
};

const TIPO_LABELS_TABELA: Record<string, string> = {
  entrega: "Entrega",
  retirada: "Retirada",
  venda_rapida: "Venda rápida",
  mesa: "Comer no local",
};

/* Canal de venda do pedido. Tudo que nasce no sistema (cardapio da loja, PDV/balcao, garcom) e
   "Lilly"; integracoes futuras (iFood e outros) entram aqui com rotulo e cor proprios. */
const ORIGEM_CANAL: Record<string, { label: string; classe: string }> = {
  ifood: { label: "IFOOD", classe: "bg-red-50 text-red-600" },
};
const ORIGEM_LILLY = { label: "LILLY", classe: "bg-primary/10 text-primary" };
const ORIGENS_LILLY = new Set(["", "loja", "balcao", "garcom", "pdv", "mesa"]);
function canalDoPedido(origem: string | null | undefined) {
  const o = (origem ?? "").toLowerCase().trim();
  if (ORIGENS_LILLY.has(o)) return ORIGEM_LILLY;
  return ORIGEM_CANAL[o] ?? { label: o.toUpperCase(), classe: "bg-slate-100 text-slate-600" };
}

/* "2026-12-16 16:35:00" -> "16/12/26 às 16:35" (hora local da loja, le os numeros direto). */
function dataCurta(valor: string | null | undefined): string {
  const m = String(valor ?? "").match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
  if (!m) return formatDataHora(valor ?? "");
  return `${m[3]}/${m[2]}/${m[1].slice(2)} às ${m[4]}:${m[5]}`;
}

/* Codigo numerico com 4 digitos (0053), igual a referencia; codigo nao numerico vai como esta. */
function codigoExibicao(codigo: string | number | null | undefined): string {
  const c = String(codigo ?? "");
  return /^\d+$/.test(c) ? c.padStart(4, "0") : c;
}

const PILL = "inline-flex w-fit items-center rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap";

function isoDe(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function hojeISO() {
  return isoDe(new Date());
}

/* Atalhos de periodo (seletor "Periodo"); escolher datas no calendario vira "Personalizado". */
const PERIODOS: Record<string, string> = {
  hoje: "Hoje",
  ontem: "Ontem",
  "7dias": "Últimos 7 dias",
  "30dias": "Últimos 30 dias",
  mes: "Este mês",
  personalizado: "Personalizado",
};

function intervaloDoPeriodo(periodo: string): [string, string] | null {
  const hoje = new Date();
  const diasAtras = (n: number) => {
    const d = new Date(hoje);
    d.setDate(d.getDate() - n);
    return isoDe(d);
  };
  if (periodo === "hoje") return [isoDe(hoje), isoDe(hoje)];
  if (periodo === "ontem") return [diasAtras(1), diasAtras(1)];
  if (periodo === "7dias") return [diasAtras(6), isoDe(hoje)];
  if (periodo === "30dias") return [diasAtras(29), isoDe(hoje)];
  if (periodo === "mes") return [isoDe(new Date(hoje.getFullYear(), hoje.getMonth(), 1)), isoDe(hoje)];
  return null;
}

function textoPeriodo(periodo: string, ini: string, fim: string): string {
  if (periodo === "hoje") return "de hoje";
  if (periodo === "ontem") return "de ontem";
  if (periodo === "7dias") return "dos últimos 7 dias";
  if (periodo === "30dias") return "dos últimos 30 dias";
  if (periodo === "mes") return "deste mês";
  const br = (iso: string) => iso.split("-").reverse().slice(0, 2).join("/");
  return ini === fim ? `de ${br(ini)}` : `de ${br(ini)} a ${br(fim)}`;
}

export function OrderListTable({
  pedidosIniciais,
  totalInicial,
  paginasInicial,
  motoboys,
  phpAdminUrl,
}: {
  pedidosIniciais: Pedido[];
  totalInicial: number;
  paginasInicial: number;
  motoboys: Motoboy[];
  phpAdminUrl: string;
}) {
  const { abrir: abrirPos } = usePosOverlay();
  const [filtros, setFiltros] = useState<FiltrosAvancados>(FILTROS_VAZIOS);
  const [filtrosOpen, setFiltrosOpen] = useState(false);
  const [buscaTexto, setBuscaTexto] = useState("");
  const [busca, setBusca] = useState("");
  const [periodo, setPeriodo] = useState("hoje");
  const [dataIni, setDataIni] = useState(hojeISO());
  const [dataFim, setDataFim] = useState(hojeISO());
  const [pagina, setPagina] = useState(1);
  const [limite, setLimite] = useState(10);

  const [pedidos, setPedidos] = useState(pedidosIniciais);
  const [total, setTotal] = useState(totalInicial);
  const [paginas, setPaginas] = useState(paginasInicial);
  const [carregando, setCarregando] = useState(false);

  const [detalheId, setDetalheId] = useState<number | null>(null);
  const [zerarOpen, setZerarOpen] = useState(false);
  const [zerando, setZerando] = useState(false);
  const [imprimindoId, setImprimindoId] = useState<number | null>(null);

  /* Mesmo fluxo do botao Imprimir do modal do pedido: impressora deste computador ou, pela fila, a de outro. */
  async function imprimir(id: number) {
    setImprimindoId(id);
    try {
      toast.success(await imprimirManual(id, ""));
    } catch (e) {
      toast.error(mensagemErroQZ(e));
    } finally {
      setImprimindoId(null);
    }
  }

  const primeiraRenderRef = useRef(true);

  async function carregar() {
    setCarregando(true);
    try {
      const qs = new URLSearchParams({
        pagina: String(pagina),
        limite: String(limite),
      });
      if (filtros.status.length) qs.set("status", filtros.status.join(","));
      if (filtros.tipos.length) qs.set("tipos", filtros.tipos.join(","));
      if (filtros.pagamentos.length) qs.set("pagamentos", filtros.pagamentos.join(","));
      if (filtros.origens.length) qs.set("origens", filtros.origens.join(","));
      if (busca) qs.set("busca", busca);
      if (dataIni) qs.set("data_ini", dataIni);
      if (dataFim) qs.set("data_fim", dataFim);

      const res = await fetch(`/api/order-list/pedidos?${qs.toString()}`, { cache: "no-store" });
      const data: PedidosListarResposta & { ok: boolean; msg?: string } = await res.json();
      if (!data.ok) {
        toast.error(data.msg ?? "Erro ao carregar os pedidos.");
        return;
      }
      setPedidos(data.pedidos);
      setTotal(data.total);
      setPaginas(data.paginas);
    } catch {
      toast.error("Erro ao carregar os pedidos.");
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
  }, [filtros, busca, dataIni, dataFim, pagina, limite]);

  /* Busca: espera parar de digitar (400ms) antes de consultar. */
  useEffect(() => {
    const t = setTimeout(() => {
      const termo = buscaTexto.trim();
      if (termo !== busca) {
        setBusca(termo);
        setPagina(1);
      }
    }, 400);
    return () => clearTimeout(t);
  }, [buscaTexto, busca]);

  function mudarFiltro(fn: () => void) {
    fn();
    setPagina(1);
  }

  async function confirmarZerarSequencia() {
    setZerando(true);
    try {
      const res = await fetch("/api/order-list/zerar-sequencia", { method: "POST" });
      const data = await res.json();
      if (!data.ok) {
        toast.error(data.msg ?? "Erro ao zerar a sequência.");
        return;
      }
      toast.success(data.msg ?? "Sequência zerada!");
      setZerarOpen(false);
      carregar();
    } catch {
      toast.error("Erro ao zerar a sequência.");
    } finally {
      setZerando(false);
    }
  }

  const inicioItem = total === 0 ? 0 : (pagina - 1) * limite + 1;
  const fimItem = Math.min(pagina * limite, total);

  const { sentinelaRef, rolou } = useCabecalhoFixo();

  return (
    <div className="flex h-full flex-col gap-4 p-4 md:p-6">
      <div ref={sentinelaRef} aria-hidden className="-mb-4 h-0" />
      <div className={cabecalhoFixoClass(rolou, "flex flex-wrap items-center justify-between gap-3")}>
        <div>
          <h1 className="text-lg font-semibold">Lista de Pedidos</h1>
          <p className="text-sm text-muted-foreground">Histórico completo de pedidos da loja.</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" className="h-9 rounded-full px-4" onClick={() => setZerarOpen(true)}>
            <RotateCcw size={14} /> Zerar sequência de pedidos
          </Button>
          <button
            type="button"
            onClick={() => abrirPos()}
            className="inline-flex h-9 items-center gap-1 rounded-full bg-primary px-4 text-[0.8rem] font-medium text-primary-foreground hover:bg-primary/80"
          >
            <Plus size={14} /> PDV - Lançar pedido
          </button>
        </div>
      </div>

      <Card className="gap-0 overflow-hidden rounded-2xl py-0">
        <div className="flex flex-wrap items-start justify-between gap-3 px-4 py-4">
          <div className="flex items-start gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Filter className="size-4" />
            </div>
            <div>
              <div className="text-[0.95rem] font-semibold">Filtros para pedidos</div>
              <div className="text-[13px] text-muted-foreground">Você está vendo os pedidos {textoPeriodo(periodo, dataIni, dataFim)}.</div>
              <div className="text-[13px] text-muted-foreground">
                {total} pedido{total === 1 ? "" : "s"} encontrado{total === 1 ? "" : "s"}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setFiltrosOpen(true)}
            className={cn(
              "inline-flex h-9 items-center gap-2 rounded-full border px-4 text-[13px] font-medium transition-colors",
              contarFiltros(filtros) > 0 ? "border-primary/40 bg-primary/10 text-primary" : "bg-muted/50 text-muted-foreground hover:bg-muted"
            )}
          >
            <SlidersHorizontal className="size-4" />
            Filtros avançados
            {contarFiltros(filtros) > 0 && (
              <span className="flex size-5 items-center justify-center rounded-full bg-primary text-[11px] text-primary-foreground">
                {contarFiltros(filtros)}
              </span>
            )}
          </button>
        </div>

        <div className="flex flex-wrap items-end justify-end gap-3 border-t bg-muted/30 px-4 py-4">
          <label className="flex w-full flex-col gap-1.5 sm:w-64">
            <span className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Buscar pedido</span>
            <div className="relative">
              <input
                value={buscaTexto}
                onChange={(e) => setBuscaTexto(e.target.value)}
                placeholder="Número, nome ou telefone"
                className="h-9 w-full rounded-lg border border-input bg-background pr-8 pl-3 text-[13px] outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              />
              <Search className="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            </div>
          </label>
          <div className="flex flex-col gap-1.5">
            <span className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Período</span>
            <div className="flex">
              <Select
                items={PERIODOS}
                value={periodo}
                onValueChange={(v) => {
                  const p = v ?? "hoje";
                  setPeriodo(p);
                  const intervalo = intervaloDoPeriodo(p);
                  if (intervalo)
                    mudarFiltro(() => {
                      setDataIni(intervalo[0]);
                      setDataFim(intervalo[1]);
                    });
                }}
              >
                <SelectTrigger className="h-9! w-36 rounded-r-none bg-background text-[13px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(PERIODOS).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <DateRangePicker
                dataIni={dataIni}
                dataFim={dataFim}
                formato="intervalo"
                className="-ml-px h-9 w-auto rounded-l-none bg-background px-3 text-[13px]"
                onChange={(ini, fim) => {
                  setPeriodo("personalizado");
                  mudarFiltro(() => {
                    setDataIni(ini);
                    setDataFim(fim);
                  });
                }}
              />
            </div>
          </div>
        </div>
      </Card>

      <Card className="gap-0 rounded-2xl py-0">
        <div className="overflow-x-auto">
          <Table className="text-[13px]">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                {["N. pedido", "Nome", "Data", "Pagamento", "Status", "Tipo"].map((t) => (
                  <TableHead key={t} className="h-11 px-3 text-[13px] font-medium text-foreground first:pl-4">
                    {t}
                  </TableHead>
                ))}
                <TableHead className="h-11 px-3 text-right text-[13px] font-medium text-foreground">Valor</TableHead>
                <TableHead className="h-11 px-3 text-[13px] font-medium text-foreground">Origem</TableHead>
                <TableHead className="h-11 px-3 pr-4 text-[13px] font-medium text-foreground">Ação</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {carregando ? (
                Array.from({ length: limite }).map((_, i) => (
                  <TableRow key={i}>
                    <TableCell colSpan={9} className="px-4 py-3.5">
                      <div className="h-5 w-full animate-pulse rounded-md bg-muted" />
                    </TableCell>
                  </TableRow>
                ))
              ) : pedidos.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={9} className="py-8 text-center text-muted-foreground">
                    Nenhum pedido encontrado.
                  </TableCell>
                </TableRow>
              ) : (
                pedidos.map((pedido) => {
                  const statusPill = STATUS_PILL[pedido.status] ?? STATUS_PILL.pendente;
                  const canal = canalDoPedido(pedido.origem);
                  const formas = pedido.pagamentos?.length
                    ? pedido.pagamentos.map((p) => p.forma)
                    : [pedido.forma_pagamento || ""];
                  return (
                    <TableRow
                      key={pedido.id}
                      className="cursor-pointer"
                      onClick={() => setDetalheId(pedido.id)}
                    >
                      <TableCell className="px-3 py-3 pl-4 font-semibold">
                        <span className={cn("mr-1.5 inline-block size-1.5 rounded-full align-middle", statusPill.ponto)} />
                        {codigoExibicao(pedido.codigo)}
                      </TableCell>
                      <TableCell className="max-w-48 truncate px-3 py-3">{pedido.nome}</TableCell>
                      <TableCell className="px-3 py-3 whitespace-nowrap">{dataCurta(pedido.criado_em)}</TableCell>
                      <TableCell className="px-3 py-3">
                        <div className="flex flex-col gap-1">
                          {formas.map((forma, i) => (
                            <span key={i} className={cn(PILL, PAGAMENTO_CORES[forma] ?? "bg-slate-100 text-slate-600")}>
                              {PAGAMENTO_LABELS[forma] ?? (forma || "-")}
                            </span>
                          ))}
                        </div>
                      </TableCell>
                      <TableCell className="px-3 py-3">
                        <span className={cn(PILL, statusPill.pill)}>{STATUS_LABELS_TABELA[pedido.status] ?? pedido.status}</span>
                      </TableCell>
                      <TableCell className="px-3 py-3">
                        <span className={cn(PILL, "border bg-muted/40 text-foreground")}>
                          {TIPO_LABELS_TABELA[pedido.tipo] ?? pedido.tipo}
                        </span>
                      </TableCell>
                      <TableCell className="px-3 py-3 text-right font-semibold whitespace-nowrap">{formatBRL(pedido.total)}</TableCell>
                      <TableCell className="px-3 py-3">
                        <span className={cn(PILL, "tracking-wide", canal.classe)}>{canal.label}</span>
                      </TableCell>
                      <TableCell className="px-3 py-3 pr-4">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void imprimir(pedido.id);
                          }}
                          disabled={imprimindoId === pedido.id}
                          className="inline-flex items-center gap-1.5 rounded-full border bg-muted/60 px-3 py-1.5 text-[13px] font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-70"
                        >
                          {imprimindoId === pedido.id && <Loader2 size={12} className="animate-spin" />}
                          Imprimir
                        </button>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t p-3">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span>Itens por página:</span>
            <Select
              items={{ "10": "10", "20": "20", "50": "50" }}
              value={String(limite)}
              onValueChange={(v) => mudarFiltro(() => setLimite(Number(v ?? 10)))}
            >
              <SelectTrigger size="sm" className="w-16">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[10, 20, 50].map((n) => (
                  <SelectItem key={n} value={String(n)}>
                    {n}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <span className="text-xs text-muted-foreground">
            Mostrando {inicioItem} a {fimItem} de {total} pedidos
          </span>

          <div className="flex items-center gap-1">
            <PageButton disabled={pagina <= 1} onClick={() => setPagina(1)}>
              «
            </PageButton>
            <PageButton disabled={pagina <= 1} onClick={() => setPagina((p) => Math.max(1, p - 1))}>
              ‹
            </PageButton>
            <span className="px-1.5 text-xs text-muted-foreground">
              Página {pagina} de {paginas}
            </span>
            <PageButton
              disabled={pagina >= paginas}
              onClick={() => setPagina((p) => Math.min(paginas, p + 1))}
            >
              ›
            </PageButton>
            <PageButton disabled={pagina >= paginas} onClick={() => setPagina(paginas)}>
              »
            </PageButton>
          </div>
        </div>
      </Card>

      <OrderDetailDialog
        open={detalheId !== null}
        onOpenChange={(v) => !v && setDetalheId(null)}
        pedidoId={detalheId}
        motoboys={motoboys}
        phpAdminUrl={phpAdminUrl}
        onAtualizado={carregar}
      />

      <OrderListFiltrosDialog
        open={filtrosOpen}
        onOpenChange={setFiltrosOpen}
        valor={filtros}
        onAplicar={(f) => mudarFiltro(() => setFiltros(f))}
      />

      <ConfirmDialog
        open={zerarOpen}
        onOpenChange={setZerarOpen}
        titulo="Zerar sequência de pedidos"
        descricao="O próximo pedido criado passará a ser o #1. Essa ação não pode ser desfeita."
        confirmando={zerando}
        textoConfirmar="Zerar sequência"
        ocultarVoltar
        onConfirmar={confirmarZerarSequencia}
      />
    </div>
  );
}

function PageButton({
  disabled,
  onClick,
  children,
}: {
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex size-7 items-center justify-center rounded-md border text-xs font-semibold text-foreground transition-colors",
        disabled ? "cursor-not-allowed opacity-40" : "hover:border-primary hover:text-primary"
      )}
    >
      {children}
    </button>
  );
}
