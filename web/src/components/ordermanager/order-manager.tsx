"use client";

import { useCabecalhoFixo, cabecalhoFixoClass } from "@/components/use-cabecalho-fixo";
import { useCallback, useEffect, useRef, useState } from "react";
import { ouvirPedidoAlterado } from "@/lib/pedidosSync";
import { useSearchParams, useRouter, usePathname } from "next/navigation";
import { toast } from "sonner";
import { Search, Plus, Filter, MoreVertical } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePosOverlay } from "@/components/pos/pos-overlay-provider";
import type { Motoboy, Pedido } from "@/lib/pedidos";
import { OrderCard } from "./order-card";
import { OrderDetailDialog } from "./order-detail-dialog";
import { PrintReceiptDialog } from "./print-receipt-dialog";
import { OrderSearchDialog } from "./order-search-dialog";
import { ConfirmDialog } from "./confirm-dialog";
import { LinkMotoboyDialog } from "./link-motoboy-dialog";
import { PushNotificacoes } from "./push-notificacoes";
import { COLUNAS, formatBRL } from "./constants";
import { cn } from "cn";

const TIPOS_CICLO = ["todos", "entrega", "retirada", "mesa"] as const;

type FiltroColuna = { tipo: (typeof TIPOS_CICLO)[number]; hoje: boolean };

/* Comparação completa (não só id/status/total/motoboy_id): uma edição pode mudar forma de
   pagamento, composição do pedido, endereço, cupom etc. sem mexer nesses 4 campos — com a
   assinatura restrita, o polling buscava os dados novos mas descartava em silêncio por
   "nada mudou", e só um F5 (que ignora esse cache local) mostrava a edição. */
function snapshot(pedidos: Pedido[]) {
  return JSON.stringify(pedidos);
}

function ehHoje(iso: string) {
  const d = new Date(iso.replace(" ", "T"));
  const hoje = new Date();
  return (
    d.getFullYear() === hoje.getFullYear() &&
    d.getMonth() === hoje.getMonth() &&
    d.getDate() === hoje.getDate()
  );
}

