"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Bike, CalendarClock, ChevronLeft, ChevronRight, MapPin, Plus, Settings2, Store, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { OrderDetailDialog } from "@/components/ordermanager/order-detail-dialog";
import { PedidosAgendadosDialog } from "@/components/settings/pedidos-agendados-dialog";
import { usePosOverlay } from "@/components/pos/pos-overlay-provider";
import { formatBRL } from "@/components/ordermanager/constants";
import type { ConfiguracoesDetalhe } from "@/lib/settings";
import type { Motoboy, Pedido } from "@/lib/pedidos";
import { cn } from "cn";
import { useCabecalhoFixo, cabecalhoFixoClass } from "@/components/use-cabecalho-fixo";

const MESES = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];
const DIAS_SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

const STATUS_LABELS: Record<string, string> = {
  pendente: "Pendente",
  aceito: "Aceito",
  preparando: "Em preparo",
  entrega: "Em entrega",
  finalizado: "Finalizado",
  cancelado: "Cancelado",
};

const STATUS_CORES: Record<string, { bg: string; fg: string }> = {
  pendente: { bg: "#f1f5f9", fg: "#64748b" },
  aceito: { bg: "#e0f2fe", fg: "#0369a1" },
  preparando: { bg: "#fef3c7", fg: "#92400e" },
  entrega: { bg: "#fee2e2", fg: "#be123c" },
  finalizado: { bg: "#dcfce7", fg: "#166534" },
  cancelado: { bg: "#fee2e2", fg: "#991b1b" },
};

const TIPO_PILL: Record<string, { label: string; bg: string; fg: string }> = {
  entrega: { label: "Entrega", bg: "#fde68a", fg: "#92400e" },
  retirada: { label: "Retirada", bg: "#dbeafe", fg: "#2563eb" },
};

function pad(n: number) {
  return String(n).padStart(2, "0");
}

function hojeISO() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function diaDoAgendamento(agendamento: string) {
  return agendamento.slice(0, 10);
}

function horaDoAgendamento(agendamento: string) {
  return agendamento.slice(11, 16);
}

function formatDiaExtenso(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  const data = new Date(y, m - 1, d);
  const semana = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"][data.getDay()];
  return `${semana.charAt(0).toUpperCase()}${semana.slice(1)}, ${d} de ${MESES[m - 1].toLowerCase()}`;
}

type Celula = { iso: string; dia: number; mesCelula: number; anoCelula: number; noMes: boolean };

function montarGrade(ano: number, mes: number): Celula[] {
  const primeiroDia = new Date(ano, mes - 1, 1);
  const offset = primeiroDia.getDay();
  const inicio = new Date(ano, mes - 1, 1 - offset);
  const celulas: Celula[] = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate() + i);
    celulas.push({
      iso: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
      dia: d.getDate(),
      mesCelula: d.getMonth() + 1,
      anoCelula: d.getFullYear(),
      noMes: d.getMonth() === mes - 1,
    });
  }
  return celulas;
}

