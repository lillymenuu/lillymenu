"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Copy,
  Truck,
  Printer,
  Loader2,
  XCircle,
  CalendarClock,
  Monitor,
  User,
  PhoneCall,
  MapPin,
  Wallet,
  FastForward,
  Bike,
  ShoppingBasket,
  UtensilsCrossed,
  type LucideIcon,
  PencilLine,
  UserPlus,
  ChevronDown,
  FileText,
  FileCode2,
  RefreshCw,
  Ban,
  Download,
  CircleCheck,
  MoreHorizontal,
} from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { WhatsAppIcon } from "@/components/icons/whatsapp-icon";
import { Input } from "@/components/ui/input";
import { formatarCpfCnpj, validarCpfCnpj } from "@/lib/cpfCnpj";
import { ConfirmDialog } from "./confirm-dialog";
import { LinkMotoboyDialog } from "./link-motoboy-dialog";
import { EditarEnderecoDialog, EditarPagamentoDialog, EditarPedidoEscolhaDialog } from "./editar-pedido-dialogs";
import { STATUS_LABELS, TIPO_LABELS, TIPO_CORES, formatBRL, formatTempoRelativo, formatDataHora } from "./constants";

const ORIGEM_LABELS: Record<string, string> = {
  balcao: "pelo balcão",
  loja: "pela loja",
  online: "online",
  site: "pelo site",
  whatsapp: "pelo WhatsApp",
};

const TIPO_ICONES: Record<string, LucideIcon> = {
  venda_rapida: FastForward,
  entrega: Bike,
  retirada: ShoppingBasket,
  mesa: UtensilsCrossed,
};
import { ClientePerfilDialog } from "@/components/cliente/cliente-perfil-dialog";
import type { Motoboy } from "@/lib/pedidos";
import { cn } from "cn";
import { usePosOverlay } from "@/components/pos/pos-overlay-provider";
import { imprimirDanfeNfce, imprimirManual, mensagemErroQZ } from "@/lib/impressao-qz";

type NotaFiscalResumo = { status: string; chave: string | null; pdf_url: string | null; xml_url: string | null; mensagem_erro: string | null };
type AcoesNfce = { podeEmitir: boolean; podeCancelar: boolean };

const STATUS_NFCE_LABELS: Record<string, string> = {
  processando: "processando…",
  contingencia: "em contingência",
  concluido: "emitida",
  rejeitado: "rejeitada",
  denegado: "denegada",
  cancelado: "cancelada",
  erro: "com erro",
};

/* Cor do ponto de status no botao da NFCe. */
const STATUS_NFCE_CORES: Record<string, string> = {
  processando: "bg-amber-500",
  contingencia: "bg-amber-500",
  concluido: "bg-emerald-500",
  rejeitado: "bg-destructive",
  denegado: "bg-destructive",
  erro: "bg-destructive",
  cancelado: "bg-destructive",
};

function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-md bg-muted", className)} />;
}

function DetalheSkeleton() {
  return (
    <div className="flex flex-col gap-3 pt-1">
      <Skeleton className="mx-auto h-4 w-36" />

      <div className="grid grid-cols-2 gap-2.5">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="flex flex-col gap-1.5">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-4 w-28" />
          </div>
        ))}
      </div>

      <div className="flex items-center gap-2">
        <Skeleton className="h-7 flex-1 rounded-lg" />
        <Skeleton className="h-7 flex-1 rounded-lg" />
      </div>

      <Skeleton className="h-20 rounded-lg" />

      <div className="flex flex-col gap-1.5 pt-1">
        <Skeleton className="h-3 w-16" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-2/3" />
      </div>

      <div className="flex flex-col gap-1.5 pt-1">
        <Skeleton className="h-3 w-20" />
        <Skeleton className="h-4 w-1/2" />
      </div>
    </div>
  );
}

type ItemOpcaoSelecionada = { tipo: "variacao" | "grupo" | "complemento"; grupo_id: number | null; referencia_id: number; titulo: string; nome: string; quantidade?: number };
type ItemPedido = { produto_id: number | null; produto_nome: string; quantidade: number; preco: number; observacoes: string | null; opcoes: ItemOpcaoSelecionada[] };

/* Nome base do produto, sem a variacao/opcoes concatenadas no final (ex.: "Açaí - Tradicional + Creme de
   Morango" vira so "Açaí") — usado quando `opcoes` ja tem a composicao estruturada pra mostrar em lista. */
function nomeBaseItem(produtoNome: string): string {
  const idx = produtoNome.search(/ - | \+ /);
  return idx === -1 ? produtoNome : produtoNome.slice(0, idx);
}

/* Agrupa as opcoes escolhidas por titulo (Sabores, Cremes, Mix...), preservando a ordem em que cada
   grupo apareceu pela primeira vez. */
function agruparOpcoes(opcoes: ItemOpcaoSelecionada[]): { titulo: string; nomes: string[] }[] {
  const grupos: { titulo: string; nomes: string[] }[] = [];
  for (const o of opcoes) {
    let grupo = grupos.find((g) => g.titulo === o.titulo);
    if (!grupo) {
      grupo = { titulo: o.titulo, nomes: [] };
      grupos.push(grupo);
    }
    grupo.nomes.push((o.quantidade ?? 1) > 1 ? `${o.quantidade}x ${o.nome}` : o.nome);
  }
  return grupos;
}
type Pagamento = { forma: string; valor: number; taxa_maquininha?: number };
type ClienteStats = {
  pedidos_feitos: number;
  ticket_medio: number;
  cashback_total: number;
  cashback_saldo: number;
  cashback_expira_em: string | null;
  cashback_expirado: boolean;
  pontos: number;
};
type PedidoDetalhe = {
  id: number;
  codigo: number;
  cliente_id: number;
  status: string;
  tipo: string;
  origem: string | null;
  criado_em: string;
  nome: string;
  telefone: string;
  endereco_entrega: string | null;
  taxa_entrega: number;
  subtotal: number;
  desconto: number;
  taxa_maquininha: number;
  taxa_servico: number | null;
  cashback_usado: number;
  cashback_valor: number;
  total: number;
  agendamento: string | null;
  observacoes_cliente: string | null;
  motoboy_id: number | null;
  motoboy_nome: string | null;
  motoboy_whatsapp: string | null;
  editado_por: string | null;
  criado_por: string | null;
  mesa_nome: string | null;
  mesa_conta_solicitada_em: string | null;
  garcom_nome: string | null;
  caixa_id: number | null;
  forma_pagamento: string | null;
  valor_pago: number | null;
  troco: number | null;
  cupom: string | null;
  cashback_aplicado: number | boolean | null;
};

