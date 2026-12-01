"use client";

import { avisarCatalogoAlterado } from "@/lib/catalogoSync";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  CheckCircle2,
  Gift,
  Layers,
  ListOrdered,
  MoreVertical,
  Package,
  Plus,
  Repeat,
  Search,
  Sparkles,
  Star,
  Trash2,
} from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Categoria, Produto } from "@/lib/produtos";
import { produtoProximoValidade } from "@/lib/produtoValidade";
import { PRODUTO_IMAGEM_PADRAO } from "@/lib/produtoImagem";
import type { Combo } from "@/lib/combos";
import { ProdutoFormDialog } from "./produto-form-dialog";
import { ComboFormDialog } from "./combo-form-dialog";
import { ComboCategoriaDialog } from "./combo-categoria-dialog";
import { CriarCategoriaDialog } from "./criar-categoria-dialog";
import { ReordenarCategoriasDialog } from "./reordenar-categorias-dialog";
import { ReordenarItensDialog } from "./reordenar-itens-dialog";
import { ScrollToTop } from "@/components/scroll-to-top";
import { ConfirmDialog } from "@/components/ordermanager/confirm-dialog";

function formatBRL(v: number) {
  return `R$ ${v.toFixed(2).replace(".", ",")}`;
}

const SEM_CATEGORIA: Categoria = { id: 0, nome: "Sem categoria", ativo: 1, ordem: null };