export function OrderManager({
  pedidosIniciais,
  motoboys,
  phpAdminUrl,
}: {
  pedidosIniciais: Pedido[];
  motoboys: Motoboy[];
  phpAdminUrl: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { abrir: abrirPos, pdvPermitido } = usePosOverlay();

  const [pedidos, setPedidos] = useState(pedidosIniciais);
  const [filtros, setFiltros] = useState<Record<string, FiltroColuna>>(() =>
    Object.fromEntries(COLUNAS.map((c) => [c.status, { tipo: "todos", hoje: false }]))
  );
  const [detalheId, setDetalheId] = useState<number | null>(null);
  const [imprimirId, setImprimirId] = useState<number | null>(null);
  const [buscaOpen, setBuscaOpen] = useState(false);
  const [recusarId, setRecusarId] = useState<number | null>(null);
  const [recusando, setRecusando] = useState(false);
  const [dragOverStatus, setDragOverStatus] = useState<string | null>(null);
  const [alertaMotoboy, setAlertaMotoboy] = useState<Pedido | null>(null);
  const [vincularManual, setVincularManual] = useState<Pedido | null>(null);

  /* Pausa o polling durante o arraste. Guarda QUANDO pausou (0 = livre): soltar o card em outra coluna
     recria o card la e o onDragEnd do card antigo nunca dispara, entao a pausa ficava presa e a tela
     parava de receber pedidos novos (loja/PDV) ate um F5. Por isso o onDrop tambem solta a pausa e,
     de seguranca, uma pausa com mais de 30 s e ignorada. */
  const pausadoDesdeRef = useRef(0);
  const arrastandoIdRef = useRef<number | null>(null);
  const ultimoSnapshotRef = useRef(snapshot(pedidosIniciais));

  /*
   * Movimentos em andamento (id -> status de destino) e um contador de "geracao" que sobe a cada clique.
   * Sem isso, uma leitura disparada antes (ou durante) um movimento chegava com o status antigo e o
   * card voltava por um instante para a coluna anterior antes de avancar — bem visivel ao mover
   * varios pedidos seguidos.
   */
  const movendoRef = useRef(new Map<number, string>());
  const geracaoRef = useRef(0);
  const filaPorPedidoRef = useRef(new Map<number, Promise<void>>());

  const carregarPedidos = useCallback(async () => {
    if (pausadoDesdeRef.current && Date.now() - pausadoDesdeRef.current < 30_000) return;
    pausadoDesdeRef.current = 0;
    const geracaoInicio = geracaoRef.current;
    try {
      const res = await fetch("/api/ordermanager/pedidos", { cache: "no-store" });
      const data = await res.json();
      if (!data.ok) return;
      /* Algum clique aconteceu enquanto a leitura viajava: ela pode estar velha. A leitura feita ao fim
         desse movimento traz o estado certo. */
      if (geracaoRef.current !== geracaoInicio) return;
      const movendo = movendoRef.current;
      const novos: Pedido[] = (data.pedidos ?? []).map((p: Pedido) => (movendo.has(p.id) ? { ...p, status: movendo.get(p.id)! } : p));
      const novoSnapshot = snapshot(novos);
      if (novoSnapshot === ultimoSnapshotRef.current) return;
      ultimoSnapshotRef.current = novoSnapshot;
      setPedidos(novos);
    } catch {
      // rede instavel; a proxima chamada do polling tenta de novo
    }
  }, []);

  useEffect(() => {
    const interval = setInterval(carregarPedidos, 5000);
    /* Voltar pra aba/janela (ou o navegador acordar uma aba congelada) atualiza na hora, sem
       esperar o proximo ciclo — evita clicar num pedido que ja mudou em outro aparelho. */
    const aoVoltar = () => {
      if (document.visibilityState === "visible") carregarPedidos();
    };
    window.addEventListener("focus", aoVoltar);
    document.addEventListener("visibilitychange", aoVoltar);
    /* Pedido lancado/editado no PDV (mesma aba ou outra) aparece na hora. */
    const pararPedidos = ouvirPedidoAlterado(carregarPedidos);
    return () => {
      pararPedidos();
      clearInterval(interval);
      window.removeEventListener("focus", aoVoltar);
      document.removeEventListener("visibilitychange", aoVoltar);
    };
  }, [carregarPedidos]);

  useEffect(() => {
    const pedidoParam = searchParams.get("pedido");
    if (pedidoParam) {
      setDetalheId(Number(pedidoParam));
      router.replace(pathname);
    }
    // Deps so em searchParams (nao []): clicar numa notificacao enquanto ja
    // se esta em /ordermanager navega pra mesma rota com query diferente,
    // sem remontar o componente — com deps vazio esse efeito so rodava no
    // mount inicial e o modal nunca abria nesse caso.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  function moverStatus(id: number, status: string) {
    /* Status que a tela mostra agora: o servidor recusa se o pedido ja mudou em outro aparelho. */
    const statusAtual = movendoRef.current.get(id) ?? pedidos.find((p) => p.id === id)?.status;
    geracaoRef.current++;
    movendoRef.current.set(id, status);
    ultimoSnapshotRef.current = ""; // forca re-render mesmo se o poll ainda nao pegou a mudanca
    setPedidos((prev) => prev.map((p) => (p.id === id ? { ...p, status } : p)));
    const endpoint = status === "finalizado" ? "/api/ordermanager/finalizar" : "/api/ordermanager/status";
    const body = status === "finalizado" ? { id } : { id, status, de: statusAtual };

    /* Cliques seguidos no MESMO pedido vao em ordem (aceito -> preparando nao chega antes do aceite). */
    const anterior = filaPorPedidoRef.current.get(id) ?? Promise.resolve();
    const atual = anterior.then(async () => {
      try {
        const res = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) toast.error(data.msg ?? "Erro ao mover o pedido.");
      } catch {
        toast.error("Erro ao mover o pedido.");
      } finally {
        if (movendoRef.current.get(id) === status) movendoRef.current.delete(id);
        if (filaPorPedidoRef.current.get(id) === atual) filaPorPedidoRef.current.delete(id);
        /* Le de novo so quando nenhum outro movimento esta no ar; o ultimo a terminar atualiza a tela. */
        if (movendoRef.current.size === 0) {
          geracaoRef.current++;
          carregarPedidos();
        }
      }
    });
    filaPorPedidoRef.current.set(id, atual);
  }

  function avancar(pedido: Pedido) {
    const proximo: Record<string, string> = {
      pendente: "aceito",
      aceito: "preparando",
      preparando: "entrega",
      entrega: "finalizado",
    };
    const alvo = proximo[pedido.status];
    if (!alvo) return;
    if (alvo === "entrega" && pedido.tipo === "entrega" && !pedido.motoboy_id) {
      setAlertaMotoboy(pedido);
      return;
    }
    moverStatus(pedido.id, alvo);
  }

  async function recusar() {
    if (!recusarId) return;
    setRecusando(true);
    try {
      const res = await fetch("/api/ordermanager/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: recusarId, status: "cancelado", de: pedidos.find((p) => p.id === recusarId)?.status }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        toast.error(data.msg ?? "Erro ao recusar o pedido.");
        setRecusarId(null);
        carregarPedidos();
        return;
      }
      toast.success("Pedido recusado.");
      setRecusarId(null);
      carregarPedidos();
    } finally {
      setRecusando(false);
    }
  }

  function onDragStart(e: React.DragEvent, id: number) {
    e.dataTransfer.setData("text/plain", String(id));
    arrastandoIdRef.current = id;
    pausadoDesdeRef.current = Date.now();
  }

  function onDragEnd() {
    arrastandoIdRef.current = null;
    pausadoDesdeRef.current = 0;
    setDragOverStatus(null);
  }

  function onDrop(e: React.DragEvent, status: string) {
    e.preventDefault();
    arrastandoIdRef.current = null;
    pausadoDesdeRef.current = 0;
    setDragOverStatus(null);
    const idStr = e.dataTransfer.getData("text/plain");
    const id = Number(idStr);
    if (!id) return;
    const pedido = pedidos.find((p) => p.id === id);
    if (!pedido || pedido.status === status) return;
    if (status === "entrega" && pedido.tipo === "entrega" && !pedido.motoboy_id) {
      setAlertaMotoboy(pedido);
      return;
    }
    moverStatus(id, status);
  }

  function cicloTipo(atual: FiltroColuna["tipo"]): FiltroColuna["tipo"] {
    const i = TIPOS_CICLO.indexOf(atual);
    return TIPOS_CICLO[(i + 1) % TIPOS_CICLO.length];
  }

  const pedidoAlertaAtual = alertaMotoboy;
  const { sentinelaRef, rolou } = useCabecalhoFixo();

  return (
    <div className="flex h-full flex-col gap-4 p-4 md:p-6">
      <div ref={sentinelaRef} aria-hidden className="-mb-4 h-0" />
      <div className={cabecalhoFixoClass(rolou, "flex flex-wrap items-center justify-between gap-3")}>
        <h1 className="text-lg font-semibold">Gestor de Pedidos</h1>
        <div className="flex items-center gap-2">
          <PushNotificacoes />
          <Button variant="outline" size="sm" className="rounded-full" onClick={() => setBuscaOpen(true)}>
            <Search size={14} /> Buscar pedido
          </Button>
          {pdvPermitido && (
            <button
              type="button"
              onClick={() => abrirPos()}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/80"
            >
              <Plus size={16} /> Novo pedido
            </button>
          )}
        </div>
      </div>

      <div className="grid flex-1 grid-cols-1 gap-1 overflow-x-auto sm:grid-cols-2 xl:grid-cols-4">
        {COLUNAS.map((coluna) => {
          const filtro = filtros[coluna.status];
          const pedidosColuna = pedidos.filter((p) => {
            if (p.status !== coluna.status) return false;
            if (filtro.tipo !== "todos" && p.tipo !== filtro.tipo) return false;
            if (filtro.hoje && !ehHoje(p.criado_em)) return false;
            return true;
          });
          const subtotal = pedidosColuna.reduce((acc, p) => acc + Number(p.total || 0), 0);

          return (
            <div
              key={coluna.status}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOverStatus(coluna.status);
              }}
              onDragLeave={() => setDragOverStatus((s) => (s === coluna.status ? null : s))}
              onDrop={(e) => onDrop(e, coluna.status)}
              className={cn(
                "flex min-h-[320px] flex-col overflow-hidden rounded border transition-shadow",
                dragOverStatus === coluna.status && "ring-2 ring-primary ring-offset-2"
              )}
            >
              <div className="bg-primary px-3 py-2 text-primary-foreground">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium">{coluna.label}</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      title="Só hoje"
                      onClick={() =>
                        setFiltros((f) => ({ ...f, [coluna.status]: { ...f[coluna.status], hoje: !f[coluna.status].hoje } }))
                      }
                      className={cn(
                        "flex size-5 items-center justify-center rounded-full bg-white/15 hover:bg-white/25",
                        filtro.hoje && "bg-white text-primary"
                      )}
                    >
                      <MoreVertical size={11} />
                    </button>
                    <button
                      type="button"
                      title={`Tipo: ${filtro.tipo}`}
                      onClick={() =>
                        setFiltros((f) => ({ ...f, [coluna.status]: { ...f[coluna.status], tipo: cicloTipo(f[coluna.status].tipo) } }))
                      }
                      className={cn(
                        "flex size-5 items-center justify-center rounded-full bg-white/15 hover:bg-white/25",
                        filtro.tipo !== "todos" && "bg-white text-primary"
                      )}
                    >
                      <Filter size={11} />
                    </button>
                  </div>
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="text-lg leading-none font-semibold">{pedidosColuna.length}</span>
                  <span className="text-xs font-normal text-white/85">{formatBRL(subtotal)}</span>
                </div>
              </div>

              <div className="flex max-h-[1300px] flex-1 flex-col gap-3 overflow-y-auto bg-gray-200 p-2 dark:bg-muted/40">
                {pedidosColuna.length === 0 && (
                  <div className="flex flex-1 items-center justify-center py-10 text-center text-xs text-muted-foreground">
                    Nenhum pedido aqui.
                  </div>
                )}
                {pedidosColuna.map((pedido) => (
                  <OrderCard
                    key={pedido.id}
                    pedido={pedido}
                    onAbrir={() => setDetalheId(pedido.id)}
                    onImprimir={() => setImprimirId(pedido.id)}
                    onAvancar={() => avancar(pedido)}
                    onRecusar={() => setRecusarId(pedido.id)}
                    onVincularMotoboy={() => setVincularManual(pedido)}
                    onDragStart={(e) => onDragStart(e, pedido.id)}
                    onDragEnd={onDragEnd}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </div>

      <OrderDetailDialog
        open={detalheId !== null}
        onOpenChange={(v) => !v && setDetalheId(null)}
        pedidoId={detalheId}
        motoboys={motoboys}
        phpAdminUrl={phpAdminUrl}
        onAtualizado={carregarPedidos}
      />

      <PrintReceiptDialog
        open={imprimirId !== null}
        onOpenChange={(v) => !v && setImprimirId(null)}
        pedidoId={imprimirId}
      />

      <OrderSearchDialog
        open={buscaOpen}
        onOpenChange={setBuscaOpen}
        onSelecionar={(id) => {
          setBuscaOpen(false);
          setDetalheId(id);
        }}
      />

      <ConfirmDialog
        open={recusarId !== null}
        onOpenChange={(v) => !v && setRecusarId(null)}
        titulo="Recusar pedido?"
        descricao="O pedido será marcado como cancelado e não poderá ser revertido."
        confirmando={recusando}
        textoConfirmar="Recusar pedido"
        onConfirmar={recusar}
      />

      {vincularManual && (
        <LinkMotoboyDialog
          open={!!vincularManual}
          onOpenChange={(v) => !v && setVincularManual(null)}
          pedidoId={vincularManual.id}
          pedidoNome={`#${vincularManual.codigo} · ${vincularManual.nome}`}
          motoboys={motoboys}
          motoboyAtualId={vincularManual.motoboy_id}
          onVinculado={() => {
            setVincularManual(null);
            carregarPedidos();
          }}
        />
      )}

      {pedidoAlertaAtual && (
        <LinkMotoboyDialog
          open={!!pedidoAlertaAtual}
          onOpenChange={(v) => !v && setAlertaMotoboy(null)}
          pedidoId={pedidoAlertaAtual.id}
          pedidoNome={`#${pedidoAlertaAtual.codigo} · ${pedidoAlertaAtual.nome}`}
          motoboys={motoboys}
          motoboyAtualId={pedidoAlertaAtual.motoboy_id}
          alerta
          onVinculado={() => {
            moverStatus(pedidoAlertaAtual.id, "entrega");
            setAlertaMotoboy(null);
          }}
          onPular={() => {
            moverStatus(pedidoAlertaAtual.id, "entrega");
            setAlertaMotoboy(null);
          }}
        />
      )}
    </div>
  );
}
