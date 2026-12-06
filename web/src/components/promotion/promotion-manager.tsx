"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Images, Megaphone, Package, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatBRL } from "@/components/ordermanager/constants";
import type { Produto } from "@/lib/produtos";
import { PromoDialog } from "./promo-dialog";
import { FlyersDialog } from "./flyers-dialog";
import { cn } from "cn";

const ETIQUETAS_PROMO: Record<string, { label: string; cor: string }> = {
  recomendado: { label: "Recomendado", cor: "#2563eb" },
  mais_pedido: { label: "Mais pedido", cor: "#f59e0b" },
  novidade: { label: "Novidade", cor: "#16a34a" },
  edicao_limitada: { label: "Edição limitada", cor: "#9333ea" },
};

const SEM_CATEGORIA = { id: 0, nome: "Sem categoria" };

export function PromotionManager({
  produtosIniciais,
  limiteAtivas,
  flyersIniciais,
  flyerLinksIniciais,
  flyersAtivoInicial,
  phpAdminUrl,
}: {
  produtosIniciais: Produto[];
  limiteAtivas: number;
  flyersIniciais: string[];
  flyerLinksIniciais: string[];
  flyersAtivoInicial: boolean;
  phpAdminUrl: string;
}) {
  const [produtos, setProdutos] = useState(produtosIniciais);
  const [flyers, setFlyers] = useState(flyersIniciais);
  const [flyerLinks, setFlyerLinks] = useState(flyerLinksIniciais);
  const [flyersAtivo, setFlyersAtivo] = useState(flyersAtivoInicial);
  const [busca, setBusca] = useState("");

  const [produtoEditando, setProdutoEditando] = useState<Produto | null>(null);
  const [flyersOpen, setFlyersOpen] = useState(false);

  // Sentinela no topo: quando sai da tela, o cabecalho fixo ganha o efeito de vidro.
  const sentinelaRef = useRef<HTMLDivElement>(null);
  const [rolou, setRolou] = useState(false);
  useEffect(() => {
    const el = sentinelaRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(([entry]) => setRolou(!entry.isIntersecting));
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const ativasCount = produtos.filter((p) => p.em_promo).length;
  const limiteAtingido = ativasCount >= limiteAtivas;

  const produtosFiltrados = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    if (!termo) return produtos;
    return produtos.filter((p) => `${p.nome} ${p.codigo ?? ""}`.toLowerCase().includes(termo));
  }, [produtos, busca]);

  const grupos = useMemo(() => {
    const porCategoria = new Map<number, Produto[]>();
    const semCategoria: Produto[] = [];
    for (const p of produtosFiltrados) {
      if (p.categoria_id && p.categoria) {
        if (!porCategoria.has(p.categoria_id)) porCategoria.set(p.categoria_id, []);
        porCategoria.get(p.categoria_id)!.push(p);
      } else {
        semCategoria.push(p);
      }
    }
    const lista = Array.from(porCategoria.entries()).map(([id, itens]) => ({
      id,
      nome: itens[0].categoria as string,
      produtos: itens,
    }));
    if (semCategoria.length) {
      lista.push({ id: SEM_CATEGORIA.id, nome: SEM_CATEGORIA.nome, produtos: semCategoria });
    }
    return lista;
  }, [produtosFiltrados]);

  async function recarregar() {
    try {
      const res = await fetch("/api/promotion/listar", { cache: "no-store" });
      const data = await res.json();
      if (!data.ok) return;
      setProdutos(data.produtos);
      setFlyers(data.flyers);
      setFlyerLinks(data.flyer_links ?? []);
      setFlyersAtivo(data.flyers_ativo);
    } catch {
      // silencioso — a UI ja reflete o ultimo estado salvo com sucesso
    }
  }

  function abrirProduto(p: Produto) {
    if (limiteAtingido && !p.em_promo) {
      toast.error(`Você já tem ${limiteAtivas} produtos em promoção. Desative um para ativar outro.`);
      return;
    }
    setProdutoEditando(p);
  }

  return (
    <div className="flex h-full flex-col gap-4 p-4 md:p-6">
      <div ref={sentinelaRef} aria-hidden className="-mb-4 h-0" />
      <div
        className={cn(
          "sticky top-[calc(max(0.5rem,env(safe-area-inset-top))+3.25rem+1px)] z-20 -mx-4 -mt-4 flex flex-wrap items-center justify-between gap-3 px-4 pt-4 pb-3 transition-[background-color,box-shadow,backdrop-filter] duration-200 md:top-0 md:-mx-6 md:-mt-6 md:px-6 md:pt-6",
          rolou
            ? "bg-background/60 shadow-[0_8px_24px_-12px_rgb(0_0_0/0.12)] backdrop-blur-xl backdrop-saturate-150"
            : "bg-background",
        )}
      >
        <div>
          <h1 className="text-lg font-semibold">Lance uma Promoção</h1>
          <p className="text-sm text-muted-foreground">
            Escolha até {limiteAtivas} produtos para colocar em promoção por tempo limitado (
            {ativasCount}/{limiteAtivas} ativos)
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative w-56">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted-foreground" size={14} />
            <Input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar por nome ou código do produto"
              className="h-9 w-full rounded-full border-0 bg-muted/60 pl-9 text-sm placeholder:text-xs placeholder:text-muted-foreground/70"
            />
          </div>
          <Button size="sm" className="h-9 rounded-full px-4" onClick={() => setFlyersOpen(true)}>
            <Images size={14} /> Gerenciar slides de loja
          </Button>
        </div>
      </div>

      {grupos.length === 0 && (
        <p className="text-sm text-muted-foreground">
          {busca.trim() ? "Nenhum produto encontrado." : "Nenhum produto cadastrado ainda."}
        </p>
      )}

      {grupos.map((grupo) => (
        <div key={grupo.id} className="flex flex-col gap-2">
          <h2 className="text-sm font-semibold">{grupo.nome}</h2>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-3">
            {grupo.produtos.map((p) => {
              const imagemUrl = p.imagem
                ? p.imagem.startsWith("http")
                  ? p.imagem
                  : `${phpAdminUrl}/${p.imagem}`
                : null;
              const bloqueado = limiteAtingido && !p.em_promo;
              const etiqueta = p.em_promo && p.promo_etiqueta ? ETIQUETAS_PROMO[p.promo_etiqueta] : null;
              return (
                <div
                  key={p.id}
                  onClick={() => abrirProduto(p)}
                  className={cn(
                    "flex cursor-pointer flex-col overflow-hidden rounded-xl border transition-shadow hover:shadow-md",
                    bloqueado && "cursor-not-allowed opacity-45 hover:shadow-none"
                  )}
                  title={bloqueado ? `Você já tem ${limiteAtivas} produtos em promoção. Desative um para editar este.` : undefined}
                >
                  <div className="relative aspect-[4/3] w-full bg-muted">
                    {etiqueta && (
                      <span
                        className="absolute top-1.5 left-1.5 z-10 rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wide text-white uppercase"
                        style={{ background: etiqueta.cor }}
                      >
                        {etiqueta.label}
                      </span>
                    )}
                    {imagemUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={imagemUrl} alt={p.nome} className="size-full object-cover" />
                    ) : (
                      <div className="flex size-full items-center justify-center">
                        <Package size={24} className="text-muted-foreground" />
                      </div>
                    )}
                  </div>
                  <div className="flex flex-col gap-1 p-3">
                    <span className="truncate text-sm font-medium">{p.nome}</span>
                    {p.em_promo ? (
                      <>
                        <div className="flex items-center gap-1.5 text-sm">
                          <span className="text-muted-foreground line-through">{formatBRL(p.preco)}</span>
                          <span className="font-semibold text-primary">{formatBRL(p.preco_promocional!)}</span>
                        </div>
                        <span className="flex w-fit items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                          <Megaphone size={11} />
                          {p.dias_restantes !== null && p.dias_restantes !== undefined
                            ? `Faltam ${p.dias_restantes} dia${p.dias_restantes === 1 ? "" : "s"}`
                            : "Em promoção"}
                        </span>
                      </>
                    ) : (
                      <span className="text-sm font-semibold">{formatBRL(p.preco)}</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}

      <PromoDialog
        open={produtoEditando !== null}
        onOpenChange={(v) => !v && setProdutoEditando(null)}
        produto={produtoEditando}
        phpAdminUrl={phpAdminUrl}
        onSalvo={() => {
          setProdutoEditando(null);
          recarregar();
        }}
      />

      <FlyersDialog
        open={flyersOpen}
        onOpenChange={setFlyersOpen}
        flyers={flyers}
        flyerLinks={flyerLinks}
        flyersAtivo={flyersAtivo}
        phpAdminUrl={phpAdminUrl}
        onAtivoChange={setFlyersAtivo}
        onSalvo={(novos, links) => {
          setFlyers(novos);
          setFlyerLinks(links);
        }}
      />
    </div>
  );
}