export function ProdutosManager({
  categorias,
  produtos,
  combos,
  phpAdminUrl,
}: {
  categorias: Categoria[];
  produtos: Produto[];
  combos: Combo[];
  phpAdminUrl: string;
}) {
  const router = useRouter();
  const [busca, setBusca] = useState("");
  // Cabecalho fixo: a borda inferior so aparece depois que a pagina rolou (separa do conteudo que passa por baixo)
  const [cabecalhoRolado, setCabecalhoRolado] = useState(false);
  useEffect(() => {
    const atualizar = () => setCabecalhoRolado(window.scrollY > 4);
    atualizar();
    window.addEventListener("scroll", atualizar, { passive: true });
    return () => window.removeEventListener("scroll", atualizar);
  }, []);
  const [somentePromo, setSomentePromo] = useState(false);
  const [statusFiltro, setStatusFiltro] = useState<"todos" | "ativos" | "inativos">("todos");
  const [formOpen, setFormOpen] = useState(false);
  const [categoriaDialogOpen, setCategoriaDialogOpen] = useState(false);
  const [reordenarOpen, setReordenarOpen] = useState(false);
  const [categoriaReordenarItens, setCategoriaReordenarItens] = useState<Categoria | null>(null);
  const [produtoEditando, setProdutoEditando] = useState<Produto | null>(null);
  const [categoriaEditando, setCategoriaEditando] = useState<Categoria | null>(null);
  const [categoriaParaNovoProduto, setCategoriaParaNovoProduto] = useState<number | null>(null);
  const [comboFormOpen, setComboFormOpen] = useState(false);
  const [comboEditando, setComboEditando] = useState<Combo | null>(null);
  const [categoriaParaNovoCombo, setCategoriaParaNovoCombo] = useState<number | null>(null);
  const [comboCategoriaOpen, setComboCategoriaOpen] = useState(false);
  const [categoriaParaExcluir, setCategoriaParaExcluir] = useState<Categoria | null>(null);
  const [excluindoCategoria, setExcluindoCategoria] = useState(false);

  /* Lista completa (sem filtros de busca/status), na ordem atual, para a tela de reordenar. */
  const itensReordenar = useMemo(() => {
    const catId = categoriaReordenarItens?.id;
    if (!catId) return { produtos: [], combos: [] };
    return {
      produtos: produtos.filter((p) => p.categoria_id === catId).map((p) => ({ id: p.id, nome: p.nome })),
      combos: combos.filter((c) => c.categoria_id === catId).map((c) => ({ id: c.id, nome: c.nome })),
    };
  }, [categoriaReordenarItens, produtos, combos]);

  const produtosFiltrados = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return produtos.filter((p) => {
      if (statusFiltro === "ativos" && p.ativo !== 1) return false;
      if (statusFiltro === "inativos" && p.ativo === 1) return false;
      if (somentePromo) {
        const emPromo = Boolean(p.preco_promocional) && p.promo_desativado !== 1;
        if (!emPromo) return false;
      }
      if (termo) {
        const alvo = `${p.nome} ${p.codigo ?? ""}`.toLowerCase();
        if (!alvo.includes(termo)) return false;
      }
      return true;
    });
  }, [produtos, busca, somentePromo, statusFiltro]);

  const combosFiltrados = useMemo(() => {
    return combos.filter((c) => {
      if (statusFiltro === "ativos" && c.ativo !== 1) return false;
      if (statusFiltro === "inativos" && c.ativo === 1) return false;
      return true;
    });
  }, [combos, statusFiltro]);

  const grupos = useMemo(() => {
    const porCategoria = new Map<number | null, Produto[]>();
    for (const p of produtosFiltrados) {
      const key = p.categoria_id;
      if (!porCategoria.has(key)) porCategoria.set(key, []);
      porCategoria.get(key)!.push(p);
    }
    const combosPorCategoria = new Map<number | null, Combo[]>();
    for (const c of combosFiltrados) {
      const key = c.categoria_id;
      if (!combosPorCategoria.has(key)) combosPorCategoria.set(key, []);
      combosPorCategoria.get(key)!.push(c);
    }
    const ordenados = categorias
      .map((c) => ({ categoria: c, produtos: porCategoria.get(c.id) ?? [], combos: combosPorCategoria.get(c.id) ?? [] }))
      .filter((g) => g.produtos.length > 0 || g.combos.length > 0 || (!busca && !somentePromo && statusFiltro === "todos"));
    const semCategoria = porCategoria.get(null) ?? [];
    const combosSemCategoria = combosPorCategoria.get(null) ?? [];
    if (semCategoria.length > 0 || combosSemCategoria.length > 0) {
      ordenados.push({ categoria: SEM_CATEGORIA, produtos: semCategoria, combos: combosSemCategoria });
    }
    return ordenados;
  }, [categorias, produtosFiltrados, combosFiltrados, busca, somentePromo, statusFiltro]);

  function abrirNovoProduto(categoriaId?: number) {
    setProdutoEditando(null);
    setCategoriaParaNovoProduto(categoriaId ?? null);
    setFormOpen(true);
  }

  /* Novo combo comeca escolhendo a categoria (ja marcada com a da linha clicada). */
  function abrirNovoCombo(categoriaId?: number) {
    setComboEditando(null);
    setCategoriaParaNovoCombo(categoriaId ?? null);
    setComboCategoriaOpen(true);
  }

  function abrirEdicaoCombo(combo: Combo) {
    setComboEditando(combo);
    setComboFormOpen(true);
  }

  async function toggleAtivoCombo(combo: Combo) {
    const novoAtivo = combo.ativo === 1 ? 0 : 1;
    await fetch("/api/combos/toggle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: combo.id, ativo: novoAtivo }),
    });
    avisarCatalogoAlterado();
    toast.success(novoAtivo ? "Combo ativado com sucesso" : "Combo desativado com sucesso");
    router.refresh();
  }

  async function toggleAtivoProduto(produto: Produto) {
    const novoAtivo = produto.ativo === 1 ? 0 : 1;
    await fetch("/api/produtos", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: produto.id, ativo: novoAtivo }),
    });
    avisarCatalogoAlterado();
    toast.success(novoAtivo ? "Produto ativado com sucesso" : "Produto desativado com sucesso");
    router.refresh();
  }

  async function toggleDestaqueProduto(produto: Produto) {
    const novoDestaque = produto.destaque === 1 ? 0 : 1;
    await fetch("/api/produtos", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: produto.id, destaque: novoDestaque }),
    });
    avisarCatalogoAlterado();
    toast.success(novoDestaque ? "Produto adicionado aos destaques" : "Produto removido dos destaques");
    router.refresh();
  }

  async function toggleAtivoCategoria(cat: Categoria) {
    const novoAtivo = cat.ativo === 1 ? 0 : 1;
    await fetch("/api/categorias", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: cat.id, nome: cat.nome, ativo: novoAtivo, modo_exibicao: cat.modo_exibicao }),
    });
    avisarCatalogoAlterado();
    toast.success(novoAtivo ? "Categoria ativada com sucesso" : "Categoria pausada com sucesso");
    router.refresh();
  }

  async function confirmarExclusaoCategoria() {
    if (!categoriaParaExcluir) return;
    setExcluindoCategoria(true);
    try {
      await fetch("/api/categorias", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: categoriaParaExcluir.id }),
      });
      avisarCatalogoAlterado();
      toast.success("Categoria excluída com sucesso");
      setCategoriaParaExcluir(null);
      router.refresh();
    } finally {
      setExcluindoCategoria(false);
    }
  }

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6 p-6 min-[1800px]:max-w-none">
      <ScrollToTop />
      {/* Fixo no topo ao rolar; no celular fica logo abaixo do header do app (44px + py-2 + borda + safe area) */}
      <div
        className={cn(
          "sticky top-[calc(max(0.5rem,env(safe-area-inset-top))+3.3125rem)] z-20 -mx-6 -mt-6 -mb-4 flex flex-wrap items-center justify-between gap-3 border-b bg-background/85 px-6 pt-6 pb-4 backdrop-blur-md transition-colors md:top-0",
          cabecalhoRolado ? "border-border" : "border-transparent"
        )}
      >
        <div>
          <h1 className="text-2xl font-semibold">Produtos</h1>
          <p className="text-sm text-muted-foreground">Aqui você cadastra e gerencia seus produtos e categorias</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="ghost" className="rounded-full" onClick={() => setReordenarOpen(true)}>
            <ListOrdered size={15} /> Reordenar categorias
          </Button>
          <Button
            className="rounded-full"
            onClick={() => {
              setCategoriaEditando(null);
              setCategoriaDialogOpen(true);
            }}
          >
            <Plus size={15} /> Adicionar categoria
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-muted/50 p-4">
        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" size={14} />
          <Input
            id="busca-produto"
            aria-label="Buscar produto"
            className="rounded-full bg-background pl-8"
            placeholder="Buscar por nome ou código do produto"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-1 rounded-full bg-muted p-1 text-sm">
            {(
              [
                { valor: "todos", label: "Todos" },
                { valor: "ativos", label: "Ativos" },
                { valor: "inativos", label: "Inativos" },
              ] as const
            ).map((opcao) => (
              <button
                key={opcao.valor}
                type="button"
                onClick={() => setStatusFiltro(opcao.valor)}
                className={cn(
                  "rounded-full px-3 py-1.5 font-medium transition-colors",
                  statusFiltro === opcao.valor ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                )}
              >
                {opcao.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <Switch checked={somentePromo} onCheckedChange={(v) => setSomentePromo(v === true)} />
            <span className="text-sm">Somente promo</span>
          </div>
        </div>
      </div>

      {produtos.length === 0 && (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed py-16 text-muted-foreground">
          <Package size={28} />
          <p className="text-sm">Nenhum produto cadastrado ainda.</p>
        </div>
      )}

      {grupos.map(({ categoria, produtos: itens, combos: comboItens }) => {
        const isSemCategoria = categoria.id === 0;
        return (
          <div key={categoria.id} className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <h2 className="text-base font-semibold">{categoria.nome}</h2>
                {!isSemCategoria && (
                  <>
                    <span
                      className={
                        categoria.ativo === 1
                          ? "rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-700"
                          : "rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground"
                      }
                    >
                      {categoria.ativo === 1 ? "ativa" : "pausada"}
                    </span>
                    <Switch checked={categoria.ativo === 1} onCheckedChange={() => toggleAtivoCategoria(categoria)} />
                  </>
                )}
              </div>
              {!isSemCategoria && (
                <div className="flex items-center gap-1.5">
                  <Button className="cursor-pointer rounded-full" onClick={() => abrirNovoProduto(categoria.id)}>
                    <Plus size={16} /> Adicionar
                  </Button>
                  <Button variant="outline" className="cursor-pointer rounded-full" onClick={() => abrirNovoCombo(categoria.id)}>
                    <Layers size={16} /> Combo
                  </Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={
                        <Button variant="outline" className="cursor-pointer rounded-full">
                          <MoreVertical size={16} /> Opções
                        </Button>
                      }
                    />
                    <DropdownMenuContent>
                      <DropdownMenuItem
                        onClick={() => {
                          setCategoriaEditando(categoria);
                          setCategoriaDialogOpen(true);
                        }}
                      >
                        Editar categoria
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => setCategoriaReordenarItens(categoria)}>Reordenar itens</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                  <button
                    onClick={() => setCategoriaParaExcluir(categoria)}
                    className="cursor-pointer rounded-full border p-2.5 text-muted-foreground hover:bg-muted hover:text-destructive"
                    aria-label="Excluir categoria"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              )}
            </div>

            {itens.length === 0 && comboItens.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhum produto nesta categoria ainda.</p>
            ) : (
              <div className="grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-3">
                {comboItens.map((c) => {
                  const imagemUrl = c.imagem ? (c.imagem.startsWith("http") ? c.imagem : `${phpAdminUrl}/${c.imagem}`) : null;
                  const emPromo = Boolean(c.preco_promocional) && c.promo_desativado !== 1;
                  return (
                    <div
                      key={`combo-${c.id}`}
                      onClick={() => abrirEdicaoCombo(c)}
                      className="flex cursor-pointer flex-col overflow-hidden rounded-xl border transition-shadow hover:shadow-md"
                    >
                      <div className="relative aspect-[4/3] w-full bg-muted">
                        {imagemUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={imagemUrl} alt={c.nome} className="size-full object-cover" />
                        ) : (
                          <div className="flex size-full items-center justify-center">
                            <Layers size={24} className="text-muted-foreground" />
                          </div>
                        )}
                        <span className="absolute top-1.5 left-1.5 flex items-center gap-1 rounded-full bg-background/90 px-2 py-0.5 text-[11px] font-medium">
                          <Layers size={11} /> Combo
                        </span>
                      </div>
                      <div className="flex flex-col gap-1 p-3">
                        <span className="truncate text-sm font-medium">{c.nome}</span>
                        <div className="flex items-center gap-1.5 text-sm">
                          {emPromo ? (
                            <>
                              <span className="text-muted-foreground line-through">{formatBRL(c.preco)}</span>
                              <span className="font-semibold text-primary">{formatBRL(c.preco_promocional!)}</span>
                            </>
                          ) : (
                            <span className="font-semibold">{formatBRL(c.preco)}</span>
                          )}
                        </div>
                        <div className="mt-1" onClick={(e) => e.stopPropagation()}>
                          <Switch checked={c.ativo === 1} onCheckedChange={() => toggleAtivoCombo(c)} />
                        </div>
                      </div>
                    </div>
                  );
                })}
                {itens.map((p) => {
                  const imagemUrl = p.imagem
                    ? p.imagem.startsWith("http")
                      ? p.imagem
                      : `${phpAdminUrl}/${p.imagem}`
                    : null;
                  const emPromo = Boolean(p.preco_promocional) && p.promo_desativado !== 1;
                  const proximoValidade = produtoProximoValidade(p.data_validade);
                  return (
                    <div
                      key={p.id}
                      onClick={() => {
                        setProdutoEditando(p);
                        setCategoriaParaNovoProduto(null);
                        setFormOpen(true);
                      }}
                      className={`flex cursor-pointer flex-col overflow-hidden rounded-2xl border transition-shadow hover:shadow-md ${
                        proximoValidade ? "border-red-600" : ""
                      }`}
                    >
                      <div className="relative aspect-[4/3] w-full bg-muted">
                        {
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={imagemUrl || PRODUTO_IMAGEM_PADRAO} alt={p.nome} className="size-full object-cover" />
                        }
                        {((p.pontos_ganho ?? 0) > 0 || (p.pontos_custo ?? 0) > 0) && (
                          <Tooltip>
                            <TooltipTrigger
                              render={
                                <span className="absolute top-1.5 left-1.5 flex size-7 items-center justify-center rounded-full bg-purple-700 text-white shadow-sm" />
                              }
                            >
                              <Sparkles size={14} />
                            </TooltipTrigger>
                            <TooltipContent
                              side="bottom"
                              align="start"
                              className="min-w-44 rounded-xl border border-purple-100 bg-background dark:border-purple-500/30 p-2.5 text-foreground shadow-lg"
                            >
                              <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-purple-700 uppercase">
                                <Sparkles size={12} /> Clube de pontos
                              </div>
                              <div className="flex flex-col gap-1">
                                {(p.pontos_ganho ?? 0) > 0 && (
                                  <div className="flex items-center gap-2 rounded-lg bg-purple-50 px-2 py-1.5 dark:bg-purple-500/15">
                                    <Gift size={13} className="shrink-0 text-purple-700" />
                                    <span className="text-muted-foreground">Ganha</span>
                                    <span className="ml-auto font-semibold text-purple-700">+{p.pontos_ganho} pts</span>
                                  </div>
                                )}
                                {(p.pontos_custo ?? 0) > 0 && (
                                  <div className="flex items-center gap-2 rounded-lg bg-purple-50 px-2 py-1.5 dark:bg-purple-500/15">
                                    <Repeat size={13} className="shrink-0 text-purple-700" />
                                    <span className="text-muted-foreground">Troca por</span>
                                    <span className="ml-auto font-semibold text-purple-700">{p.pontos_custo} pts</span>
                                  </div>
                                )}
                              </div>
                            </TooltipContent>
                          </Tooltip>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleDestaqueProduto(p);
                          }}
                          title={p.destaque === 1 ? "Remover dos destaques da loja" : "Marcar como destaque na loja"}
                          className={`absolute top-1.5 right-1.5 flex size-7 items-center justify-center rounded-full bg-background/90 shadow-sm transition-colors ${
                            p.destaque === 1 ? "text-amber-500" : "text-muted-foreground hover:text-amber-500"
                          }`}
                        >
                          <Star size={15} fill={p.destaque === 1 ? "currentColor" : "none"} />
                        </button>
                      </div>
                      <div className="flex flex-col gap-1 p-3">
                        <span className="truncate text-sm font-medium">{p.nome}</span>
                        {p.estoque_quantidade > 0 && (
                          <span className="flex items-center gap-1 text-xs text-emerald-600">
                            <CheckCircle2 size={12} /> {p.estoque_quantidade} em estoque
                          </span>
                        )}
                        <div className="flex items-center gap-1.5 text-sm">
                          {emPromo ? (
                            <>
                              <span className="text-muted-foreground line-through">{formatBRL(p.preco_base)}</span>
                              <span className="font-semibold text-primary">{formatBRL(p.preco_promocional!)}</span>
                            </>
                          ) : (
                            <span className="font-semibold">{formatBRL(p.preco_base)}</span>
                          )}
                        </div>
                        <div className="mt-1" onClick={(e) => e.stopPropagation()}>
                          <Switch checked={p.ativo === 1} onCheckedChange={() => toggleAtivoProduto(p)} />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}

      <ProdutoFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        categorias={categorias}
        produto={produtoEditando}
        categoriaPadrao={categoriaParaNovoProduto}
        phpAdminUrl={phpAdminUrl}
      />
      <CriarCategoriaDialog open={categoriaDialogOpen} onOpenChange={setCategoriaDialogOpen} categoria={categoriaEditando} />
      <ReordenarCategoriasDialog open={reordenarOpen} onOpenChange={setReordenarOpen} categorias={categorias} />
      {categoriaReordenarItens && (
        <ReordenarItensDialog
          key={categoriaReordenarItens.id}
          open
          onOpenChange={(v) => !v && setCategoriaReordenarItens(null)}
          categoriaId={categoriaReordenarItens.id}
          categoriaNome={categoriaReordenarItens.nome}
          produtos={itensReordenar.produtos}
          combos={itensReordenar.combos}
        />
      )}
      <ComboCategoriaDialog
        open={comboCategoriaOpen}
        onOpenChange={setComboCategoriaOpen}
        categorias={categorias}
        inicial={categoriaParaNovoCombo}
        onContinuar={(id) => {
          setCategoriaParaNovoCombo(id);
          setComboCategoriaOpen(false);
          setComboFormOpen(true);
        }}
      />
      <ComboFormDialog
        open={comboFormOpen}
        onOpenChange={setComboFormOpen}
        categorias={categorias}
        produtos={produtos}
        combo={comboEditando}
        categoriaPadrao={categoriaParaNovoCombo}
        phpAdminUrl={phpAdminUrl}
        onSalvo={() => router.refresh()}
      />
      <ConfirmDialog
        open={categoriaParaExcluir !== null}
        onOpenChange={(v) => !v && setCategoriaParaExcluir(null)}
        titulo="Excluir categoria"
        descricao={`Excluir a categoria "${categoriaParaExcluir?.nome}"? Os produtos dela ficam sem categoria.`}
        confirmando={excluindoCategoria}
        textoConfirmar="Excluir"
        onConfirmar={confirmarExclusaoCategoria}
      />
    </div>
  );
}