export function OrderDetailDialog({
  open,
  onOpenChange,
  pedidoId,
  motoboys,
  phpAdminUrl,
  onAtualizado,
  overlayClassName,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  pedidoId: number | null;
  motoboys: Motoboy[];
  phpAdminUrl: string;
  onAtualizado: () => void;
  /** Classe extra do fundo (ex.: desfoque mais forte quando aberto por cima do balcao). */
  overlayClassName?: string;
}) {
  const { abrir: abrirPos, pdvPermitido } = usePosOverlay();
  const [carregando, setCarregando] = useState(false);
  const [pedido, setPedido] = useState<PedidoDetalhe | null>(null);
  const [stats, setStats] = useState<ClienteStats | null>(null);
  const [itens, setItens] = useState<ItemPedido[]>([]);
  const [pagamentos, setPagamentos] = useState<Pagamento[]>([]);
  const [cancelarOpen, setCancelarOpen] = useState(false);
  const [cancelando, setCancelando] = useState(false);
  const [imprimindo, setImprimindo] = useState(false);
  const router = useRouter();
  const [finalizando, setFinalizando] = useState(false);
  const [motoboyOpen, setMotoboyOpen] = useState(false);
  const [clienteOpen, setClienteOpen] = useState(false);
  const [notaFiscal, setNotaFiscal] = useState<NotaFiscalResumo | null>(null);
  const [nfceDisponivel, setNfceDisponivel] = useState(false);
  const [emitindoNfce, setEmitindoNfce] = useState(false);
  const [atualizandoNfce, setAtualizandoNfce] = useState(false);
  const [acoesNfce, setAcoesNfce] = useState<AcoesNfce>({ podeEmitir: true, podeCancelar: false });
  const [cancelarNfceOpen, setCancelarNfceOpen] = useState(false);
  const [justificativaNfce, setJustificativaNfce] = useState("");
  const [cancelandoNfce, setCancelandoNfce] = useState(false);
  const [imprimindoNfce, setImprimindoNfce] = useState(false);
  const [cpfCnpjNota, setCpfCnpjNota] = useState("");
  const [editarEscolhaOpen, setEditarEscolhaOpen] = useState(false);
  const [editarPagamentoOpen, setEditarPagamentoOpen] = useState(false);
  const [editarEnderecoOpen, setEditarEnderecoOpen] = useState(false);

  useEffect(() => {
    if (!open || !pedidoId) return;
    carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, pedidoId]);

  async function carregar() {
    if (!pedidoId) return;
    setCarregando(true);
    // Limpa o pedido anterior na hora — sem isso, ao trocar de um pedido pro
    // outro o modal continua mostrando os dados antigos ate a resposta nova
    // chegar, dando a impressao de que "demorou" ou trocou errado.
    setPedido(null);
    setStats(null);
    setItens([]);
    setPagamentos([]);
    setNotaFiscal(null);
    setCpfCnpjNota("");
    try {
      const res = await fetch(`/api/ordermanager/pedido-detalhe?id=${pedidoId}`);
      const data = await res.json();
      if (data.ok) {
        setPedido(data.pedido);
        setStats(data.cliente_stats);
        setItens(data.itens ?? []);
        setPagamentos(data.pagamentos ?? []);
      } else {
        toast.error(data.msg ?? "Erro ao carregar o pedido.");
      }
    } finally {
      setCarregando(false);
    }

    try {
      const resNfce = await fetch(`/api/nfce/emitir?pedidoId=${pedidoId}`);
      if (resNfce.status === 403) {
        setNfceDisponivel(false);
      } else {
        const dataNfce = await resNfce.json();
        setNfceDisponivel(Boolean(dataNfce.ok));
        aplicarNfce(dataNfce);
        setCpfCnpjNota(dataNfce.cpfCnpjNota ? formatarCpfCnpj(dataNfce.cpfCnpjNota) : "");
      }
    } catch {
      setNfceDisponivel(false);
    }
  }

  function aplicarNfce(data: { nota?: NotaFiscalResumo | null; podeEmitir?: boolean; podeCancelar?: boolean }) {
    setNotaFiscal(data.nota ?? null);
    setAcoesNfce({ podeEmitir: data.podeEmitir ?? !data.nota, podeCancelar: Boolean(data.podeCancelar) });
  }

  /* Nota do emissor proprio: DANFE em ESC/POS na termica (QZ Tray), igual ao relatorio de NFC-e.
     Nota de provedor externo (PlugNotas/Focus) so tem o PDF deles: abre numa aba. */
  async function imprimirNfce(url?: string) {
    const pdfUrl = url ?? notaFiscal?.pdf_url;
    if (!pdfUrl || !pedidoId) return;
    if (!pdfUrl.startsWith("/api/nfce/danfe")) {
      window.open(pdfUrl, "_blank", "noreferrer");
      return;
    }
    setImprimindoNfce(true);
    try {
      toast.success(await imprimirDanfeNfce(pedidoId));
    } catch (e) {
      toast.error(mensagemErroQZ(e), { action: { label: "Abrir PDF", onClick: () => window.open(pdfUrl, "_blank", "noreferrer") } });
    } finally {
      setImprimindoNfce(false);
    }
  }

  async function cancelarNfce() {
    if (!pedidoId) return;
    if (justificativaNfce.trim().length < 15) {
      toast.error("Escreva o motivo do cancelamento (mínimo 15 caracteres).");
      return;
    }
    setCancelandoNfce(true);
    try {
      const res = await fetch("/api/nfce/cancelar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pedidoId, justificativa: justificativaNfce.trim() }),
      });
      const data = await res.json();
      if (!data.ok) {
        toast.error(data.msg ?? "Erro ao cancelar a NFCe.");
        return;
      }
      aplicarNfce(data);
      setCancelarNfceOpen(false);
      setJustificativaNfce("");
      toast.success("NFCe cancelada na SEFAZ.");
    } catch {
      toast.error("Falha de conexão ao cancelar a NFCe.");
    } finally {
      setCancelandoNfce(false);
    }
  }

  async function emitirNfce() {
    if (!pedidoId) return;
    if (cpfCnpjNota !== "" && !validarCpfCnpj(cpfCnpjNota)) {
      toast.error("CPF/CNPJ da nota inválido.");
      return;
    }
    setEmitindoNfce(true);
    try {
      const res = await fetch("/api/nfce/emitir", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pedidoId, cpfCnpj: cpfCnpjNota }),
      });
      const data = await res.json();
      if (!data.ok) {
        const msg = data.produtosSemFiscal?.length ? `Produtos sem dados fiscais (NCM/CFOP/CST): ${data.produtosSemFiscal.join(", ")}` : data.msg ?? "Erro ao emitir a NFCe.";
        toast.error(msg);
        if (data.nota !== undefined) aplicarNfce(data);
        return;
      }
      aplicarNfce(data);
      if (data.nota?.status === "contingencia") {
        // SEFAZ fora: a nota vale com o DANFE impresso (com o aviso de contingencia) e e transmitida depois.
        const url = data.nota.pdf_url as string | null;
        toast.warning("NFCe emitida em contingência: a SEFAZ não respondeu.", {
          description: "Imprima o DANFE para o cliente. A nota é transmitida automaticamente quando a SEFAZ voltar.",
          duration: 20_000,
          ...(url ? { action: { label: "Imprimir DANFE", onClick: () => imprimirNfce(url) } } : {}),
        });
      } else {
        toast.success(data.nota?.status === "concluido" ? "NFCe autorizada." : "NFCe enviada para processamento.");
      }
    } finally {
      setEmitindoNfce(false);
    }
  }

  async function atualizarStatusNfce() {
    if (!pedidoId) return;
    setAtualizandoNfce(true);
    try {
      const res = await fetch("/api/nfce/atualizar-status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pedidoId }),
      });
      const data = await res.json();
      if (!data.ok) {
        toast.error(data.msg ?? "Erro ao atualizar o status da NFCe.");
        return;
      }
      aplicarNfce(data);
      if (data.nota?.status === "contingencia") toast.error("A SEFAZ ainda não respondeu. A nota segue em contingência e será enviada automaticamente.");
      else toast.success(data.nota?.status === "concluido" ? "NFCe autorizada pela SEFAZ." : "Status da NFCe atualizado.");
    } finally {
      setAtualizandoNfce(false);
    }
  }

  async function finalizar() {
    if (!pedidoId) return;
    setFinalizando(true);
    try {
      const res = await fetch("/api/ordermanager/finalizar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: pedidoId }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        toast.error(data.msg ?? "Erro ao finalizar o pedido.");
        return;
      }
      toast.success("Pedido finalizado com sucesso.");
      onOpenChange(false);
      onAtualizado();
    } finally {
      setFinalizando(false);
    }
  }

  async function cancelar() {
    if (!pedidoId) return;
    setCancelando(true);
    try {
      const res = await fetch("/api/ordermanager/cancelar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: pedidoId }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        toast.error(data.msg ?? "Erro ao cancelar o pedido.");
        return;
      }
      toast.success("Pedido cancelado.");
      setCancelarOpen(false);
      onOpenChange(false);
      onAtualizado();
    } finally {
      setCancelando(false);
    }
  }

  function copiarEndereco() {
    if (!pedido?.endereco_entrega) return;
    navigator.clipboard?.writeText(pedido.endereco_entrega);
    toast.success("Endereço copiado.");
  }

  /* Imprime direto na impressora vinculada neste computador (QZ Tray), sem a tela do navegador. */
  async function imprimir(id: number) {
    setImprimindo(true);
    try {
      toast.success(await imprimirManual(id, ""));
    } catch (e) {
      toast.error(mensagemErroQZ(e), {
        action: { label: "Configurar", onClick: () => router.push("/settings?abrir=impressao") },
      });
    } finally {
      setImprimindo(false);
    }
  }

  const finalizavel = pedido &&pedido.status !== "finalizado" && pedido.status !== "cancelado";
  const telHref = pedido?.telefone ? `tel:${pedido.telefone.replace(/\D/g, "")}` : undefined;
  const waHref = pedido?.telefone ? `https://wa.me/55${pedido.telefone.replace(/\D/g, "")}` : undefined;

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        {/* Celular: bottom sheet com altura limitada (cabecalho com o X sempre visivel, so o meio
            rola). Antes o meio tinha 75vh fixos + cabecalho + 3 botoes no rodape, passava da altura
            da tela e o X ficava fora dela. */}
        <DialogContent overlayClassName={overlayClassName} className="max-w-lg gap-3 overflow-hidden rounded-3xl sm:max-w-lg max-md:top-auto max-md:bottom-0 max-md:left-0 max-md:flex max-md:max-h-[92dvh] max-md:w-full max-md:max-w-full max-md:translate-x-0 max-md:translate-y-0 max-md:flex-col max-md:rounded-b-none max-md:pb-[max(1rem,env(safe-area-inset-bottom))] max-md:data-open:slide-in-from-bottom-10 max-md:data-open:zoom-in-100">
          <DialogHeader className="pr-8 max-md:shrink-0">
            <div className="flex items-center justify-between gap-2">
              <DialogTitle className="whitespace-nowrap">Pedido N. {pedido?.codigo ?? "-"}</DialogTitle>
              {pedido && (
                <div className="flex items-center gap-1.5">
                  {pdvPermitido && (
                    <button
                      type="button"
                      onClick={() => setEditarEscolhaOpen(true)}
                      className={cn(buttonVariants({ size: "sm", variant: "outline" }), "rounded-lg font-normal")}
                    >
                      Editar pedido
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void imprimir(pedido.id)}
                    disabled={imprimindo}
                    aria-label="Imprimir"
                    className={cn(buttonVariants({ size: "sm", variant: "outline" }), "rounded-lg font-normal")}
                  >
                    {imprimindo ? <Loader2 size={13} className="animate-spin" /> : <Printer size={13} />}{" "}
                    <span className="max-md:sr-only">Imprimir</span>
                  </button>
                </div>
              )}
            </div>
          </DialogHeader>

          <div className="scrollbar-hidden max-h-[75vh] overflow-y-auto overflow-x-hidden max-md:max-h-none max-md:min-h-0 max-md:flex-1">
            {carregando ? (
              <DetalheSkeleton />
            ) : pedido ? (
              <div className="flex flex-col gap-3 pt-1 text-xs">
                <span className="text-center text-xs font-medium text-destructive">
                  feito {formatTempoRelativo(pedido.criado_em)}
                </span>

                {pedido.agendamento && (
                  <div className="rounded-lg bg-amber-500/10 px-3 py-2 text-center text-xs font-semibold text-amber-700">
                    Agendado para: {formatDataHora(pedido.agendamento)}
                  </div>
                )}

                {(pedido.criado_por || pedido.editado_por) && (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-muted/50 px-3 py-2 text-[11px] text-muted-foreground">
                    {pedido.criado_por && (
                      <span className="inline-flex items-center gap-1.5">
                        <UserPlus size={12} className="shrink-0" />
                        Criado por <span className="font-medium text-foreground">{pedido.criado_por}</span>
                      </span>
                    )}
                    {pedido.editado_por && (
                      <span className="inline-flex items-center gap-1.5">
                        <PencilLine size={12} className="shrink-0" />
                        Editado por <span className="font-medium text-foreground">{pedido.editado_por}</span>
                      </span>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="flex flex-col gap-1">
                    <span className="flex items-center gap-1.5 text-[10px] font-normal text-muted-foreground">
                      <CalendarClock size={11} /> Horário do pedido
                    </span>
                    <span className="font-medium">{formatDataHora(pedido.criado_em)}</span>
                  </div>
                  <div className="flex flex-col gap-1">
                    <span className="flex items-center gap-1.5 text-[10px] font-normal text-muted-foreground">
                      <Monitor size={11} /> Status do pedido
                    </span>
                    <span className="font-medium text-blue-600">
                      {(STATUS_LABELS[pedido.status] ?? pedido.status).toUpperCase()}
                    </span>
                  </div>
                  <div className="flex flex-col gap-1">
                    <span className="flex items-center gap-1.5 text-[10px] font-normal text-muted-foreground">
                      <User size={11} /> Nome do cliente
                    </span>
                    <span className="font-medium">{pedido.nome}</span>
                  </div>
                  <div className="flex flex-col gap-1">
                    <span className="flex items-center gap-1.5 text-[10px] font-normal text-muted-foreground">
                      <PhoneCall size={11} /> Telefone
                    </span>
                    <span className="font-medium">{pedido.telefone}</span>
                  </div>
                </div>

                {stats && (
                  <div className="flex flex-col gap-3 rounded-lg border p-2.5">
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <div className="text-[10px] font-normal text-muted-foreground">Pedidos feitos</div>
                        <div className="font-medium">{stats.pedidos_feitos}</div>
                      </div>
                      <div>
                        <div className="text-[10px] font-normal text-muted-foreground">Ticket médio</div>
                        <div className="font-medium">{formatBRL(stats.ticket_medio)}</div>
                      </div>
                      <div>
                        <div className="text-[10px] font-normal text-muted-foreground">Pontos</div>
                        <div className="font-medium">{stats.pontos}</div>
                      </div>
                      {stats.cashback_saldo > 0 && (
                        <div>
                          <div className="text-[10px] font-normal text-muted-foreground">Cashback</div>
                          <div className="font-medium">{formatBRL(stats.cashback_saldo)}</div>
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setClienteOpen(true)}
                      className={cn(buttonVariants({ size: "sm", variant: "outline" }), "w-full rounded-lg font-normal")}
                    >
                      Ver mais sobre o cliente
                    </button>
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <a
                    href={telHref}
                    className={cn(
                      buttonVariants({ size: "sm", variant: "outline" }),
                      "h-auto min-w-0 flex-1 rounded-lg py-2 text-center text-[11px] leading-tight font-normal whitespace-normal"
                    )}
                  >
                    <WhatsAppIcon size={12} className="shrink-0 text-emerald-600" /> Entrar em contato com o cliente
                  </a>
                  <a
                    href={waHref}
                    target="_blank"
                    rel="noreferrer"
                    className={cn(
                      buttonVariants({ size: "sm", variant: "outline" }),
                      "h-auto min-w-0 flex-1 rounded-lg py-2 text-center text-[11px] leading-tight font-normal whitespace-normal"
                    )}
                  >
                    <WhatsAppIcon size={12} className="shrink-0 text-emerald-600" /> Enviar pedido ao WhatsApp
                  </a>
                </div>

                <div className="flex flex-col gap-2.5 pt-1">
                  <div className="flex items-center gap-1.5 text-[10px] font-medium tracking-wide uppercase">
                    {(() => {
                      const TipoIcon = TIPO_ICONES[pedido.tipo];
                      return TipoIcon ? <TipoIcon size={12} style={{ color: TIPO_CORES[pedido.tipo] ?? undefined }} /> : null;
                    })()}
                    <span style={{ color: TIPO_CORES[pedido.tipo] ?? undefined }}>
                      {TIPO_LABELS[pedido.tipo] ?? pedido.tipo}
                    </span>
                    {pedido.origem && (
                      <span className="font-normal tracking-normal text-muted-foreground normal-case">
                        - Pedido feito {ORIGEM_LABELS[pedido.origem] ?? pedido.origem}
                      </span>
                    )}
                  </div>

                  {pedido.mesa_nome && (
                    <div className="flex items-center gap-1.5 text-[10px] font-normal text-muted-foreground">
                      <UtensilsCrossed size={11} />
                      Mesa: <span className="font-medium text-foreground">{pedido.mesa_nome}</span>
                    </div>
                  )}

                  {pedido.garcom_nome && (
                    <div className="flex items-center gap-1.5 text-[10px] font-normal text-muted-foreground">
                      <User size={11} />
                      Garçom: <span className="font-medium text-foreground">{pedido.garcom_nome}</span>
                    </div>
                  )}

                  {pedido.mesa_conta_solicitada_em && (
                    <div className="flex items-center gap-1.5 rounded-lg bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-medium text-amber-700">
                      <Wallet size={11} className="shrink-0" />
                      Conta solicitada pelo cliente
                    </div>
                  )}

                  {pedido.tipo === "entrega" && pedido.endereco_entrega && (
                    <div className="flex flex-col gap-1">
                      <span className="flex items-center gap-1.5 text-[10px] font-normal text-muted-foreground">
                        <MapPin size={11} /> Endereço
                      </span>
                      <span className="font-normal">{pedido.endereco_entrega}</span>
                    </div>
                  )}

                  {pedido.tipo === "entrega" && (
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="flex flex-col gap-1">
                        <span className="text-[10px] font-normal text-muted-foreground">Taxa de entrega</span>
                        <span className="font-normal">{formatBRL(pedido.taxa_entrega)}</span>
                      </div>
                      <div className="flex flex-col gap-1">
                        <span className="text-[10px] font-normal text-muted-foreground">Motoboy</span>
                        <button
                          type="button"
                          onClick={() => setMotoboyOpen(true)}
                          className="flex items-center gap-1 text-left font-normal text-primary hover:underline"
                        >
                          <Truck size={11} />
                          {pedido.motoboy_nome ?? "Vincular"}
                        </button>
                      </div>
                    </div>
                  )}

                  {pedido.tipo === "entrega" && pedido.endereco_entrega && (
                    <button
                      type="button"
                      onClick={copiarEndereco}
                      className="text-center text-[10px] font-normal text-primary hover:underline"
                    >
                      <Copy size={10} className="mr-1 inline" /> Copiar Endereço
                    </button>
                  )}
                </div>

                <div className="flex flex-col gap-1.5 border-t pt-2.5">
                  <div className="flex items-center gap-1.5 text-[10px] font-medium tracking-wide text-muted-foreground uppercase">
                    <Wallet size={11} /> Pagamento
                  </div>
                  {pagamentos.length > 0 ? (
                    pagamentos.map((p, i) => {
                      const isDinheiro = p.forma.toLowerCase() === "dinheiro";
                      const trocoValor = Number(pedido.troco ?? 0);
                      /* Pedido da loja antigo nao gravava valor_pago, so o troco: o cliente paga com o valor + o troco. */
                      const clientePagaCom =
                        pedido.valor_pago && Number(pedido.valor_pago) > 0 ? Number(pedido.valor_pago) : Number(p.valor) + (trocoValor > 0 ? trocoValor : 0);
                      return (
                        <div key={i} className="flex flex-col gap-0.5">
                          <div className="flex items-center justify-between">
                            <span className="font-normal text-muted-foreground capitalize">{p.forma}</span>
                            <span className="font-normal">{formatBRL(p.valor)}</span>
                          </div>
                          {isDinheiro ? (
                            <>
                              <div className="flex items-center justify-between text-muted-foreground">
                                <span className="font-normal">Cliente pagará com</span>
                                <span className="font-normal">{formatBRL(clientePagaCom)}</span>
                              </div>
                              <div className="flex items-center justify-between">
                                <span className="font-normal text-muted-foreground">Troco no valor de</span>
                                <span className="font-semibold">{formatBRL(trocoValor)}</span>
                              </div>
                            </>
                          ) : null}
                        </div>
                      );
                    })
                  ) : (
                    <span className="text-muted-foreground">-</span>
                  )}
                </div>

                {pedido.observacoes_cliente && (
                  <div className="flex flex-col gap-1 border-t pt-2.5">
                    <div className="text-[10px] font-medium tracking-wide text-muted-foreground uppercase">
                      Observações do cliente
                    </div>
                    <p className="font-normal">{pedido.observacoes_cliente}</p>
                  </div>
                )}

                {/* CPF/CNPJ no cupom: editavel enquanto a NFCe ainda pode ser emitida (vai junto no "Emitir") */}
                {nfceDisponivel && acoesNfce.podeEmitir && (
                  // px-1 pb-1: folga pro anel de foco do input, que o overflow-hidden da area de rolagem cortava
                  <div className="flex flex-col gap-1.5 border-t px-1 pt-2.5 pb-1">
                    <label htmlFor="cpf-cnpj-nota" className="text-[10px] font-medium tracking-wide text-muted-foreground uppercase">
                      CPF/CNPJ na nota (opcional)
                    </label>
                    <Input
                      id="cpf-cnpj-nota"
                      inputMode="numeric"
                      placeholder="Consumidor não identificado"
                      value={cpfCnpjNota}
                      onChange={(e) => setCpfCnpjNota(formatarCpfCnpj(e.target.value))}
                      aria-invalid={cpfCnpjNota !== "" && !validarCpfCnpj(cpfCnpjNota)}
                      className="max-w-60"
                    />
                    {cpfCnpjNota !== "" && !validarCpfCnpj(cpfCnpjNota) && <p className="text-[11px] text-destructive">CPF/CNPJ inválido.</p>}
                  </div>
                )}

                <div className="flex flex-col gap-1.5 border-t pt-2.5">
                  <div className="text-[10px] font-medium tracking-wide text-muted-foreground uppercase">
                    Resumo do pedido
                  </div>
                  <div className="flex flex-col gap-2.5">
                    {itens.map((item, i) => {
                      const grupos = agruparOpcoes(item.opcoes);
                      return (
                        <div key={i} className="flex items-start justify-between gap-2">
                          <span className="font-normal">
                            {item.quantidade}x {grupos.length > 0 ? nomeBaseItem(item.produto_nome) : item.produto_nome}
                            {grupos.length > 0 && (
                              <div className="mt-0.5 flex flex-col gap-1 text-[10px] text-muted-foreground">
                                {grupos.map((g, gi) => (
                                  <div key={gi}>
                                    <div className="font-medium text-foreground/70">{g.titulo}</div>
                                    {g.nomes.map((nome, ni) => (
                                      <div key={ni}>- {nome}</div>
                                    ))}
                                  </div>
                                ))}
                              </div>
                            )}
                            {item.observacoes ? (
                              item.observacoes.startsWith("[combo]") ? (
                                /* Combo: "[combo]" em destaque e cada componente numa linha. */
                                <span className="mt-0.5 block text-xs leading-snug font-normal text-muted-foreground">
                                  <span className="font-semibold text-primary">[combo]</span>
                                  {item.observacoes
                                    .slice("[combo]".length)
                                    .split("\n")
                                    .map((l) => l.trim())
                                    .filter(Boolean)
                                    .map((linha, li) => (
                                      <span key={li} className="block">
                                        {linha}
                                      </span>
                                    ))}
                                </span>
                              ) : (
                                <span className="block text-xs leading-snug font-normal whitespace-pre-line text-muted-foreground">{item.observacoes}</span>
                              )
                            ) : null}
                          </span>
                          <span className="shrink-0 font-normal">{formatBRL(item.preco * item.quantidade)}</span>
                        </div>
                      );
                    })}
                  </div>
                  {nfceDisponivel && notaFiscal?.status === "concluido" && (
                    <div className="mt-1 border-t pt-3 pb-1">
                      <p className="text-sm font-medium text-foreground">Nota fiscal (NFC-e)</p>
                      {/* Botoes na mesma linha do status, alinhados a ele */}
                      <div className="flex items-center justify-between gap-2">
                      <p className="flex min-w-0 items-center gap-1.5 text-sm font-normal whitespace-nowrap text-foreground">
                        <CircleCheck className="size-4 shrink-0 fill-emerald-600 text-white" aria-hidden /> Transmitida com sucesso
                      </p>
                      <div className="ml-auto flex shrink-0 items-center gap-1.5">
                        {notaFiscal.pdf_url && (
                          <a
                            href={notaFiscal.pdf_url}
                            target="_blank"
                            rel="noreferrer"
                            download
                            className="flex h-7 items-center gap-1 rounded-full bg-primary/10 px-2.5 text-xs font-normal whitespace-nowrap text-primary transition-colors hover:bg-primary/15"
                          >
                            <Download className="size-3.5" /> Baixar PDF
                          </a>
                        )}
                        {notaFiscal.pdf_url && (
                          <button
                            type="button"
                            onClick={() => imprimirNfce()}
                            disabled={imprimindoNfce}
                            className="flex h-7 cursor-pointer items-center gap-1 rounded-full bg-primary/10 px-2.5 text-xs font-normal whitespace-nowrap text-primary transition-colors hover:bg-primary/15 disabled:opacity-60"
                          >
                            {imprimindoNfce ? <Loader2 className="size-3.5 animate-spin" /> : <FileText className="size-3.5 fill-current" />} Imprimir NFC-e
                          </button>
                        )}
                        {(notaFiscal.xml_url?.startsWith("/") || acoesNfce.podeCancelar) && (
                          <DropdownMenu>
                            <DropdownMenuTrigger
                              aria-label="Mais opções da NFC-e"
                              className="flex size-7 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted"
                            >
                              <MoreHorizontal className="size-4" />
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-auto min-w-44 rounded-xl">
                              {notaFiscal.xml_url?.startsWith("/") && (
                                <DropdownMenuItem onClick={() => (window.location.href = notaFiscal.xml_url!)}>
                                  <FileCode2 /> Baixar XML
                                </DropdownMenuItem>
                              )}
                              {acoesNfce.podeCancelar && (
                                <DropdownMenuItem variant="destructive" onClick={() => setCancelarNfceOpen(true)}>
                                  <Ban /> Cancelar NFC-e
                                </DropdownMenuItem>
                              )}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        )}
                      </div>
                      </div>
                    </div>
                  )}
                  <div className="mt-1 flex flex-col gap-1 border-t pt-2">
                    <div className="flex items-center justify-between font-normal">
                      <span>Subtotal</span>
                      <span>{formatBRL(pedido.subtotal)}</span>
                    </div>
                    {Number(pedido.cashback_valor) > 0 && (
                      <div className="flex items-center justify-between font-normal text-muted-foreground">
                        <span>Cashback para o cliente</span>
                        <span>{formatBRL(pedido.cashback_valor)}</span>
                      </div>
                    )}
                    {/* Cupom e desconto manual nao se somam: com cupom, o desconto gravado e o do cupom. */}
                    {Number(pedido.desconto) > 0 && (
                      <div className="flex items-center justify-between font-normal text-muted-foreground">
                        <span>{pedido.cupom ? `Desconto do cupom ${pedido.cupom}` : "Desconto aplicado na hora"}</span>
                        <span>-{formatBRL(pedido.desconto)}</span>
                      </div>
                    )}
                    {pedido.cupom && !(Number(pedido.desconto) > 0) && (
                      <div className="flex items-center justify-between font-normal text-muted-foreground">
                        <span>Cupom {pedido.cupom}</span>
                        <span>Frete grátis</span>
                      </div>
                    )}
                    {Number(pedido.taxa_entrega) > 0 && (
                      <div className="flex items-center justify-between font-normal text-muted-foreground">
                        <span>Taxa de entrega</span>
                        <span>{formatBRL(pedido.taxa_entrega)}</span>
                      </div>
                    )}
                    {Number(pedido.taxa_servico) > 0 && (
                      <div className="flex items-center justify-between font-normal text-muted-foreground">
                        <span>Taxa de serviço (garçom)</span>
                        <span>{formatBRL(pedido.taxa_servico ?? 0)}</span>
                      </div>
                    )}
                    {Number(pedido.taxa_maquininha) > 0 && (
                      <div className="flex items-center justify-between font-normal text-muted-foreground">
                        <span>Taxa maquininha</span>
                        <span>{formatBRL(pedido.taxa_maquininha)}</span>
                      </div>
                    )}
                    {Number(pedido.cashback_usado) > 0 && (
                      <div className="flex items-center justify-between font-normal">
                        <span>Cashback usado</span>
                        <span>-{formatBRL(pedido.cashback_usado)}</span>
                      </div>
                    )}
                    <div className="flex items-center justify-between text-sm font-medium">
                      <span>Total</span>
                      <span>{formatBRL(pedido.total)}</span>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <p className="py-10 text-center text-sm text-muted-foreground">Pedido não encontrado.</p>
            )}
          </div>

          {pedido && (
            // flex-wrap: com NFCe sao ate 4 botoes — sem quebrar linha, o rodape alargava o modal inteiro e cortava o conteudo a direita
            <DialogFooter className="border-t-0 bg-transparent max-md:shrink-0 sm:flex-wrap">

              <Button
                variant="outline"
                size="lg"
                className="cursor-pointer rounded-full font-normal"
                onClick={() => setCancelarOpen(true)}
                disabled={pedido.status === "cancelado"}
              >
                <XCircle size={14} /> Cancelar pedido
              </Button>
              {/* Controles da NFCe num grupo: quebram de linha juntos, sempre lado a lado */}
              {nfceDisponivel && ((notaFiscal && notaFiscal.status !== "concluido") || acoesNfce.podeEmitir) && (
                <div className="flex flex-wrap justify-end gap-2">
              {notaFiscal && notaFiscal.status !== "concluido" && (
                <DropdownMenu>
                  <DropdownMenuTrigger render={<Button variant="outline" size="lg" className="cursor-pointer gap-2 rounded-full font-normal" />}>
                    <span className={cn("size-2 shrink-0 rounded-full", STATUS_NFCE_CORES[notaFiscal.status] ?? "bg-muted-foreground")} aria-hidden />
                    NFCe {STATUS_NFCE_LABELS[notaFiscal.status] ?? notaFiscal.status}
                    <ChevronDown size={14} className="text-muted-foreground" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" side="top" className="w-auto max-w-72 min-w-48 rounded-xl">
                    {notaFiscal.mensagem_erro && ["rejeitado", "denegado", "erro", "processando", "contingencia"].includes(notaFiscal.status) && (
                      <>
                        <DropdownMenuGroup>
                          <DropdownMenuLabel className={cn("font-normal whitespace-normal", notaFiscal.status !== "processando" && notaFiscal.status !== "contingencia" && "text-destructive")}>
                            {notaFiscal.mensagem_erro}
                          </DropdownMenuLabel>
                        </DropdownMenuGroup>
                        <DropdownMenuSeparator />
                      </>
                    )}
                    {notaFiscal.pdf_url && (notaFiscal.status === "concluido" || notaFiscal.status === "cancelado" || notaFiscal.status === "contingencia") && (
                      <DropdownMenuItem onClick={() => window.open(notaFiscal.pdf_url!, "_blank", "noopener")}>
                        <FileText /> Ver DANFE
                      </DropdownMenuItem>
                    )}
                    {notaFiscal.pdf_url && notaFiscal.status === "contingencia" && (
                      <DropdownMenuItem onClick={() => imprimirNfce()} disabled={imprimindoNfce}>
                        <Printer /> {imprimindoNfce ? "Imprimindo…" : "Imprimir DANFE"}
                      </DropdownMenuItem>
                    )}
                    {notaFiscal.xml_url?.startsWith("/") && notaFiscal.status === "concluido" && (
                      <DropdownMenuItem onClick={() => (window.location.href = notaFiscal.xml_url!)}>
                        <FileCode2 /> Baixar XML
                      </DropdownMenuItem>
                    )}
                    {(notaFiscal.status === "processando" || notaFiscal.status === "contingencia") && (
                      <DropdownMenuItem onClick={atualizarStatusNfce} disabled={atualizandoNfce}>
                        <RefreshCw />{" "}
                        {notaFiscal.status === "contingencia" ? (atualizandoNfce ? "Transmitindo…" : "Transmitir agora") : atualizandoNfce ? "Atualizando…" : "Atualizar status"}
                      </DropdownMenuItem>
                    )}
                    {acoesNfce.podeCancelar && (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem variant="destructive" onClick={() => setCancelarNfceOpen(true)}>
                          <Ban /> Cancelar NFCe
                        </DropdownMenuItem>
                      </>
                    )}
                    {!notaFiscal.mensagem_erro && notaFiscal.status !== "concluido" && notaFiscal.status !== "processando" && notaFiscal.status !== "contingencia" && !(notaFiscal.pdf_url && notaFiscal.status === "cancelado") && (
                      <DropdownMenuGroup>
                        <DropdownMenuLabel className="font-normal">Nenhuma ação disponível.</DropdownMenuLabel>
                      </DropdownMenuGroup>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
              {acoesNfce.podeEmitir && (
                <Button variant="outline" size="lg" className="cursor-pointer rounded-full font-normal" onClick={emitirNfce} disabled={emitindoNfce}>
                  {emitindoNfce ? "Emitindo…" : notaFiscal ? "Reemitir NFCe" : "Emitir NFCe"}
                </Button>
              )}
                </div>
              )}
              {finalizavel && (
                <Button
                  size="lg"
                  className="cursor-pointer rounded-full font-normal"
                  onClick={finalizar}
                  disabled={finalizando}
                >
                  {finalizando ? "Aguarde..." : "Mover para finalizado"}
                </Button>
              )}
            </DialogFooter>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={cancelarNfceOpen}
        onOpenChange={(v) => {
          setCancelarNfceOpen(v);
          if (!v) setJustificativaNfce("");
        }}
        titulo="Cancelar a NFCe?"
        descricao={
          <span className="block space-y-3">
            <span className="block">
              A nota será cancelada na SEFAZ. O prazo para cancelar costuma ser de 30 minutos após a emissão — depois disso a SEFAZ recusa.
            </span>
            <textarea
              value={justificativaNfce}
              onChange={(e) => setJustificativaNfce(e.target.value)}
              placeholder="Motivo do cancelamento (mínimo 15 caracteres)"
              maxLength={255}
              rows={3}
              className="block w-full resize-none rounded-md border bg-background px-3 py-2 text-sm text-foreground outline-none"
            />
          </span>
        }
        confirmando={cancelandoNfce}
        textoConfirmar="Cancelar NFCe"
        onConfirmar={cancelarNfce}
      />

      <ConfirmDialog
        open={cancelarOpen}
        onOpenChange={setCancelarOpen}
        titulo="Cancelar pedido?"
        descricao={
          <>
            O pedido <strong>#{pedido?.codigo}</strong> será marcado como cancelado e não poderá ser
            revertido.
          </>
        }
        confirmando={cancelando}
        textoConfirmar="Cancelar pedido"
        onConfirmar={cancelar}
      />

      {pedido && (
        <LinkMotoboyDialog
          open={motoboyOpen}
          onOpenChange={setMotoboyOpen}
          pedidoId={pedido.id}
          pedidoNome={`#${pedido.codigo} · ${pedido.nome}`}
          motoboys={motoboys}
          motoboyAtualId={pedido.motoboy_id}
          onVinculado={(motoboyId, motoboyNome) => {
            setPedido((prev) => (prev ? { ...prev, motoboy_id: motoboyId, motoboy_nome: motoboyNome || null } : prev));
            onAtualizado();
          }}
        />
      )}

      {pedido && (
        <>
          <EditarPedidoEscolhaDialog
            open={editarEscolhaOpen}
            onOpenChange={setEditarEscolhaOpen}
            pagamentoBloqueado={
              pedido.status === "cancelado"
                ? "Pedido cancelado não pode ter o pagamento alterado."
                : notaFiscal && (notaFiscal.status === "concluido" || notaFiscal.status === "processando")
                  ? "Este pedido já tem NFC-e emitida: cancele a nota antes de trocar o pagamento."
                  : null
            }
            itensPermitido={pdvPermitido}
            onPagamento={() => {
              setEditarEscolhaOpen(false);
              setEditarPagamentoOpen(true);
            }}
            onEndereco={
              pedido.tipo === "entrega" && pedido.status !== "cancelado"
                ? () => {
                    setEditarEscolhaOpen(false);
                    setEditarEnderecoOpen(true);
                  }
                : undefined
            }
            onItens={() => {
              setEditarEscolhaOpen(false);
              abrirPos(pedido.id);
              onOpenChange(false);
            }}
          />
          <EditarEnderecoDialog
            open={editarEnderecoOpen}
            onOpenChange={setEditarEnderecoOpen}
            pedidoId={pedido.id}
            enderecoAtual={pedido.endereco_entrega}
            onSalvo={() => {
              void carregar();
              onAtualizado();
            }}
          />
          <EditarPagamentoDialog
            open={editarPagamentoOpen}
            onOpenChange={setEditarPagamentoOpen}
            pedidoId={pedido.id}
            pagamentosAtuais={pagamentos}
            valorPagoAtual={pedido.valor_pago}
            onSalvo={() => {
              void carregar();
              onAtualizado();
            }}
          />
        </>
      )}

      <ClientePerfilDialog
        open={clienteOpen}
        onOpenChange={setClienteOpen}
        clienteId={pedido?.cliente_id ?? null}
      />
    </>
  );
}