export function ScheduledOrdersCalendar({
  anoInicial,
  mesInicial,
  pedidosIniciais,
  motoboys,
  agendamento,
  phpAdminUrl,
}: {
  anoInicial: number;
  mesInicial: number;
  pedidosIniciais: Pedido[];
  motoboys: Motoboy[];
  agendamento: ConfiguracoesDetalhe["agendamento"];
  phpAdminUrl: string;
}) {
  const { abrir: abrirPos, aberto: posAberto, pdvPermitido } = usePosOverlay();

  const [ano, setAno] = useState(anoInicial);
  const [mes, setMes] = useState(mesInicial);
  const [pedidos, setPedidos] = useState(pedidosIniciais);
  const [carregando, setCarregando] = useState(false);
  const [diaSelecionado, setDiaSelecionado] = useState<string | null>(null);
  const [detalheId, setDetalheId] = useState<number | null>(null);
  /* Modal do dia clicado. Ao abrir um pedido ele fecha (dois dialogs independentes se fechariam um ao
     outro pelo clique "fora") e volta sozinho quando o detalhe do pedido fecha. */
  /* diaModal continua preenchido depois de fechar: o conteudo nao some durante a animacao de saida. */
  const [diaModal, setDiaModal] = useState<string | null>(null);
  const [modalAberto, setModalAberto] = useState(false);
  const [voltarParaDia, setVoltarParaDia] = useState(false);
  const [configOpen, setConfigOpen] = useState(false);
  const [configAtual, setConfigAtual] = useState(agendamento);

  const primeiraRenderRef = useRef(true);
  const posAbertoRef = useRef(posAberto);

  async function carregar() {
    setCarregando(true);
    try {
      const res = await fetch(`/api/scheduled-orders?ano=${ano}&mes=${mes}`, { cache: "no-store" });
      const data = await res.json();
      if (!data.ok) {
        toast.error(data.msg ?? "Erro ao carregar os pedidos agendados.");
        return;
      }
      setPedidos(data.pedidos);
    } catch {
      toast.error("Erro ao carregar os pedidos agendados.");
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
  }, [ano, mes]);

  // Overlay do balcao fechou (pedido salvo ou cancelado): recarrega o mes pra
  // o calendario refletir na hora, sem precisar de F5 — mesmo padrao usado nos
  // outros lugares do admin que reabrem dados depois de um modal/overlay fechar.
  useEffect(() => {
    if (posAbertoRef.current && !posAberto) carregar();
    posAbertoRef.current = posAberto;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [posAberto]);

  async function recarregarConfig() {
    try {
      const res = await fetch("/api/settings/detalhe");
      const data = await res.json();
      if (data.ok) setConfigAtual(data.agendamento);
    } catch {
      // silencioso — mantem a config anterior na tela
    }
  }

  const pedidosPorDia = useMemo(() => {
    const mapa = new Map<string, Pedido[]>();
    for (const p of pedidos) {
      if (!p.agendamento) continue;
      const dia = diaDoAgendamento(p.agendamento);
      const lista = mapa.get(dia) ?? [];
      lista.push(p);
      mapa.set(dia, lista);
    }
    for (const lista of mapa.values()) lista.sort((a, b) => (a.agendamento ?? "").localeCompare(b.agendamento ?? ""));
    return mapa;
  }, [pedidos]);

  const celulas = useMemo(() => montarGrade(ano, mes), [ano, mes]);
  const hoje = hojeISO();

  function mudarMes(delta: number) {
    let novoMes = mes + delta;
    let novoAno = ano;
    if (novoMes > 12) {
      novoMes = 1;
      novoAno++;
    } else if (novoMes < 1) {
      novoMes = 12;
      novoAno--;
    }
    setMes(novoMes);
    setAno(novoAno);
    setDiaSelecionado(null);
  }

  function irParaHoje() {
    const h = new Date();
    setAno(h.getFullYear());
    setMes(h.getMonth() + 1);
    setDiaSelecionado(hojeISO());
  }

  function clicarCelula(cel: Celula) {
    if (!cel.noMes) {
      setMes(cel.mesCelula);
      setAno(cel.anoCelula);
      setDiaSelecionado(cel.iso);
      return;
    }
    setDiaSelecionado(cel.iso);
    setDiaModal(cel.iso);
    setModalAberto(true);
  }

  function abrirPedidoDoModal(id: number) {
    setVoltarParaDia(true);
    setModalAberto(false);
    setDetalheId(id);
  }

  function fecharDetalhe() {
    setDetalheId(null);
    if (voltarParaDia) {
      setModalAberto(true);
      setVoltarParaDia(false);
    }
  }

  function lancarPedidoNoDia(diaIso: string) {
    abrirPos(undefined, { agendamentoPrefillData: diaIso });
  }

  const totalMes = pedidos.length;
  /* Modal do dia: sem os cancelados. */
  const pedidosDoDiaModal = diaModal ? (pedidosPorDia.get(diaModal) ?? []).filter((p) => p.status !== "cancelado") : [];

  const proximosPedidos = useMemo(
    () => [...pedidos].filter((p) => !!p.agendamento && p.status !== "cancelado").sort((a, b) => (a.agendamento ?? "").localeCompare(b.agendamento ?? "")),
    [pedidos]
  );

  const { sentinelaRef, rolou } = useCabecalhoFixo();

  return (
    <div className="flex h-full flex-col gap-4 p-4 md:p-6">
      <div ref={sentinelaRef} aria-hidden className="-mb-4 h-0" />
      <div className={cabecalhoFixoClass(rolou, "flex flex-wrap items-center justify-between gap-3")}>
        <div>
          <h1 className="text-lg font-semibold">Pedidos agendados</h1>
          <p className="text-sm text-muted-foreground">Acompanhe e lance pedidos agendados direto pelo calendário.</p>
        </div>
        <div className="flex items-center gap-2">
          <Button className="h-9 rounded-xl px-4" variant="outline" size="sm" onClick={() => setConfigOpen(true)}>
            <Settings2 size={14} /> Configurar regras
          </Button>
          {pdvPermitido && (
            <button
              type="button"
              onClick={() => abrirPos(undefined, { agendamentoPrefillData: diaSelecionado ?? undefined })}
              className="inline-flex h-9 items-center gap-1 rounded-xl bg-primary px-4 text-[0.8rem] font-medium text-primary-foreground hover:bg-primary/80"
            >
              <Plus size={14} /> Lançar pedido agendado
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-3">
        <div className="flex items-center gap-1">
          <Button className="rounded-xl" variant="ghost" size="icon-sm" onClick={() => mudarMes(-1)} aria-label="Mês anterior">
            <ChevronLeft className="size-4" />
          </Button>
          <div className="min-w-44 text-center text-sm font-semibold">
            {MESES[mes - 1]} de {ano}
          </div>
          <Button className="rounded-xl" variant="ghost" size="icon-sm" onClick={() => mudarMes(1)} aria-label="Próximo mês">
            <ChevronRight className="size-4" />
          </Button>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-muted-foreground">
            {totalMes} pedido{totalMes === 1 ? "" : "s"} agendado{totalMes === 1 ? "" : "s"} neste mês
          </span>
          <Button className="rounded-xl" variant="outline" size="sm" onClick={irParaHoje}>
            Hoje
          </Button>
        </div>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-y-auto lg:grid-cols-[1fr_360px] lg:overflow-visible">
        <div className="flex min-h-0 flex-col overflow-hidden rounded-2xl border bg-card p-2">
          <div className="grid grid-cols-7 pb-1">
            {DIAS_SEMANA.map((d, i) => (
              <div
                key={d}
                className={cn(
                  "py-2 text-center text-[11px] font-semibold tracking-wider uppercase",
                  i === 0 || i === 6 ? "text-muted-foreground/60" : "text-muted-foreground"
                )}
              >
                {d}
              </div>
            ))}
          </div>
          <div className={cn("grid flex-1 grid-cols-7 auto-rows-[minmax(5.75rem,1fr)] gap-1 transition-opacity", carregando && "opacity-60")}>
            {celulas.map((cel) => {
              const pedidosDoDia = pedidosPorDia.get(cel.iso) ?? [];
              const temPedidos = pedidosDoDia.length > 0;
              const ehHoje = cel.iso === hoje;
              const ehPassado = cel.iso < hoje;
              const ehSelecionado = cel.iso === diaSelecionado;
              const temPendente = pedidosDoDia.some((p) => p.status === "pendente" || p.status === "aceito");
              const visiveis = pedidosDoDia.slice(0, 2);
              const restantes = pedidosDoDia.length - visiveis.length;

              return (
                <button
                  key={cel.iso}
                  type="button"
                  onClick={() => clicarCelula(cel)}
                  className={cn(
                    "group relative flex min-w-0 flex-col items-stretch gap-1 rounded-xl border p-1.5 text-left transition-all focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 md:p-2",
                    !cel.noMes
                      ? "border-transparent bg-transparent opacity-45 hover:opacity-70"
                      : ehSelecionado
                        ? "border-primary bg-primary/[0.07] shadow-sm"
                        : ehHoje
                          ? "border-primary/30 bg-primary/[0.04] hover:border-primary/50"
                          : ehPassado
                            ? "border-transparent bg-muted/30 hover:bg-muted/60"
                            : "border-border/70 bg-background hover:border-primary/40 hover:shadow-sm"
                  )}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={cn(
                        "flex size-6 items-center justify-center rounded-full text-xs font-semibold tabular-nums",
                        ehHoje
                          ? "bg-primary text-primary-foreground"
                          : !cel.noMes || ehPassado
                            ? "text-muted-foreground"
                            : "text-foreground"
                      )}
                    >
                      {cel.dia}
                    </span>
                    {temPedidos ? (
                      <span
                        className={cn(
                          "inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums",
                          temPendente ? "bg-amber-100 text-amber-800" : "bg-primary/10 text-primary"
                        )}
                      >
                        <CalendarClock className="size-3" />
                        {pedidosDoDia.length}
                      </span>
                    ) : null}
                  </div>

                  {temPedidos ? (
                    <div className="hidden min-w-0 flex-col gap-0.5 md:flex">
                      {visiveis.map((p) => {
                        const cor = STATUS_CORES[p.status] ?? STATUS_CORES.pendente;
                        return (
                          <span
                            key={p.id}
                            className="flex min-w-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[10.5px] leading-tight"
                            style={{ background: cor.bg, color: cor.fg }}
                          >
                            <span className="shrink-0 font-semibold tabular-nums">
                              {p.agendamento ? horaDoAgendamento(p.agendamento) : "--:--"}
                            </span>
                            <span className="truncate">{p.nome}</span>
                          </span>
                        );
                      })}
                      {restantes > 0 ? (
                        <span className="px-1.5 text-[10.5px] font-medium text-muted-foreground">+{restantes} mais</span>
                      ) : null}
                    </div>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>

        {/* No desktop o resumo ocupa so a altura do calendario e rola por dentro (absolute inset-0):
            antes a lista de pedidos do mes definia a altura da linha e esticava o calendario junto. */}
        <div className="relative max-lg:h-[560px]">
          <div className="absolute inset-0 flex flex-col overflow-hidden rounded-2xl border bg-card">
            <ResumoMesPainel
              mes={mes}
              ano={ano}
              pedidos={proximosPedidos}
              onAbrirPedido={setDetalheId}
              onLancarPedido={() => abrirPos(undefined, { agendamentoPrefillData: hoje })}
            />
          </div>
        </div>
      </div>

      <DiaPedidosDialog
        diaIso={diaModal}
        aberto={modalAberto}
        pedidos={pedidosDoDiaModal}
        ehPassado={diaModal !== null && diaModal < hoje}
        onFechar={() => setModalAberto(false)}
        onAbrirPedido={abrirPedidoDoModal}
        onLancarPedido={(dia) => {
          setModalAberto(false);
          lancarPedidoNoDia(dia);
        }}
      />

      <OrderDetailDialog
        open={detalheId !== null}
        onOpenChange={(v) => !v && fecharDetalhe()}
        pedidoId={detalheId}
        motoboys={motoboys}
        phpAdminUrl={phpAdminUrl}
        onAtualizado={carregar}
      />

      <PedidosAgendadosDialog
        open={configOpen}
        onOpenChange={setConfigOpen}
        agendamento={configAtual}
        onSalvo={recarregarConfig}
      />
    </div>
  );
}

function PedidoRow({ pedido, onClick }: { pedido: Pedido; onClick: () => void }) {
  const statusCor = STATUS_CORES[pedido.status] ?? STATUS_CORES.pendente;
  const tipoPill = TIPO_PILL[pedido.tipo] ?? TIPO_PILL.retirada;
  const hora = pedido.agendamento ? horaDoAgendamento(pedido.agendamento) : "--:--";

  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-3 rounded-xl border p-2.5 text-left transition-colors hover:border-primary/40 hover:bg-muted/30"
    >
      <div className="flex size-10 shrink-0 flex-col items-center justify-center rounded-lg bg-muted text-xs font-semibold text-foreground">
        {hora}
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium">{pedido.nome}</div>
        <div className="mt-0.5 flex items-center gap-1.5">
          <span className="rounded-full px-1.5 py-0.5 text-[10px] font-semibold" style={{ background: tipoPill.bg, color: tipoPill.fg }}>
            {tipoPill.label}
          </span>
          <span className="rounded-full px-1.5 py-0.5 text-[10px] font-semibold" style={{ background: statusCor.bg, color: statusCor.fg }}>
            {STATUS_LABELS[pedido.status] ?? pedido.status}
          </span>
        </div>
      </div>
      <div className="shrink-0 text-sm font-semibold">{formatBRL(pedido.total)}</div>
    </button>
  );
}

const MESES_CURTOS = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

function DiaPedidosDialog({
  diaIso: dia,
  aberto,
  pedidos,
  ehPassado,
  onFechar,
  onAbrirPedido,
  onLancarPedido,
}: {
  diaIso: string | null;
  aberto: boolean;
  pedidos: Pedido[];
  ehPassado: boolean;
  onFechar: () => void;
  onAbrirPedido: (id: number) => void;
  onLancarPedido: (diaIso: string) => void;
}) {

  const totalDia = pedidos.reduce((acc, p) => acc + Number(p.total || 0), 0);
  const entregas = pedidos.filter((p) => p.tipo === "entrega").length;
  const retiradas = pedidos.length - entregas;
  const [, m, d] = (dia ?? "0000-01-01").split("-").map(Number);

  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && onFechar()}>
      <DialogContent className="flex max-h-[min(88dvh,760px)] flex-col gap-0 overflow-hidden rounded-3xl p-0 sm:max-w-xl">
        {/* Cabecalho */}
        <div className="relative shrink-0 overflow-hidden border-b bg-gradient-to-br from-primary/[0.12] via-primary/[0.04] to-transparent px-6 pt-6 pb-5">
          <div aria-hidden className="pointer-events-none absolute -top-16 -right-16 size-48 rounded-full bg-primary/10 blur-3xl" />
          <div className="relative flex items-center gap-4">
            <div className="flex size-16 shrink-0 flex-col items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-lg shadow-primary/25">
              <span className="text-[10px] font-semibold tracking-[0.18em] uppercase opacity-80">{MESES_CURTOS[m - 1]}</span>
              <span className="text-2xl leading-none font-bold tabular-nums">{d}</span>
            </div>
            <div className="min-w-0">
              <DialogTitle className="text-lg font-semibold tracking-tight">{dia ? formatDiaExtenso(dia) : ""}</DialogTitle>
              <p className="mt-0.5 text-sm text-muted-foreground">
                {pedidos.length === 0
                  ? "Nenhum pedido para este dia"
                  : `${pedidos.length} pedido${pedidos.length === 1 ? "" : "s"} agendado${pedidos.length === 1 ? "" : "s"}`}
              </p>
            </div>
          </div>

          {pedidos.length > 0 && (
            <div className="relative mt-5 grid grid-cols-3 gap-2">
              <Resumo icone={<Wallet className="size-3.5" />} rotulo="Total previsto" valor={formatBRL(totalDia)} />
              <Resumo icone={<Bike className="size-3.5" />} rotulo="Entregas" valor={String(entregas)} />
              <Resumo icone={<Store className="size-3.5" />} rotulo="Retiradas" valor={String(retiradas)} />
            </div>
          )}
        </div>

        {/* Linha do tempo */}
        <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6">
          {pedidos.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 py-12 text-center">
              <div className="flex size-14 items-center justify-center rounded-2xl bg-muted">
                <CalendarClock className="size-6 text-muted-foreground/60" />
              </div>
              <p className="text-sm text-muted-foreground">Nenhum pedido agendado neste dia.</p>
            </div>
          ) : (
            <ol className="relative space-y-3">
              <span aria-hidden className="absolute top-3 bottom-3 left-[2.375rem] w-px bg-gradient-to-b from-primary/30 via-border to-transparent" />
              {pedidos.map((p, i) => (
                <PedidoTimeline key={p.id} pedido={p} indice={i} onClick={() => onAbrirPedido(p.id)} />
              ))}
            </ol>
          )}
        </div>

        {dia && !ehPassado ? (
          <div className="shrink-0 border-t bg-muted/30 p-4">
            <Button className="h-10 w-full rounded-xl" onClick={() => onLancarPedido(dia)}>
              <Plus className="size-4" /> Lançar pedido agendado para este dia
            </Button>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function Resumo({ icone, rotulo, valor }: { icone: React.ReactNode; rotulo: string; valor: string }) {
  return (
    <div className="rounded-2xl border border-primary/10 bg-background/70 px-3 py-2.5 backdrop-blur-sm">
      <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
        <span className="text-primary">{icone}</span>
        {rotulo}
      </div>
      <div className="mt-1 truncate text-sm font-semibold tabular-nums">{valor}</div>
    </div>
  );
}

function PedidoTimeline({ pedido, indice, onClick }: { pedido: Pedido; indice: number; onClick: () => void }) {
  const statusCor = STATUS_CORES[pedido.status] ?? STATUS_CORES.pendente;
  const tipoPill = TIPO_PILL[pedido.tipo] ?? TIPO_PILL.retirada;
  const hora = pedido.agendamento ? horaDoAgendamento(pedido.agendamento) : "--:--";
  const pagamento = pedido.pagamentos?.length
    ? pedido.pagamentos.map((pg) => pg.forma).filter(Boolean).join(" + ")
    : pedido.forma_pagamento;

  return (
    <li
      className="relative flex items-start gap-3 animate-in fade-in slide-in-from-bottom-2 fill-mode-both duration-300 motion-reduce:animate-none"
      style={{ animationDelay: `${Math.min(indice, 10) * 40}ms` }}
    >
      <div className="flex w-[3.25rem] shrink-0 flex-col items-center pt-3">
        <span className="text-xs font-semibold tabular-nums">{hora}</span>
        <span className="relative z-10 mt-1.5 size-2.5 rounded-full border-2 border-background bg-primary ring-2 ring-primary/20" />
      </div>
      <button
        type="button"
        onClick={onClick}
        className="group relative min-w-0 flex-1 overflow-hidden rounded-2xl border bg-card p-3.5 text-left shadow-sm transition-all duration-200 ease-out hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-lg hover:shadow-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 active:translate-y-0 motion-reduce:transition-none motion-reduce:hover:translate-y-0"
      >
        <span aria-hidden className="absolute inset-y-0 left-0 w-1 origin-top scale-y-0 bg-primary transition-transform duration-300 group-hover:scale-y-100" />
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="truncate text-sm font-semibold">{pedido.nome}</span>
              <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">#{pedido.codigo ?? pedido.id}</span>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <span className="rounded-full px-2 py-0.5 text-[10px] font-semibold" style={{ background: tipoPill.bg, color: tipoPill.fg }}>
                {tipoPill.label}
              </span>
              <span className="rounded-full px-2 py-0.5 text-[10px] font-semibold" style={{ background: statusCor.bg, color: statusCor.fg }}>
                {STATUS_LABELS[pedido.status] ?? pedido.status}
              </span>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <span className="text-sm font-bold tabular-nums">{formatBRL(pedido.total)}</span>
            <ChevronRight className="size-4 -translate-x-1 text-primary opacity-0 transition-all duration-200 group-hover:translate-x-0 group-hover:opacity-100" />
          </div>
        </div>
        {(pedido.tipo === "entrega" && pedido.endereco_entrega) || pagamento ? (
          <div className="mt-2.5 space-y-1 border-t border-dashed pt-2.5 text-xs text-muted-foreground">
            {pedido.tipo === "entrega" && pedido.endereco_entrega ? (
              <div className="flex items-start gap-1.5">
                <MapPin className="mt-0.5 size-3 shrink-0" />
                <span className="line-clamp-1">{pedido.endereco_entrega}</span>
              </div>
            ) : null}
            {pagamento ? (
              <div className="flex items-center gap-1.5">
                <Wallet className="size-3 shrink-0" />
                <span className="truncate">{pagamento}</span>
              </div>
            ) : null}
          </div>
        ) : null}
      </button>
    </li>
  );
}

function ResumoMesPainel({
  mes,
  ano,
  pedidos,
  onAbrirPedido,
  onLancarPedido,
}: {
  mes: number;
  ano: number;
  pedidos: Pedido[];
  onAbrirPedido: (id: number) => void;
  onLancarPedido: () => void;
}) {
  return (
    <>
      <div className="shrink-0 border-b p-4">
        <div className="text-sm font-semibold">Resumo de {MESES[mes - 1]}</div>
        <div className="text-xs text-muted-foreground">Clique em um dia no calendário para ver os pedidos dele.</div>
      </div>

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-4">
        {pedidos.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 py-8 text-center">
            <CalendarClock className="size-10 text-muted-foreground/40" />
            <div>
              <p className="text-sm font-medium">Nenhum pedido agendado em {MESES[mes - 1].toLowerCase()} de {ano}.</p>
              <p className="mt-1 text-xs text-muted-foreground">Pedidos feitos pela loja ou pelo balcão com agendamento aparecem aqui.</p>
            </div>
            <Button className="rounded-xl" size="sm" onClick={onLancarPedido}>
              <Plus className="size-4" /> Lançar pedido agendado
            </Button>
          </div>
        ) : (
          pedidos.map((p) => <PedidoRow key={p.id} pedido={p} onClick={() => onAbrirPedido(p.id)} />)
        )}
      </div>
    </>
  );
}
