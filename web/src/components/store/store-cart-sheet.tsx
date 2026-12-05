"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CalendarCheck, ChevronDown, Loader2, ShoppingBag, Ticket } from "lucide-react";
import { StoreSheet } from "@/components/store/store-sheet";
import { PontosBadge } from "@/components/store/pontos-badge";
import { QtyStepper } from "@/components/store/qty-stepper";
import { useStoreTheme } from "@/components/store/store-theme";
import { avisarEstoqueIndisponivel } from "@/components/store/toast-estoque";
import { toast } from "sonner";
import { TOAST_CARRINHO_ID } from "@/components/store/use-store-cart";
import { consumoDoCarrinho } from "@/components/store/estoque-carrinho";
import { formatarPreco } from "@/lib/store/format";
import { PRODUTO_IMAGEM_PADRAO } from "@/lib/produtoImagem";
import type { StoreCartItem, StoreCrossSellProduto, StoreCupomResultado, StorePerfil } from "@/lib/store/types";

/* Nome base do produto, sem a variacao/opcoes concatenadas no final (ex.: "Açaí - Tradicional + Creme de
   Morango" vira so "Açaí") — usado quando `opcoesSelecionadas` ja tem a composicao estruturada pra listar. */
function nomeBaseItem(nome: string): string {
  const idx = nome.search(/ - | \+ /);
  return idx === -1 ? nome : nome.slice(0, idx);
}

/* Junta as linhas do mesmo produto (ex.: sabores diferentes de uma variacao) na ordem em que o
   produto apareceu primeiro — o carrinho mostra a foto e o nome uma vez so por produto. Combos e
   resgates de pontos ficam sempre separados. */
function agruparPorProduto(itens: StoreCartItem[]): StoreCartItem[][] {
  const grupos = new Map<string, StoreCartItem[]>();
  for (const item of itens) {
    const chave = item.tipo === "produto" && item.pontosCusto == null ? `produto-${item.id}` : item.key;
    const lista = grupos.get(chave);
    if (lista) lista.push(item);
    else grupos.set(chave, [item]);
  }
  return [...grupos.values()];
}

/* Titulo da escolha quando todas as linhas do produto sao uma escolha simples (so um grupo de
   opcoes, o mesmo em todas — ex.: "Escolha o sabor"); null quando ha combo, resgate por pontos ou
   mais de um grupo, que continuam no layout detalhado. */
function tituloEscolhaUnica(linhas: StoreCartItem[]): string | null {
  let titulo: string | null = null;
  for (const item of linhas) {
    if (item.combosels?.length || item.pontosCusto != null || !item.opcoesSelecionadas?.length) return null;
    const titulos = new Set(item.opcoesSelecionadas.map((o) => o.titulo));
    if (titulos.size !== 1) return null;
    const t = [...titulos][0];
    if (titulo !== null && t !== titulo) return null;
    titulo = t;
  }
  return titulo;
}

/* Agrupa `opcoesSelecionadas` por titulo (Sabores, Cremes, Mix...), preservando a ordem em que cada
   grupo apareceu pela primeira vez — mesma logica do resumo do pedido no admin. */
function agruparOpcoes(opcoes: { titulo: string; nome: string }[]): { titulo: string; nomes: string[] }[] {
  const grupos: { titulo: string; nomes: string[] }[] = [];
  for (const o of opcoes) {
    let grupo = grupos.find((g) => g.titulo === o.titulo);
    if (!grupo) {
      grupo = { titulo: o.titulo, nomes: [] };
      grupos.push(grupo);
    }
    grupo.nomes.push(o.nome);
  }
  return grupos;
}

/* Frase do cupom aplicado, ex.: "Você possui 5% de desconto para compras acima de R$ 20,00". */
function descricaoCupomAplicado(c: StoreCupomResultado): string {
  const beneficio =
    c.tipo === "frete"
      ? "frete grátis na entrega"
      : c.tipo === "percent"
        ? `${Number(Number(c.desconto).toFixed(2)).toLocaleString("pt-BR")}% de desconto`
        : `${formatarPreco(Number(c.desconto))} de desconto`;
  const minimo = Number(c.minimo ?? 0);
  return `Você possui ${beneficio}${minimo > 0 ? ` para compras acima de ${formatarPreco(minimo)}` : ""}`;
}

export function StoreCartSheet({
  open,
  onOpenChange,
  perfil,
  nomeLoja,
  logoLoja,
  itens,
  subtotal,
  onAtualizarQtd,
  onRemover,
  onAdicionar,
  onFinalizar,
  cupomAplicado,
  onCupomAplicadoChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  perfil: StorePerfil;
  nomeLoja: string;
  logoLoja: string;
  itens: StoreCartItem[];
  subtotal: number;
  onAtualizarQtd: (key: string, qtd: number) => void;
  onRemover: (key: string) => void;
  onAdicionar: (item: Omit<StoreCartItem, "key">) => void;
  onFinalizar: () => void;
  cupomAplicado: StoreCupomResultado | null;
  onCupomAplicadoChange: (c: StoreCupomResultado | null) => void;
}) {
  const { brown } = useStoreTheme();
  const lojaId = perfil.loja_id;
  const [sugestoes, setSugestoes] = useState<StoreCrossSellProduto[]>([]);
  const cuponsPublicos = perfil.cuponsPublicos ?? [];
  // Com cupons publicos a caixa ja vem aberta: o cliente ve os cupons sem precisar procurar.
  const [cupomAberto, setCupomAberto] = useState(cuponsPublicos.length > 0 && !cupomAplicado);
  const [cupomCodigo, setCupomCodigo] = useState(cupomAplicado?.codigo ?? perfil.cupomPreenchido ?? "");
  const [cupomErro, setCupomErro] = useState("");
  const [validandoCupom, setValidandoCupom] = useState<string | null>(null);

  const desconto = cupomAplicado && cupomAplicado.tipo !== "frete" ? cupomAplicado.valor : 0;
  const total = Math.max(0, subtotal - desconto);
  const cashbackEstimado = useMemo(
    () => (perfil.cashbackAtivo && perfil.cashbackPct > 0 ? (total * perfil.cashbackPct) / 100 : 0),
    [perfil.cashbackAtivo, perfil.cashbackPct, total]
  );

  /* Um cupom por pedido: aplicar outro troca o atual. `etapa: carrinho` deixa a regra de
     primeira compra pra quando o cliente informar o telefone (conferida de novo ao criar o pedido). */
  async function validarCupom(codigoEscolhido?: string, silencioso = false) {
    const codigo = (codigoEscolhido ?? cupomCodigo).trim().toUpperCase();
    if (!codigo) return;
    setValidandoCupom(codigo);
    setCupomErro("");
    try {
      const res = await fetch("/api/store/cupom-validar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ loja_id: lojaId, codigo, subtotal, etapa: "carrinho" }),
      });
      const data = await res.json();
      if (data.ok) {
        onCupomAplicadoChange(data as StoreCupomResultado);
        setCupomCodigo(data.codigo ?? codigo);
      } else {
        onCupomAplicadoChange(null);
        if (!silencioso || cupomAplicado) setCupomErro(data.msg ?? "Cupom invalido.");
      }
    } catch {
      if (!silencioso) setCupomErro("Erro ao validar cupom.");
    } finally {
      setValidandoCupom(null);
    }
  }

  /* Percentual e pedido minimo dependem do subtotal: ao mudar o carrinho, confere o cupom de novo. */
  useEffect(() => {
    if (!cupomAplicado) return;
    const t = setTimeout(() => validarCupom(cupomAplicado.codigo, true), 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subtotal]);

  /* Limite da linha: o estoque do produto menos o que as OUTRAS linhas (variacoes, combos) ja consomem. */
  const consumo = useMemo(() => consumoDoCarrinho(itens), [itens]);
  function limiteDaLinha(item: StoreCartItem) {
    if (item.estoqueMax === undefined || item.tipo !== "produto") return item.estoqueMax;
    return item.qtd + Math.max(0, item.estoqueMax - (consumo[item.id] ?? 0));
  }

  useEffect(() => {
    if (!open || itens.length === 0) {
      setSugestoes([]);
      return;
    }
    const idsProdutos = itens.filter((i) => i.tipo === "produto").map((i) => i.id);
    const nomes = itens.map((i) => i.nome);
    const qs = new URLSearchParams({
      loja_id: String(lojaId),
      produtos_ids: idsProdutos.join(","),
      produtos_nomes: JSON.stringify(nomes),
    });
    fetch(`/api/store/cross-sell?${qs.toString()}`)
      .then((r) => r.json())
      .then((data) => {
        if (data.ok && data.ativo) setSugestoes(data.produtos as StoreCrossSellProduto[]);
        else setSugestoes([]);
      })
      .catch(() => setSugestoes([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, lojaId, itens.map((i) => `${i.id}:${i.qtd}`).join(",")]);

  function adicionarSugestao(p: StoreCrossSellProduto) {
    onAdicionar({
      id: p.id,
      tipo: "produto",
      nome: p.nome,
      precoUnit: p.preco,
      qtd: 1,
      obs: "",
      imagem: p.imagem,
      estoqueMax: p.estoque,
      crossSell: true,
      pontosGanho: p.pontos_ganho,
    });
  }

  return (
    <StoreSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Meu carrinho"
      onBack={() => onOpenChange(false)}
      rightAction={
        itens.length > 0 ? (
          <button
            type="button"
            onClick={() => {
              itens.forEach((i) => onRemover(i.key));
              onCupomAplicadoChange(null);
              // mesmo id do aviso por item: substitui o "<ultimo item> removido" por um aviso unico
              toast.success("Carrinho esvaziado", { id: TOAST_CARRINHO_ID, duration: 2500 });
            }}
            className="text-[.8rem] text-neutral-400"
          >
            Limpar
          </button>
        ) : undefined
      }
      footer={
        itens.length > 0 ? (
          <div>
            {perfil.cuponsAtivo && cupomAplicado ? (
              <div className="mb-3 flex animate-in items-center gap-3 px-1 py-1.5 duration-300 fade-in-0 slide-in-from-top-1">
                <Ticket size={20} className="shrink-0 text-neutral-900" />
                <div className="min-w-0 flex-1">
                  <p className="text-[.86rem] font-bold text-neutral-900">{cupomAplicado.codigo}</p>
                  <p className="text-[.74rem] text-neutral-500">{descricaoCupomAplicado(cupomAplicado)}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onCupomAplicadoChange(null);
                    setCupomCodigo("");
                    setCupomErro("");
                    setCupomAberto(true);
                  }}
                  className="shrink-0 text-[.8rem] font-medium hover:underline"
                  style={{ color: brown }}
                >
                  Remover
                </button>
              </div>
            ) : perfil.cuponsAtivo && (
              <div className="mb-3">
                <button type="button" onClick={() => setCupomAberto((v) => !v)} className="flex w-full items-center gap-3 px-1 py-2 text-left">
                  <Ticket size={20} className="shrink-0" style={{ color: brown }} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[.88rem] font-semibold text-neutral-900">Cupons</span>
                    <span className="block text-[.78rem] text-neutral-500">Ver cupons da loja</span>
                  </span>
                  <ChevronDown size={18} className={`shrink-0 text-neutral-700 transition-transform duration-300 ${cupomAberto ? "rotate-180" : ""}`} />
                </button>
                {/* Abre/fecha com altura animada (grid 0fr -> 1fr) e fade, no ritmo das listas do sistema. */}
                <div
                  inert={!cupomAberto}
                  className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out ${cupomAberto ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}
                >
                  <div className="min-h-0 overflow-hidden">
                    <div className={`space-y-3 pt-2 transition-transform duration-300 ease-out ${cupomAberto ? "translate-y-0" : "-translate-y-2"}`}>
                      <label className="flex items-center gap-2 rounded-xl bg-neutral-100 px-3.5 py-2 focus-within:bg-neutral-50">
                        <span className="min-w-0 flex-1">
                          <span className="block text-[.72rem] text-neutral-600">Código de cupom</span>
                          <input
                            value={cupomCodigo}
                            onChange={(e) => {
                              setCupomCodigo(e.target.value.toUpperCase());
                              setCupomErro("");
                            }}
                            onKeyDown={(e) => e.key === "Enter" && validarCupom()}
                            placeholder="Ex.: 10OFFHOJE"
                            autoComplete="off"
                            enterKeyHint="done"
                            className="w-full bg-transparent text-base text-neutral-900 uppercase outline-none placeholder:text-neutral-400 placeholder:normal-case"
                          />
                        </span>
                        {cupomCodigo.trim() !== "" && (
                          <button
                            type="button"
                            onClick={() => validarCupom()}
                            disabled={validandoCupom !== null}
                            className="shrink-0 animate-in text-[.8rem] font-semibold duration-200 fade-in-0"
                            style={{ color: brown }}
                          >
                            {validandoCupom !== null && validandoCupom === cupomCodigo.trim().toUpperCase() ? <Loader2 size={15} className="animate-spin" /> : "Aplicar"}
                          </button>
                        )}
                      </label>
                      {cupomErro && <p className="-mt-1.5 px-1 text-[.74rem] text-red-600">{cupomErro}</p>}

                      {cuponsPublicos.map((c) => {
                        const falta = c.minimo > 0 && subtotal < c.minimo ? c.minimo - subtotal : 0;
                        const carregando = validandoCupom === c.codigo;
                        const beneficio =
                          c.tipo === "frete"
                            ? "Frete grátis na entrega"
                            : c.tipo === "percent"
                              ? `${Number(c.desconto.toFixed(2)).toLocaleString("pt-BR")}% de desconto`
                              : `${formatarPreco(c.desconto)} de desconto`;
                        return (
                          <button
                            key={c.codigo}
                            type="button"
                            disabled={falta > 0 || validandoCupom !== null}
                            onClick={() => validarCupom(c.codigo)}
                            className="flex w-full items-center gap-3.5 rounded-xl border border-neutral-200 px-4 py-3.5 text-left transition-colors hover:bg-neutral-50 disabled:cursor-not-allowed disabled:hover:bg-transparent"
                          >
                            <Ticket size={20} className={`shrink-0 ${falta > 0 ? "text-neutral-400" : "text-neutral-900"}`} />
                            <span className="min-w-0 flex-1">
                              <span className={`block text-[.86rem] font-semibold ${falta > 0 ? "text-neutral-500" : "text-neutral-900"}`}>
                                {c.tipo === "frete" ? "Cupom de frete grátis" : `Cupom de ${beneficio}`}
                              </span>
                              <span className="mt-0.5 block text-[.74rem] text-neutral-500">
                                {beneficio}
                                {c.minimo > 0 ? ` em compras acima de ${formatarPreco(c.minimo)}` : ""}
                                {c.primeiraCompra ? " · só na 1ª compra" : ""}
                              </span>
                              {falta > 0 && <span className="mt-0.5 block text-[.72rem] font-medium text-amber-600">Faltam {formatarPreco(falta)} para usar</span>}
                            </span>
                            {carregando ? (
                              <Loader2 size={20} className="shrink-0 animate-spin" style={{ color: brown }} />
                            ) : (
                              <span className={`size-5 shrink-0 rounded-full border-[1.5px] ${falta > 0 ? "border-neutral-200" : "border-neutral-300"}`} />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            )}

            <div className="mb-2.5 space-y-1 text-[.78rem]">
              <div className="flex justify-between text-neutral-500">
                <span>Subtotal</span>
                <span>{formatarPreco(subtotal)}</span>
              </div>
              {desconto > 0 && (
                <div className="flex justify-between" style={{ color: "#7c3aed" }}>
                  <span>Desconto</span>
                  <span>-{formatarPreco(desconto)}</span>
                </div>
              )}
              {cashbackEstimado > 0 && (
                <div className="flex justify-between text-emerald-600">
                  <span>Cashback a receber (apos 12 horas da compra)</span>
                  <span>{formatarPreco(cashbackEstimado)}</span>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[.72rem] text-neutral-500">Total da compra</p>
                <p className="text-[.98rem] font-bold text-neutral-900">
                  {formatarPreco(total)} <span className="text-[.72rem] font-normal text-neutral-500">/ {itens.length} itens</span>
                </p>
              </div>
              <button
                type="button"
                onClick={onFinalizar}
                className="shrink-0 rounded-full px-6 py-3 text-[.86rem] font-bold text-white"
                style={{ background: brown }}
              >
                Continuar
              </button>
            </div>
          </div>
        ) : undefined
      }
    >
      <div className="p-4">
        <div className="mb-3 flex items-center gap-2.5">
          <div className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-neutral-100 text-xs font-bold text-neutral-500">
            {logoLoja ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logoLoja} alt="" className="size-full object-cover" />
            ) : (
              nomeLoja.charAt(0)
            )}
          </div>
          <div>
            <p className="text-[.86rem] font-bold text-neutral-900">{nomeLoja}</p>
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="text-[.74rem] font-semibold"
              style={{ color: brown }}
            >
              Adicionar mais itens
            </button>
          </div>
        </div>

        {!perfil.lojaAberta &&
          (perfil.agendamentoDeliveryAtivo || perfil.agendamentoRetiradaAtivo ? (
            <div className="mb-3 flex items-start gap-2.5 rounded-xl border border-orange-200 bg-orange-50 px-3.5 py-3">
              <CalendarCheck size={18} className="mt-0.5 shrink-0 text-orange-500" />
              <div>
                <p className="text-[.84rem] font-bold text-orange-800">Loja fechada — pedido agendado disponível</p>
                <p className="mt-0.5 text-[.76rem] leading-relaxed text-orange-800">
                  A loja está fechada agora, mas você pode fazer um pedido agendado. Escolha <strong className="font-bold">Entrega agendada</strong> ou{" "}
                  <strong className="font-bold">Retirada agendada</strong> no checkout.
                </p>
              </div>
            </div>
          ) : (
            <div className="mb-3 flex items-start gap-2.5 rounded-xl border border-orange-200 bg-orange-50 px-3.5 py-3">
              <AlertTriangle size={18} className="mt-0.5 shrink-0 text-orange-500" />
              <div>
                <p className="text-[.84rem] font-bold text-orange-800">Loja fechada no momento</p>
                <p className="mt-0.5 text-[.76rem] leading-relaxed text-orange-800">Este estabelecimento está fechado no momento.</p>
              </div>
            </div>
          ))}

        {itens.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-16 text-neutral-300">
            <ShoppingBag size={30} />
            <p className="text-[.86rem] text-neutral-400">Nenhum item adicionado</p>
          </div>
        ) : (
          <>
            <div>
              {agruparPorProduto(itens).map((linhas) => {
                /* Produto de uma escolha so (ex.: sabor): cabecalho com foto, nome e o titulo da escolha,
                   e cada sabor numa linha "Queijo · R$ 3,50" com Remover e quantidade. */
                const tituloEscolha = tituloEscolhaUnica(linhas);
                if (tituloEscolha !== null) {
                  return (
                    <div key={linhas[0].key} className="border-b border-neutral-100 py-3 last:border-0">
                      <div className="flex items-center gap-2.5">
                        <div className="size-[50px] shrink-0 overflow-hidden rounded-lg bg-neutral-100">
                          {
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={linhas[0].imagem || PRODUTO_IMAGEM_PADRAO} alt="" className="size-full object-cover" />
                          }
                        </div>
                        <div className="min-w-0">
                          <p className="text-[.82rem] font-semibold [overflow-wrap:anywhere] text-neutral-900">{nomeBaseItem(linhas[0].nome)}</p>
                          <p className="mt-0.5 text-[.7rem] font-semibold text-neutral-500">{tituloEscolha}</p>
                        </div>
                      </div>
                      {linhas.map((item) => (
                        <div key={item.key} className="mt-1.5 border-t border-dashed border-neutral-100 pt-1.5 pl-[60px]">
                          <div className="flex items-center gap-2">
                            <p className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5 text-[.8rem] text-neutral-700">
                              <span className="truncate">{(item.opcoesSelecionadas ?? []).map((o) => o.nome).join(", ")}</span>
                              <span className="font-bold" style={{ color: brown }}>
                                · {formatarPreco(item.precoUnit)}
                              </span>
                              {perfil.clubePontosAtivo && item.pontosCusto == null && <PontosBadge pontos={(item.pontosGanho ?? 0) * item.qtd} />}
                            </p>
                            <button
                              type="button"
                              onClick={() => onRemover(item.key)}
                              className="shrink-0 text-[.72rem] text-neutral-400 hover:text-red-600"
                            >
                              Remover
                            </button>
                            <div className="shrink-0">
                              <QtyStepper
                                size="sm"
                                value={item.qtd}
                                min={0}
                                max={limiteDaLinha(item)}
                                onChange={(v) => (v <= 0 ? onRemover(item.key) : onAtualizarQtd(item.key, v))}
                                onMaxAtingido={avisarEstoqueIndisponivel}
                              />
                            </div>
                          </div>
                          {item.obs && <p className="mt-1 text-[.74rem] whitespace-pre-line text-neutral-400">{item.obs}</p>}
                        </div>
                      ))}
                    </div>
                  );
                }

                return (
                <div key={linhas[0].key} className="border-b border-neutral-100 py-3 last:border-0">
                  {linhas.map((item, indice) => {
                    const primeira = indice === 0;
                    const grupos = item.combosels
                      ? item.combosels.reduce<Record<string, typeof item.combosels>>((acc, s) => {
                          const chave = s.passoNome ?? "";
                          (acc[chave] ??= []).push(s);
                          return acc;
                        }, {})
                      : null;
                    const gruposOpcoes = !grupos && item.opcoesSelecionadas?.length ? agruparOpcoes(item.opcoesSelecionadas) : null;
                    const obsLivre = grupos ? (item.obsUsuario ?? "") : item.obs;
                    const nomeExibido = gruposOpcoes ? nomeBaseItem(item.nome) : item.nome;

                    return (
                      <div key={item.key} className={primeira ? "" : "mt-3 border-t border-dashed border-neutral-100 pt-3"}>
                        <div className="flex gap-2.5">
                          {primeira ? (
                            <div className="size-[50px] shrink-0 overflow-hidden rounded-lg bg-neutral-100">
                              {
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={item.imagem || PRODUTO_IMAGEM_PADRAO} alt="" className="size-full object-cover" />
                              }
                            </div>
                          ) : (
                            /* Mesmo produto da linha de cima (outra combinacao de opcoes): sem repetir foto e nome. */
                            <div className="w-[50px] shrink-0" />
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-2">
                              {primeira ? <p className="min-w-0 text-[.82rem] font-semibold [overflow-wrap:anywhere] text-neutral-900">{nomeExibido}</p> : <span />}
                              <button
                                type="button"
                                onClick={() => onRemover(item.key)}
                                className="shrink-0 text-[.72rem] text-neutral-400 hover:text-red-600"
                              >
                                Remover
                              </button>
                            </div>
                            <p className="mt-0.5 text-[.82rem] font-bold" style={{ color: brown }}>
                              {formatarPreco(item.precoUnit)}
                            </p>
                            {perfil.clubePontosAtivo && item.pontosCusto == null && (
                              <div className="mt-1">
                                <PontosBadge pontos={(item.pontosGanho ?? 0) * item.qtd} />
                              </div>
                            )}
                          </div>
                          <div className="shrink-0">
                            <QtyStepper
                              size="sm"
                              value={item.qtd}
                              min={0}
                              max={item.pontosCusto != null ? 1 : limiteDaLinha(item)}
                              onChange={(v) => (v <= 0 ? onRemover(item.key) : onAtualizarQtd(item.key, v))}
                              onMaxAtingido={item.pontosCusto == null ? avisarEstoqueIndisponivel : undefined}
                            />
                          </div>
                        </div>

                        {grupos &&
                          Object.entries(grupos).map(([passoNome, sels]) => (
                            <div key={passoNome} className="mt-2 pl-[60px]">
                              {passoNome && <p className="text-[.7rem] font-semibold text-neutral-500">{passoNome}</p>}
                              {sels?.map((s) => (
                                <p key={s.id} className="text-[.76rem] text-neutral-600">
                                  <span className="mr-1 text-neutral-400">{s.qtd}</span>
                                  {s.nome}
                                </p>
                              ))}
                            </div>
                          ))}
                        {gruposOpcoes &&
                          gruposOpcoes.map((g) => (
                            <div key={g.titulo} className="mt-2 pl-[60px]">
                              <p className="text-[.7rem] font-semibold text-neutral-500">{g.titulo}</p>
                              {g.nomes.map((nome, ni) => (
                                <p key={ni} className="text-[.76rem] text-neutral-600">
                                  - {nome}
                                </p>
                              ))}
                            </div>
                          ))}
                        {obsLivre && <p className="mt-1.5 pl-[60px] text-[.74rem] whitespace-pre-line text-neutral-400">{obsLivre}</p>}
                      </div>
                    );
                  })}
                </div>
                );
              })}
            </div>

            {sugestoes.length > 0 && (
              <div className="mt-4">
                <p className="mb-2.5 text-[.82rem] font-bold text-neutral-900">Peça também</p>
                <div className="flex gap-2.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {sugestoes.map((p) => (
                    <div key={p.id} className="w-[110px] shrink-0 rounded-xl border border-neutral-100 p-2">
                      <div className="relative mb-1.5 h-[68px] w-full overflow-hidden rounded-lg bg-neutral-100">
                        {
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={p.imagem || PRODUTO_IMAGEM_PADRAO} alt="" className="size-full object-cover" />
                        }
                        <button
                          type="button"
                          onClick={() => adicionarSugestao(p)}
                          className="absolute right-1 bottom-1 flex size-6 items-center justify-center rounded-full border-2 border-white text-white shadow-sm"
                          style={{ background: brown }}
                        >
                          +
                        </button>
                      </div>
                      <p className="line-clamp-2 text-[.72rem] leading-tight text-neutral-800">{p.nome}</p>
                      <p className="mt-1 text-[.74rem] font-bold text-neutral-900">{formatarPreco(p.preco)}</p>
                      {perfil.clubePontosAtivo && (
                        <div className="mt-1">
                          <PontosBadge pontos={p.pontos_ganho ?? 0} />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </StoreSheet>
  );
}
