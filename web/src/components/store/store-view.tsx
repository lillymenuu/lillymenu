"use client";

import { ouvirCatalogoAlterado } from "@/lib/catalogoSync";
import { useEffect, useRef, useState } from "react";
import {
  AtSign,
  ChevronDown,
  ChevronRight,
  Clock3,
  Coins,
  Gift,
  Home,
  Layers,
  List,
  Percent,
  RefreshCw,
  Search,
  Share2,
  ShoppingBag,
  Star,
} from "lucide-react";
import { formatarPreco } from "@/lib/store/format";
import { PRODUTO_IMAGEM_PADRAO } from "@/lib/produtoImagem";
import type { StoreCatalogo, StoreCombo, StoreCupomResultado, StorePedidoSnapshot, StorePedidosClienteResposta, StorePerfil, StoreProduto } from "@/lib/store/types";
import { StoreThemeProvider, useStoreTheme } from "@/components/store/store-theme";
import { useStoreCart } from "@/components/store/use-store-cart";
import { trackStoreEvento } from "@/lib/store/tracking";
import { StoreProdutoDialog } from "@/components/store/store-produto-dialog";
import { StoreComboDialog } from "@/components/store/store-combo-dialog";
import { StoreCartSheet } from "@/components/store/store-cart-sheet";
import { StoreCheckoutDialog } from "@/components/store/store-checkout-dialog";
import { StoreSuccessDialog } from "@/components/store/store-success-dialog";
import { StoreInfoDialog } from "@/components/store/store-info-dialog";
import { StoreAuthModal } from "@/components/store/store-auth-modal";
import { StorePedidosSheet } from "@/components/store/store-pedidos-sheet";
import { StorePontosSheet } from "@/components/store/store-pontos-sheet";
import { consumoDoCarrinho } from "@/components/store/estoque-carrinho";
import { avisarEstoqueIndisponivel } from "@/components/store/toast-estoque";
import { StoreBuscaModal } from "@/components/store/store-busca-modal";
import { StoreFlyerSlider } from "@/components/store/store-flyer-slider";
import { StorePromoListaModal } from "@/components/store/store-promo-lista-modal";

function isCombo(item: StoreProduto | StoreCombo): item is StoreCombo {
  return "tipo" in item && item.tipo === "combo";
}

/* Unidades de cada variacao de um produto que ja estao no carrinho (saem do estoque proprio da variacao). */
function consumoVariacoesDoProduto(itens: { tipo: string; id: number; variacaoId?: number | null; qtd: number }[], produtoId: number) {
  const consumo: Record<number, number> = {};
  for (const i of itens) {
    if (i.tipo !== "produto" || i.id !== produtoId || !i.variacaoId) continue;
    consumo[i.variacaoId] = (consumo[i.variacaoId] ?? 0) + i.qtd;
  }
  return consumo;
}

/* Mesma prioridade do loja.php: pausa programada ativa mostra o titulo dela. */
function textoStatusLoja(perfil: StorePerfil) {
  if (perfil.lojaAberta) return perfil.fechaAs ? `Aberto até às ${perfil.fechaAs.slice(0, 5)}` : "Aberto agora";
  if (perfil.pausaAtivaTitulo) {
    // Titulo que ja fala em pausa (ex.: "Pausa programada") dispensa o prefixo, senao repete.
    const titulo = perfil.pausaAtivaTitulo.trim();
    return /^pausa/i.test(titulo) ? titulo : `Pausa programada: ${titulo}`;
  }
  return `Fechado${perfil.proximoHorario ? `, abriremos ${perfil.proximoHorario}` : ""}`;
}

/** Etiqueta de status: verde com ponto quando aberta, vermelha quando fechada/em pausa. */
function StatusLojaPill({ perfil, className = "" }: { perfil: StorePerfil; className?: string }) {
  const aberta = perfil.lojaAberta;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[.78rem] leading-none font-semibold ${
        aberta ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-600"
      } ${className}`}
    >
      <span className={`size-1.5 shrink-0 rounded-full ${aberta ? "bg-emerald-500" : "bg-red-500"}`} />
      {textoStatusLoja(perfil)}
    </span>
  );
}

export function StoreView({ perfil, catalogo }: { perfil: StorePerfil; catalogo: StoreCatalogo }) {
  return (
    <StoreThemeProvider brown={perfil.temaCorMenu}>
      <StoreViewInner perfil={perfil} catalogo={catalogo} />
    </StoreThemeProvider>
  );
}

function StoreViewInner({ perfil: perfilInicial, catalogo }: { perfil: StorePerfil; catalogo: StoreCatalogo }) {
  const { brown } = useStoreTheme();
  const [perfil, setPerfil] = useState(perfilInicial);
  const cart = useStoreCart(perfil.loja_id);

  /* Menu de baixo do celular so aparece depois que o cliente comeca a rolar a pagina. */
  const [navVisivel, setNavVisivel] = useState(false);
  useEffect(() => {
    const aoRolar = () => setNavVisivel(window.scrollY > 80);
    aoRolar();
    window.addEventListener("scroll", aoRolar, { passive: true });
    return () => window.removeEventListener("scroll", aoRolar);
  }, []);

  const [produtoAberto, setProdutoAberto] = useState<StoreProduto | null>(null);
  const [comboAberto, setComboAberto] = useState<StoreCombo | null>(null);
  const [cartAberto, setCartAberto] = useState(false);
  const [checkoutAberto, setCheckoutAberto] = useState(false);
  const [pedidoConfirmado, setPedidoConfirmado] = useState<{ codigo: number | string; snapshot: StorePedidoSnapshot } | null>(null);
  const [buscaAberta, setBuscaAberta] = useState(false);
  const [infoAberto, setInfoAberto] = useState(false);
  const [cupomAplicado, setCupomAplicado] = useState<StoreCupomResultado | null>(null);
  const [promoListaAberta, setPromoListaAberta] = useState(false);
  const [authModalAberto, setAuthModalAberto] = useState(false);
  const [authTelefoneInicial, setAuthTelefoneInicial] = useState("");
  const [authDestino, setAuthDestino] = useState<"pedidos" | "pontos">("pedidos");
  const [pedidosSheetAberto, setPedidosSheetAberto] = useState(false);
  const [pedidosCliente, setPedidosCliente] = useState<StorePedidosClienteResposta["cliente"] | null>(null);
  const [pedidosResumo, setPedidosResumo] = useState<
    { id: number; tipo: string; forma_pagamento: string; total: number; criado_em: string; token: string }[]
  >([]);
  const [pontosSheetAberto, setPontosSheetAberto] = useState(false);
  const [categoriaAtiva, setCategoriaAtiva] = useState<number | null>(catalogo.categorias[0]?.id ?? null);
  const [catalogoAtualizadoVisivel, setCatalogoAtualizadoVisivel] = useState(false);
  const [navFixoVisivel, setNavFixoVisivel] = useState(false);
  const [categoriaMenuAberto, setCategoriaMenuAberto] = useState(false);
  const [destaquesTemMais, setDestaquesTemMais] = useState(false);

  const sectionRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const catNavRef = useRef<HTMLDivElement>(null);
  const navFixoRef = useRef<HTMLDivElement>(null);
  const destaquesScrollRef = useRef<HTMLDivElement>(null);
  const catalogoVersaoRef = useRef(perfilInicial.catalogoVersao);
  const catalogoBannerMostradoRef = useRef(false);
  const interacaoRef = useRef(false);

  useEffect(() => {
    function onScroll() {
      const entries = Object.entries(sectionRefs.current);
      let closest: { id: number; top: number } | null = null;
      for (const [idStr, el] of entries) {
        if (!el) continue;
        const top = el.getBoundingClientRect().top;
        if (top <= 140 && (closest === null || top > closest.top)) {
          closest = { id: Number(idStr), top };
        }
      }
      if (closest) setCategoriaAtiva(closest.id);
      setNavFixoVisivel((catNavRef.current?.getBoundingClientRect().top ?? Infinity) <= 0);
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  /* Snapshot pro polling ler sem precisar recriar o interval a cada
     mudanca de carrinho/modal aberto. Precisa cobrir TODO modal/sheet que o
     cliente pode estar vendo — qualquer um de fora dessa lista (ja aconteceu com
     pedidoConfirmado e pedidosSheetAberto) deixa o reload automatico abaixo
     derrubar a tela na cara do cliente assim que o catalogo muda de versao. */
  useEffect(() => {
    interacaoRef.current =
      cart.itens.length > 0 ||
      produtoAberto !== null ||
      comboAberto !== null ||
      cartAberto ||
      checkoutAberto ||
      infoAberto ||
      pedidoConfirmado !== null ||
      buscaAberta ||
      promoListaAberta ||
      authModalAberto ||
      pedidosSheetAberto ||
      pontosSheetAberto;
  });

  /* Funil de conversao: 1 visita por sessao do navegador (o dashboard conta visitantes unicos). */
  useEffect(() => {
    try {
      const chave = `tr_visita_${perfil.loja_id}`;
      if (sessionStorage.getItem(chave)) return;
      sessionStorage.setItem(chave, "1");
    } catch {
      /* sem sessionStorage: registra mesmo assim */
    }
    trackStoreEvento(perfil.loja_id, "visita");
  }, [perfil.loja_id]);

  /* Loja publica: horario/pausa/catalogo podem mudar no admin a qualquer
     momento enquanto o cliente esta navegando. Mesmo mecanismo do loja.js
     legado (_atualizarLojaStatus/_verificarNovaCatalogoVersao); aqui a cada 5s pra alteracao do admin chegar rapido no celular do cliente (so roda com a aba visivel). */
  useEffect(() => {
    async function verificarStatus() {
      if (document.visibilityState !== "visible") return;
      try {
        const res = await fetch(`/api/store/loja-status?loja_id=${perfil.loja_id}`);
        const d = await res.json();
        if (!d.ok) return;
        setPerfil((p) => ({
          ...p,
          lojaAberta: d.aberto,
          receberPedidosAtivo: d.receberPedidosAtivo !== false,
          notificarPedidoWhatsappAtivo: d.notificarPedidoWhatsappAtivo !== false,
          entAtiva: d.entAtiva,
          retAtiva: d.retAtiva,
          pausaAtivaTitulo: d.pausaTitulo || "",
          pausaAtivaFim: d.pausaFim || "",
          proximoHorario: d.proximoHorario || "",
          fechaAs: d.fechaAs || "",
          semanaHorarios: Array.isArray(d.semana) ? d.semana : p.semanaHorarios,
        }));
        if (d.catalogoVersao && d.catalogoVersao !== catalogoVersaoRef.current) {
          catalogoVersaoRef.current = d.catalogoVersao;
          if (catalogoBannerMostradoRef.current) return;
          if (!interacaoRef.current) {
            window.location.reload();
            return;
          }
          catalogoBannerMostradoRef.current = true;
          setCatalogoAtualizadoVisivel(true);
        }
      } catch {
        // silencioso — polling nao pode travar a navegacao do cliente
      }
    }
    const id = setInterval(verificarStatus, 5000);
    /* Sem esperar o proximo ciclo de 5s: confere na hora quando o cliente volta pra aba
       (o polling fica parado com a aba escondida) e quando o admin, aberto no mesmo
       navegador, avisa que salvou algo no cardapio (BroadcastChannel). */
    function aoVoltar() {
      if (document.visibilityState === "visible") verificarStatus();
    }
    document.addEventListener("visibilitychange", aoVoltar);
    window.addEventListener("focus", aoVoltar);
    const pararDeOuvir = ouvirCatalogoAlterado(() => verificarStatus());
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", aoVoltar);
      window.removeEventListener("focus", aoVoltar);
      pararDeOuvir();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [perfil.loja_id]);

  /* scrollIntoView sozinho para o titulo da categoria embaixo da barra fixa (nav de
     categorias sticky e, quando visivel, a barra de vidro) — desconta a altura de
     quem estiver cobrindo o topo nesse momento pra o nome da categoria ficar visivel. */
  function irParaCategoria(id: number) {
    setCategoriaAtiva(id);
    const el = sectionRefs.current[id];
    if (!el) return;
    const alturaBarra = navFixoVisivel ? (navFixoRef.current?.offsetHeight ?? 0) : (catNavRef.current?.offsetHeight ?? 0);
    const top = el.getBoundingClientRect().top + window.scrollY - alturaBarra - 12;
    window.scrollTo({ top, behavior: "smooth" });
  }

  /* Seta da direita dos Destaques: so aparece (desktop) enquanto da pra rolar mais pra direita. */
  function checarDestaquesOverflow() {
    const el = destaquesScrollRef.current;
    if (!el) return;
    setDestaquesTemMais(el.scrollWidth - el.clientWidth - el.scrollLeft > 8);
  }

  useEffect(() => {
    checarDestaquesOverflow();
    const el = destaquesScrollRef.current;
    if (!el) return;
    el.addEventListener("scroll", checarDestaquesOverflow, { passive: true });
    window.addEventListener("resize", checarDestaquesOverflow);
    return () => {
      el.removeEventListener("scroll", checarDestaquesOverflow);
      window.removeEventListener("resize", checarDestaquesOverflow);
    };
  }, [catalogo.destaques.length]);

  function rolarDestaques() {
    destaquesScrollRef.current?.scrollBy({ left: 400, behavior: "smooth" });
  }

  /* Estoque que o carrinho ja consome: produto ja no limite do estoque nao abre de novo (ficaria "comprar o que acabou"). */
  const consumoCarrinho = consumoDoCarrinho(cart.itens);
  /* "Receber pedidos" desligado: a loja vira vitrine (ve produto e valor, sem botao de adicionar). */
  const somenteVitrine = !perfil.receberPedidosAtivo;
  const restanteDoProduto = (p: StoreProduto) => p.estoque - (consumoCarrinho[p.id] ?? 0);

  function abrirItem(item: StoreProduto | StoreCombo) {
    trackStoreEvento(perfil.loja_id, "view_item");
    if (isCombo(item)) {
      setComboAberto(item);
      return;
    }
    if (!item.esgotado && restanteDoProduto(item) <= 0) {
      avisarEstoqueIndisponivel();
      return;
    }
    setProdutoAberto(item);
  }

  /* Produto esgotado nao aparece em Promocoes (icone da bottom-nav, modal e popup). */
  const promosDisponiveis = catalogo.produtosEmPromo.filter((p) => !p.esgotado);
  const promoAutoPopup = catalogo.promoAutoPopup && !catalogo.promoAutoPopup.esgotado ? catalogo.promoAutoPopup : null;

  function abrirPromoNav() {
    const itens = promosDisponiveis;
    if (itens.length === 1) abrirItem(itens[0]);
    else setPromoListaAberta(true);
  }

  /* Popup automatico de promocao ao entrar na loja, so na primeira vez nessa
     sessao do navegador — mesma regra do loja.js legado. 2+ produtos em
     promocao abre a lista (chave de sessao inclui os ids, entao reaparece se
     o conjunto mudar); com so 1 mas com foto/descricao de propaganda
     configurada (promoAutoPopup), abre direto o produto. */
  useEffect(() => {
    if (promosDisponiveis.length >= 2) {
      const idsOrdenados = promosDisponiveis
        .map((p) => p.id)
        .sort((a, b) => a - b)
        .join("-");
      const chave = `promo_lista_visto_${perfil.loja_id}_${idsOrdenados}`;
      if (!sessionStorage.getItem(chave)) {
        sessionStorage.setItem(chave, "1");
        const t = setTimeout(() => setPromoListaAberta(true), 600);
        return () => clearTimeout(t);
      }
    } else if (promoAutoPopup) {
      const chave = `promo_visto_${perfil.loja_id}_${promoAutoPopup.id}`;
      if (!sessionStorage.getItem(chave)) {
        sessionStorage.setItem(chave, "1");
        const produto = promoAutoPopup;
        const t = setTimeout(() => abrirItem(produto), 600);
        return () => clearTimeout(t);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function onSucessoPedido(codigo: number | string, snapshot: StorePedidoSnapshot) {
    cart.limpar();
    setCheckoutAberto(false);
    setPedidoConfirmado({ codigo, snapshot });
    /* O pedido que acabou de ser enviado muda o hash de reservas de estoque
       que compoe o catalogoVersao (ver montarPerfilLoja/loja-status) — sem
       re-sincronizar aqui, o proximo poll de verificarStatus detecta essa
       mudanca como se o cardapio tivesse sido atualizado de verdade e mostra
       o aviso "Cardapio atualizado" pro proprio cliente que acabou de pedir. */
    fetch(`/api/store/loja-status?loja_id=${perfil.loja_id}`)
      .then((r) => r.json())
      .then((d) => {
        if (d.ok && d.catalogoVersao) catalogoVersaoRef.current = d.catalogoVersao;
      })
      .catch(() => {});
  }

  /* Acesso via QR Code da mesa: pula a verificacao de telefone/OTP (perfil.mesaId ja veio
     validado do servidor em montarPerfilLoja) e abre direto o status compartilhado da mesa. */
  function abrirMeusPedidos(telefonePreenchido?: string) {
    if (perfil.mesaId !== null) {
      setPedidosSheetAberto(true);
      return;
    }
    if (telefonePreenchido) setAuthTelefoneInicial(telefonePreenchido);
    setAuthDestino("pedidos");
    setAuthModalAberto(true);
  }

  const categoriasFiltradas = catalogo.categorias.map((cat) => ({
    cat,
    produtos: catalogo.produtosPorCat[cat.id] ?? [],
    combos: catalogo.combosPorCat[cat.id] ?? [],
  }));

  const instagramHandle = perfil.lojaInstagram.replace(/^@/, "");

  /* Card compacto do mobile (imagem em cima, info embaixo) — usado pelos modos de exibicao
     "horizontal" (linha com scroll lateral) e "grid" (grade), definidos por categoria em
     cat.modo_exibicao. O modo "vertical" (padrao) continua usando o card antigo, maior. */
  function cardMobileCompacto(item: StoreProduto | StoreCombo, variante: "horizontal" | "grid") {
    const combo = isCombo(item);
    const esgotado = !combo && (item.esgotado || restanteDoProduto(item) <= 0);
    return (
      <button
        key={`${combo ? "combo" : "produto"}-${item.id}`}
        type="button"
        onClick={() => abrirItem(item)}
        className={`cursor-pointer text-left ${variante === "horizontal" ? "w-[140px] shrink-0" : "w-full"} ${esgotado ? "opacity-65" : ""}`}
      >
        <div className="relative mb-1.5 h-[110px] w-full overflow-hidden rounded-xl bg-neutral-100">
          {item.imagem || !combo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={item.imagem || PRODUTO_IMAGEM_PADRAO} alt="" className="size-full object-cover" />
          ) : (
            <div className="flex size-full items-center justify-center text-neutral-300">
              <Layers size={26} />
            </div>
          )}
          {esgotado && (
            <span className="absolute right-1.5 bottom-1.5 rounded-full bg-red-600 px-2 py-[3px] text-[.58rem] font-bold tracking-wide text-white uppercase">
              Esgotado
            </span>
          )}
        </div>
        {(combo || item.em_promo) && (
          <div className="mb-0.5 flex gap-1">
            {combo && (
              <span className="rounded bg-amber-500 px-1.5 py-px text-[.62rem] font-bold tracking-wide text-white uppercase">Combo</span>
            )}
            {item.em_promo && <span className="rounded bg-emerald-600 px-1.5 py-px text-[.62rem] font-bold text-white">Promo</span>}
          </div>
        )}
        <p className="truncate text-[.82rem] font-semibold text-neutral-900">{item.nome}</p>
        <div className="flex flex-wrap items-center gap-1.5">
          {item.em_promo && <span className="text-[.72rem] text-neutral-400 line-through">{formatarPreco(item.preco_base)}</span>}
          <span className="text-[.86rem] font-bold" style={{ color: brown }}>
            {!combo && ((item.tem_variacoes === 1 && !item.em_promo) || ("preco_a_partir" in item && item.preco_a_partir)) ? "a partir de " : ""}
            {formatarPreco(("preco_a_partir" in item && item.preco_a_partir) || item.preco_final)}
          </span>
        </div>
      </button>
    );
  }

  return (
    <div className={`min-h-screen bg-white ${cart.totalItens > 0 ? "pb-[calc(170px+env(safe-area-inset-bottom))] lg:pb-24" : "pb-[calc(96px+env(safe-area-inset-bottom))] lg:pb-10"}`} style={{ ["--store-pink" as string]: "#e63770" }}>
      {catalogoAtualizadoVisivel && (
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="fixed top-4 left-1/2 z-[9999] flex -translate-x-1/2 items-center gap-2 rounded-full px-5 py-2.5 text-[.82rem] font-semibold whitespace-nowrap text-white shadow-lg"
          style={{ background: brown }}
        >
          <RefreshCw size={15} />
          Cardapio atualizado! Toque para ver as novidades.
        </button>
      )}
      {/* Banner + header + meta — versao mobile (desktop usa o bloco "Desktop header" abaixo) */}
      <div className="lg:hidden">
        <div className="relative mx-auto max-w-[901px]">
          <div className="h-[210px] w-full bg-neutral-100">
            {perfil.capaLoja ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={perfil.capaLoja} alt="" className="size-full object-cover" />
            ) : (
              <div className="size-full" style={{ background: `linear-gradient(135deg, ${brown}, #a07050)` }} />
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              if (typeof navigator !== "undefined" && navigator.share) {
                navigator.share({ title: perfil.nomeLoja, url: window.location.href }).catch(() => {});
              } else if (typeof navigator !== "undefined") {
                navigator.clipboard?.writeText(window.location.href);
              }
            }}
            className="absolute top-3 right-3 flex size-[38px] items-center justify-center rounded-full bg-white/90 text-neutral-700 shadow-md"
          >
            <Share2 size={15} />
          </button>
        </div>

        {/* Header row */}
        <div className="relative mx-auto flex max-w-[901px] items-start justify-between px-4" style={{ marginTop: -34 }}>
          <div className="relative inline-flex shrink-0">
            <span
              className="absolute inset-0 animate-ping rounded-full opacity-30"
              style={{ background: brown, animationDuration: "2.4s" }}
            />
            <button
              type="button"
              onClick={() => setInfoAberto(true)}
              className="relative inline-flex shrink-0 items-center justify-center rounded-full p-[3px]"
              style={{ background: "conic-gradient(from -90deg, #e8c9a0, #d9a66c, #f0d9b8, #e8c9a0)" }}
            >
              <div className="size-[88px] overflow-hidden rounded-full border-[3px] border-white bg-white shadow-md">
                {perfil.perfilLoja ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={perfil.perfilLoja} alt={perfil.nomeLoja} className="size-full object-cover" />
                ) : (
                  <div
                    className="flex size-full items-center justify-center text-2xl font-extrabold text-white"
                    style={{ background: brown }}
                  >
                    {perfil.nomeLoja.charAt(0)}
                  </div>
                )}
              </div>
            </button>
          </div>
          <div className="flex flex-col items-end gap-1 pt-[52px]">
            {perfil.avaliacaoMedia > 0 && (
              <span className="flex items-center gap-1 text-[.82rem] font-bold text-neutral-900">
                <Star size={13} className="fill-amber-500 text-amber-500" />
                {perfil.avaliacaoMedia.toLocaleString("pt-BR")}
              </span>
            )}
            {instagramHandle && (
              <span className="flex items-center gap-1 text-[.78rem] text-neutral-600">
                <AtSign size={14} className="text-[#c13584]" />
                {instagramHandle}
              </span>
            )}
          </div>
        </div>

        {/* Meta */}
        <div className="mx-auto max-w-[901px] px-4 pt-2.5">
          <div className="mb-0.5 flex items-center gap-1.5 text-[1.15rem] font-extrabold text-neutral-900">
            {perfil.nomeLoja}
            {perfil.lojaVerificada && (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="#3b82f6" className="shrink-0">
                <path d="M12 2l2.4 1.6 2.8-.6 1.4 2.5 2.5 1.4-.6 2.8L22 12l-1.6 2.4.6 2.8-2.5 1.4-1.4 2.5-2.8-.6L12 22l-2.4-1.6-2.8.6-1.4-2.5-2.5-1.4.6-2.8L2 12l1.6-2.4-.6-2.8 2.5-1.4 1.4-2.5 2.8.6z" />
                <path d="M9 12l2 2 4-4" stroke="#fff" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            )}
          </div>
          {(perfil.lojaBairro || perfil.lojaCidade) && (
            <p className="mb-1 text-[.78rem] text-neutral-500">
              {[perfil.lojaCidade, perfil.lojaBairro].filter(Boolean).join(", ")}
            </p>
          )}
          <StatusLojaPill perfil={perfil} />
        </div>
      </div>

      {/* Desktop header: nav no topo, banner arredondado com fundo na cor do tema da loja,
          logo sobrepondo o banner ao lado das informacoes (nome/horario/endereco) */}
      <div className="hidden lg:block">
        <div style={{ background: brown }}>
          <div className="mx-auto flex max-w-[1400px] items-center justify-center gap-[135px] px-6 py-5">
            <button
              type="button"
              className="flex cursor-pointer items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-base font-bold"
              style={{ color: brown }}
            >
              <Home size={20} />
              Início
            </button>
            {perfil.clubePontosAtivo && (
              <button
                type="button"
                onClick={() => {
                  setAuthDestino("pontos");
                  setAuthModalAberto(true);
                }}
                className={`flex cursor-pointer items-center gap-2 px-1 text-base font-bold text-white/80 transition-colors hover:text-white ${
                  (authModalAberto && authDestino === "pontos") || pontosSheetAberto ? "text-white" : ""
                }`}
              >
                <Coins size={20} />
                Pontos
              </button>
            )}
            <button
              type="button"
              onClick={abrirPromoNav}
              className={`flex cursor-pointer items-center gap-2 px-1 text-base font-bold text-white/80 transition-colors hover:text-white ${
                promoListaAberta ? "text-white" : ""
              }`}
            >
              <Gift size={20} />
              Promoção
            </button>
            <button
              type="button"
              onClick={() => abrirMeusPedidos()}
              className={`flex cursor-pointer items-center gap-2 px-1 text-base font-bold text-white/80 transition-colors hover:text-white ${
                (authModalAberto && authDestino === "pedidos") || pedidosSheetAberto ? "text-white" : ""
              }`}
            >
              <ShoppingBag size={20} />
              Pedidos
            </button>
          </div>
        </div>

        {/* A faixa colorida cobre so uma fatia menor da altura do banner (padding simetrico
            em cima/embaixo faz o degrade bater sempre no mesmo ponto do banner). */}
        <div style={{ background: `linear-gradient(to bottom, ${brown} 0%, ${brown} 35%, #fff 35%, #fff 100%)` }}>
          <div className="mx-auto max-w-[1400px] px-6 pt-0 pb-8">
            <div className="relative h-[333px] w-full overflow-hidden rounded-2xl border-[5px] border-white bg-neutral-100 shadow-sm">
              {perfil.capaLoja ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={perfil.capaLoja} alt="" className="size-full object-cover" />
              ) : (
                <div className="size-full" style={{ background: `linear-gradient(135deg, ${brown}, #a07050)` }} />
              )}
              <button
                type="button"
                onClick={() => {
                  if (typeof navigator !== "undefined" && navigator.share) {
                    navigator.share({ title: perfil.nomeLoja, url: window.location.href }).catch(() => {});
                  } else if (typeof navigator !== "undefined") {
                    navigator.clipboard?.writeText(window.location.href);
                  }
                }}
                className="absolute top-4 right-4 flex size-10 cursor-pointer items-center justify-center rounded-full bg-white/90 text-neutral-700 shadow-md"
              >
                <Share2 size={16} />
              </button>
            </div>
          </div>
        </div>

        <div className="mx-auto flex max-w-[1400px] items-center gap-5 pr-6 pl-20" style={{ marginTop: -70 }}>
          <div className="relative inline-flex shrink-0">
            <span
              className="absolute inset-0 animate-ping rounded-full opacity-30"
              style={{ background: brown, animationDuration: "2.4s" }}
            />
            <button
              type="button"
              onClick={() => setInfoAberto(true)}
              className="relative inline-flex shrink-0 cursor-pointer items-center justify-center rounded-full p-[3px]"
              style={{ background: "conic-gradient(from -90deg, #e8c9a0, #d9a66c, #f0d9b8, #e8c9a0)" }}
            >
              <div className="size-[136px] overflow-hidden rounded-full border-[3px] border-white bg-white shadow-md">
                {perfil.perfilLoja ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={perfil.perfilLoja} alt={perfil.nomeLoja} className="size-full object-cover" />
                ) : (
                  <div
                    className="flex size-full items-center justify-center text-3xl font-extrabold text-white"
                    style={{ background: brown }}
                  >
                    {perfil.nomeLoja.charAt(0)}
                  </div>
                )}
              </div>
            </button>
          </div>

          <div className="flex min-w-0 flex-col gap-1 pt-5 pb-2">
            <div className="flex items-center gap-1.5 text-2xl font-extrabold text-neutral-900">
              {perfil.nomeLoja}
              {perfil.lojaVerificada && (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="#3b82f6" className="shrink-0">
                  <path d="M12 2l2.4 1.6 2.8-.6 1.4 2.5 2.5 1.4-.6 2.8L22 12l-1.6 2.4.6 2.8-2.5 1.4-1.4 2.5-2.8-.6L12 22l-2.4-1.6-2.8.6-1.4-2.5-2.5-1.4.6-2.8L2 12l1.6-2.4-.6-2.8 2.5-1.4 1.4-2.5 2.8.6z" />
                  <path d="M9 12l2 2 4-4" stroke="#fff" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[.9rem]">
              <StatusLojaPill perfil={perfil} />
              {(perfil.lojaBairro || perfil.lojaCidade) && (
                <>
                  <span className="text-neutral-300">•</span>
                  <span className="text-neutral-500">{[perfil.lojaCidade, perfil.lojaBairro].filter(Boolean).join(", ")}</span>
                </>
              )}
              <span className="text-neutral-300">•</span>
              <button
                type="button"
                onClick={() => setInfoAberto(true)}
                className="cursor-pointer font-semibold underline-offset-2 hover:underline"
                style={{ color: brown }}
              >
                Mais informações
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Nav fixa no topo ao rolar a pagina (desktop): logo, categoria atual, busca e atalhos,
          com efeito de vidro (fundo translucido + blur). So aparece depois que a pagina rola
          alem do cabecalho (banner+logo). */}
      <div
        ref={navFixoRef}
        className={`fixed inset-x-0 top-0 z-40 hidden border-b border-white/40 bg-white/75 shadow-sm backdrop-blur-md transition-all duration-200 lg:flex ${
          navFixoVisivel ? "translate-y-0 opacity-100" : "pointer-events-none -translate-y-full opacity-0"
        }`}
      >
        <div className="mx-auto flex w-full max-w-[1400px] items-center gap-4 px-6 py-2.5">
          <button
            type="button"
            onClick={() => setInfoAberto(true)}
            className="flex size-10 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-full border border-neutral-200 bg-white"
          >
            {perfil.perfilLoja ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={perfil.perfilLoja} alt={perfil.nomeLoja} className="size-full object-cover" />
            ) : (
              <div className="flex size-full items-center justify-center text-sm font-extrabold text-white" style={{ background: brown }}>
                {perfil.nomeLoja.charAt(0)}
              </div>
            )}
          </button>

          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setCategoriaMenuAberto((v) => !v)}
              className="flex cursor-pointer items-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-3.5 py-2 text-sm font-semibold text-neutral-800"
            >
              {catalogo.categorias.find((c) => c.id === categoriaAtiva)?.nome ?? "Categorias"}
              <ChevronDown size={15} className={`text-neutral-400 transition-transform ${categoriaMenuAberto ? "rotate-180" : ""}`} />
            </button>
            {categoriaMenuAberto && (
              <div className="absolute top-full left-0 z-10 mt-1.5 max-h-72 w-56 overflow-y-auto rounded-xl border border-neutral-200 bg-white py-1.5 shadow-lg">
                {catalogo.categorias.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      irParaCategoria(cat.id);
                      setCategoriaMenuAberto(false);
                    }}
                    className={`flex w-full cursor-pointer items-center px-3.5 py-2 text-left text-sm font-medium ${
                      categoriaAtiva === cat.id ? "text-white" : "text-neutral-700 hover:bg-neutral-50"
                    }`}
                    style={categoriaAtiva === cat.id ? { background: brown } : undefined}
                  >
                    {cat.nome}
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setBuscaAberta(true)}
            className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-2 text-left text-sm text-neutral-400"
          >
            <Search size={16} className="shrink-0" />
            Busque por um produto
          </button>

          <div className="flex shrink-0 items-center gap-6">
            <button
              type="button"
              onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
              className="flex cursor-pointer flex-col items-center gap-0.5 text-[.68rem] font-bold"
              style={{ color: brown }}
            >
              <Home size={18} />
              Início
            </button>
            {perfil.clubePontosAtivo && (
              <button
                type="button"
                onClick={() => {
                  setAuthDestino("pontos");
                  setAuthModalAberto(true);
                }}
                className={`flex cursor-pointer flex-col items-center gap-0.5 text-[.68rem] font-bold ${
                  (authModalAberto && authDestino === "pontos") || pontosSheetAberto ? "" : "text-neutral-400"
                }`}
                style={(authModalAberto && authDestino === "pontos") || pontosSheetAberto ? { color: brown } : undefined}
              >
                <Coins size={18} />
                Pontos
              </button>
            )}
            <button
              type="button"
              onClick={abrirPromoNav}
              className={`flex cursor-pointer flex-col items-center gap-0.5 text-[.68rem] font-bold ${promoListaAberta ? "" : "text-neutral-400"}`}
              style={promoListaAberta ? { color: brown } : undefined}
            >
              <Gift size={18} />
              Promoções
            </button>
            <button
              type="button"
              onClick={() => abrirMeusPedidos()}
              className={`flex cursor-pointer flex-col items-center gap-0.5 text-[.68rem] font-bold ${
                (authModalAberto && authDestino === "pedidos") || pedidosSheetAberto ? "" : "text-neutral-400"
              }`}
              style={(authModalAberto && authDestino === "pedidos") || pedidosSheetAberto ? { color: brown } : undefined}
            >
              <ShoppingBag size={18} />
              Pedidos
            </button>
          </div>
        </div>
      </div>

      {/* Chips */}
      {(perfil.entAtiva || (perfil.cashbackAtivo && perfil.cashbackPct > 0) || perfil.pedidoMinExibir > 0) && (
        <div className="mx-auto mt-3.5 flex max-w-[901px] gap-2 px-4">
          {perfil.entAtiva && (
            <div className="flex flex-1 items-center justify-center gap-1.5 rounded-xl px-2 py-2.5">
              <Clock3 size={16} style={{ color: brown }} className="shrink-0" />
              <div className="flex min-w-0 flex-col">
                <span className="truncate text-[.73rem] font-bold text-neutral-900">
                  {perfil.tEntMin}-{perfil.tEntMax} min
                </span>
                <span className="text-[.62rem] text-neutral-500">Entrega</span>
              </div>
            </div>
          )}
          {perfil.cashbackAtivo && perfil.cashbackPct > 0 && (
            <div className="flex flex-1 items-center justify-center gap-1.5 rounded-xl px-2 py-2.5">
              <Percent size={16} style={{ color: brown }} className="shrink-0" />
              <div className="flex min-w-0 flex-col">
                <span className="truncate text-[.73rem] font-bold text-neutral-900">{perfil.cashbackPct}%</span>
                <span className="text-[.62rem] text-neutral-500">Cashback</span>
              </div>
            </div>
          )}
          {perfil.pedidoMinExibir > 0 && (
            <div className="flex flex-1 items-center justify-center gap-1.5 rounded-xl px-2 py-2.5">
              <ShoppingBag size={16} style={{ color: brown }} className="shrink-0" />
              <div className="flex min-w-0 flex-col">
                <span className="truncate text-[.73rem] font-bold text-neutral-900">
                  {formatarPreco(perfil.pedidoMinExibir)}
                </span>
                <span className="text-[.62rem] text-neutral-500">Pedido min.</span>
              </div>
            </div>
          )}
        </div>
      )}

      {perfil.flyersAtivo && perfil.lojaFlyers?.length > 0 && <StoreFlyerSlider flyers={perfil.lojaFlyers} links={perfil.lojaFlyerLinks} />}

      {/* Category nav */}
      <div ref={catNavRef} className="sticky top-0 z-30 mt-4 border-b border-neutral-100 bg-white lg:border-b-0">
        <div className="mx-auto flex max-w-[901px] items-center px-2 lg:max-w-[1400px] lg:px-6">
          <div className="flex flex-1 gap-2 overflow-x-auto px-1 py-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {catalogo.categorias.map((cat) => {
              const ativa = categoriaAtiva === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => irParaCategoria(cat.id)}
                  className="shrink-0 rounded-xl px-4 py-2 text-[.82rem] font-medium whitespace-nowrap transition-colors"
                  style={ativa ? { color: "#fff", background: brown } : { color: "#333", background: "#f5f5f5" }}
                >
                  {cat.nome}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => setBuscaAberta(true)}
            aria-label="Buscar no cardápio"
            className="ml-1 flex size-10 shrink-0 items-center justify-center rounded-xl bg-neutral-200 text-neutral-900 transition-colors hover:bg-neutral-300"
          >
            <Search size={15} />
          </button>
        </div>
      </div>

      {/* Destaques */}
      {catalogo.destaques.length > 0 && (
        <div className="relative mx-auto max-w-[901px] lg:max-w-[1400px]">
          <h2 className="px-4 pt-4 pb-2 text-[.95rem] font-bold text-neutral-900 lg:px-6">Destaques</h2>
          <div
            ref={destaquesScrollRef}
            className="flex gap-3 overflow-x-auto px-4 pb-3 [scrollbar-width:none] lg:gap-4 lg:px-6 [&::-webkit-scrollbar]:hidden"
          >
            {catalogo.destaques.map((item) => (
              <button
                key={`${isCombo(item) ? "combo" : "produto"}-${item.id}`}
                type="button"
                onClick={() => abrirItem(item)}
                className="w-[140px] shrink-0 cursor-pointer text-left lg:w-[190px]"
              >
                <div className="mb-1.5 h-[110px] w-[140px] overflow-hidden rounded-xl bg-neutral-100 lg:h-[160px] lg:w-[190px]">
                  {item.imagem || !isCombo(item) ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={item.imagem || PRODUTO_IMAGEM_PADRAO} alt="" className="size-full object-cover" />
                  ) : (
                    <div className="flex size-full items-center justify-center text-neutral-300">
                      <Layers size={26} />
                    </div>
                  )}
                </div>
                {(item.em_promo || isCombo(item)) && (
                  <div className="mb-0.5 flex gap-1">
                    {isCombo(item) && (
                      <span className="rounded bg-amber-500 px-1.5 py-px text-[.62rem] font-bold tracking-wide text-white uppercase">
                        Combo
                      </span>
                    )}
                    {item.em_promo && (
                      <span className="rounded bg-emerald-600 px-1.5 py-px text-[.62rem] font-bold text-white">Promo</span>
                    )}
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className={`text-[.9rem] font-bold ${item.em_promo ? "text-emerald-600" : "text-neutral-900"}`}>
                    {formatarPreco(item.preco_final)}
                  </span>
                  {item.em_promo && (
                    <>
                      <span className="text-[.72rem] text-neutral-400 line-through">{formatarPreco(item.preco_base)}</span>
                      <span className="rounded bg-emerald-600 px-1.5 py-px text-[.62rem] font-bold text-white">-{item.desc_pct}%</span>
                    </>
                  )}
                </div>
                <p className="mt-0.5 truncate text-[.78rem] text-neutral-600">{item.nome}</p>
              </button>
            ))}
          </div>

          {destaquesTemMais && (
            <button
              type="button"
              onClick={rolarDestaques}
              aria-label="Ver mais destaques"
              className="absolute top-1/2 right-2 hidden size-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-white text-neutral-700 shadow-md ring-1 ring-neutral-200 transition-colors hover:bg-neutral-50 lg:flex"
            >
              <ChevronRight size={18} />
            </button>
          )}
        </div>
      )}

      {/* Categorias / produtos */}
      <div className="mx-auto max-w-[901px] lg:max-w-[1300px]">
        {categoriasFiltradas.map(({ cat, produtos, combos }) => {
          if (produtos.length === 0 && combos.length === 0) return null;
          return (
            <div
              key={cat.id}
              ref={(el) => {
                sectionRefs.current[cat.id] = el;
              }}
            >
              <h2 className="px-4 pt-3.5 pb-1 text-[.95rem] font-bold text-neutral-900 lg:px-6 lg:pt-7 lg:pb-3 lg:text-xl">{cat.nome}</h2>
              {/* Mobile — layout por categoria, conforme cat.modo_exibicao (desktop sempre usa a grade abaixo) */}
              <div className="lg:hidden">
                {cat.modo_exibicao === "horizontal" ? (
                  <div className="flex gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                    {combos.map((combo) => cardMobileCompacto(combo, "horizontal"))}
                    {produtos.map((produto) => cardMobileCompacto(produto, "horizontal"))}
                  </div>
                ) : cat.modo_exibicao === "grid" ? (
                  <div className="grid grid-cols-2 gap-x-3 gap-y-4 px-4 pb-1">
                    {combos.map((combo) => cardMobileCompacto(combo, "grid"))}
                    {produtos.map((produto) => cardMobileCompacto(produto, "grid"))}
                  </div>
                ) : (
                  <>
                    {combos.map((combo) => (
                      <button
                        key={`combo-${combo.id}`}
                        type="button"
                        onClick={() => abrirItem(combo)}
                        className="mx-3 mb-2 flex w-[calc(100%-24px)] items-center gap-3 rounded-xl border border-neutral-100 p-3.5 text-left transition-shadow hover:border-neutral-200 hover:shadow-sm"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="mb-0.5 flex items-center gap-1.5">
                            <span className="text-[.88rem] font-semibold text-neutral-900">{combo.nome}</span>
                            <span className="rounded bg-amber-500 px-1.5 py-px text-[.6rem] font-bold tracking-wide text-white uppercase">
                              Combo
                            </span>
                          </div>
                          {combo.descricao && (
                            <p className="mb-1.5 line-clamp-2 text-[.76rem] leading-snug text-neutral-500">{combo.descricao}</p>
                          )}
                          <div className="flex items-center gap-1.5">
                            {combo.em_promo && (
                              <span className="text-[.72rem] text-neutral-400 line-through">{formatarPreco(combo.preco_base)}</span>
                            )}
                            <span className="text-[.88rem] font-bold" style={{ color: brown }}>
                              {combo.por_opcao ? "a partir de " : ""}
{formatarPreco(combo.preco_final)}
                            </span>
                          </div>
                        </div>
                        <div className="relative shrink-0">
                          <div className="size-[88px] overflow-hidden rounded-[10px] bg-neutral-100">
                            {combo.imagem ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={combo.imagem} alt="" className="size-full object-cover" />
                            ) : (
                              <div className="flex size-full items-center justify-center text-neutral-300">
                                <Layers size={26} />
                              </div>
                            )}
                          </div>
                          <span
                            className={`absolute -right-1.5 -bottom-1.5 ${somenteVitrine ? "hidden" : "flex"} size-7 items-center justify-center rounded-full border-2 border-white text-white shadow-md`}
                            style={{ background: brown }}
                          >
                            +
                          </span>
                        </div>
                      </button>
                    ))}
                    {produtos.map((produto) => (
                      <button
                        key={`produto-${produto.id}`}
                        type="button"
                        onClick={() => abrirItem(produto)}
                        className={`mx-3 mb-2 flex w-[calc(100%-24px)] items-center gap-3 rounded-xl border border-neutral-100 p-3.5 text-left transition-shadow hover:border-neutral-200 hover:shadow-sm ${produto.esgotado || restanteDoProduto(produto) <= 0 ? "opacity-65" : ""}`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="mb-0.5 text-[.88rem] font-semibold text-neutral-900">{produto.nome}</div>
                          {produto.descricao && (
                            <p className="mb-1.5 line-clamp-2 text-[.76rem] leading-snug text-neutral-500">{produto.descricao}</p>
                          )}
                          <div className="flex items-center gap-1.5">
                            {produto.em_promo && (
                              <span className="text-[.72rem] text-neutral-400 line-through">
                                {formatarPreco(produto.preco_base)}
                              </span>
                            )}
                            <span className="text-[.88rem] font-bold" style={{ color: brown }}>
                              {(produto.tem_variacoes === 1 && !produto.em_promo) || produto.preco_a_partir ? "a partir de " : ""}
                              {formatarPreco(produto.preco_a_partir || produto.preco_final)}
                            </span>
                            {perfil.clubePontosAtivo && (produto.pontos_ganho ?? 0) > 0 && (
                              <span className="rounded-full bg-purple-700 px-1.5 py-px text-[.66rem] font-bold text-white">
                                +{produto.pontos_ganho} pts
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="relative shrink-0">
                          <div className="size-[88px] overflow-hidden rounded-[10px] bg-neutral-100">
                            {
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={produto.imagem || PRODUTO_IMAGEM_PADRAO} alt="" className="size-full object-cover" />
                            }
                          </div>
                          {produto.esgotado || restanteDoProduto(produto) <= 0 ? (
                            <span className="absolute -right-1.5 -bottom-1.5 rounded-full border-2 border-white bg-red-600 px-2.5 py-[5px] text-[.6rem] font-bold tracking-wide text-white uppercase whitespace-nowrap">
                              Esgotado
                            </span>
                          ) : (
                            <span
                              className={`absolute -right-1.5 -bottom-1.5 ${somenteVitrine ? "hidden" : "flex"} size-7 items-center justify-center rounded-full border-2 border-white text-white shadow-md`}
                              style={{ background: brown }}
                            >
                              +
                            </span>
                          )}
                        </div>
                      </button>
                    ))}
                  </>
                )}
              </div>

              {/* Grade de cards — versao desktop */}
              <div className="hidden grid-cols-3 gap-4 px-6 pb-4 lg:grid">
                {combos.map((combo) => (
                  <button
                    key={`combo-${combo.id}`}
                    type="button"
                    onClick={() => abrirItem(combo)}
                    className="flex cursor-pointer flex-col rounded-2xl border border-neutral-200 p-4 text-left transition-shadow hover:shadow-sm"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="mb-1 flex items-center gap-1.5">
                          <span className="text-[.95rem] font-bold text-neutral-900">{combo.nome}</span>
                          <span className="rounded bg-amber-500 px-1.5 py-px text-[.6rem] font-bold tracking-wide text-white uppercase">
                            Combo
                          </span>
                        </div>
                        {combo.descricao && (
                          <p className="line-clamp-3 text-[.8rem] leading-snug text-neutral-500">{combo.descricao}</p>
                        )}
                      </div>
                      <div className="relative shrink-0">
                        <div className="size-[110px] overflow-hidden rounded-xl bg-neutral-100">
                          {combo.imagem ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={combo.imagem} alt="" className="size-full object-cover" />
                          ) : (
                            <div className="flex size-full items-center justify-center text-neutral-300">
                              <Layers size={26} />
                            </div>
                          )}
                        </div>
                        <span
                          className={`absolute -right-1.5 -bottom-1.5 ${somenteVitrine ? "hidden" : "flex"} size-7 items-center justify-center rounded-full border-2 border-white text-white shadow-md`}
                          style={{ background: brown }}
                        >
                          +
                        </span>
                      </div>
                    </div>
                    <div className="mt-auto flex items-center gap-1.5 pt-3">
                      {combo.em_promo && (
                        <span className="text-[.74rem] text-neutral-400 line-through">{formatarPreco(combo.preco_base)}</span>
                      )}
                      <span className="text-[.9rem] font-bold" style={{ color: brown }}>
                        {combo.por_opcao ? "a partir de " : ""}
{formatarPreco(combo.preco_final)}
                      </span>
                    </div>
                  </button>
                ))}
                {produtos.map((produto) => (
                  <button
                    key={`produto-${produto.id}`}
                    type="button"
                    onClick={() => abrirItem(produto)}
                    className={`flex cursor-pointer flex-col rounded-2xl border border-neutral-200 p-4 text-left transition-shadow hover:shadow-sm ${produto.esgotado || restanteDoProduto(produto) <= 0 ? "opacity-65" : ""}`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="mb-1 text-[.95rem] font-bold text-neutral-900">{produto.nome}</div>
                        {produto.descricao && (
                          <p className="line-clamp-3 text-[.8rem] leading-snug text-neutral-500">{produto.descricao}</p>
                        )}
                      </div>
                      <div className="relative shrink-0">
                        <div className="size-[110px] overflow-hidden rounded-xl bg-neutral-100">
                          {
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={produto.imagem || PRODUTO_IMAGEM_PADRAO} alt="" className="size-full object-cover" />
                          }
                        </div>
                        {produto.esgotado || restanteDoProduto(produto) <= 0 ? (
                          <span className="absolute -right-1.5 -bottom-1.5 rounded-full border-2 border-white bg-red-600 px-2.5 py-[5px] text-[.6rem] font-bold tracking-wide text-white uppercase whitespace-nowrap">
                            Esgotado
                          </span>
                        ) : (
                          <span
                            className={`absolute -right-1.5 -bottom-1.5 ${somenteVitrine ? "hidden" : "flex"} size-7 items-center justify-center rounded-full border-2 border-white text-white shadow-md`}
                            style={{ background: brown }}
                          >
                            +
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-3">
                      {produto.em_promo && (
                        <span className="text-[.74rem] text-neutral-400 line-through">{formatarPreco(produto.preco_base)}</span>
                      )}
                      <span className="text-[.9rem] font-bold" style={{ color: brown }}>
                        {(produto.tem_variacoes === 1 && !produto.em_promo) || produto.preco_a_partir ? "A partir de " : ""}
                        {formatarPreco(produto.preco_a_partir || produto.preco_final)}
                      </span>
                      {perfil.clubePontosAtivo && (produto.pontos_ganho ?? 0) > 0 && (
                        <span className="rounded-full bg-purple-700 px-1.5 py-px text-[.66rem] font-bold text-white">
                          +{produto.pontos_ganho} pts
                        </span>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {/* Rodape */}
      <div className="mx-auto max-w-[901px] border-t border-neutral-100 px-5 py-6 text-center">
        <p className="mb-3 text-[.8rem] leading-relaxed text-neutral-500">
          Tem um negócio e precisa de um cardápio digital simples e fácil? O <strong className="font-semibold text-neutral-700">Lilly</strong> é a solução.
        </p>
        <a
          href="https://lillymenu.com/"
          target="_blank"
          rel="noreferrer"
          className="inline-block rounded-full border border-neutral-200 px-5 py-1.5 text-[.8rem] font-semibold text-primary transition-colors hover:border-neutral-300 hover:bg-neutral-50"
        >
          Saiba mais
        </a>
      </div>

      {/* Barra do carrinho + menu de baixo. No celular os dois flutuam como cartoes de vidro
          (estilo Instagram), com margem das bordas e respeitando a area segura do iPhone; no desktop
          so o carrinho aparece, como barra branca de ponta a ponta. */}
      <div
        className={`pointer-events-none fixed inset-x-0 bottom-0 z-40 flex flex-col items-center gap-2 px-3 pb-[max(env(safe-area-inset-bottom),12px)] lg:gap-0 lg:px-0 lg:pb-0 ${
          cart.totalItens > 0 ? "" : "lg:hidden"
        }`}
      >
        {cart.totalItens > 0 && (
          <div className="pointer-events-auto flex w-full max-w-[520px] justify-center rounded-2xl border border-white/70 bg-white/65 px-4 py-2.5 shadow-[0_8px_30px_rgba(0,0,0,.12)] ring-1 ring-black/5 backdrop-blur-xl backdrop-saturate-150 lg:max-w-none lg:rounded-none lg:border-x-0 lg:border-b-0 lg:border-neutral-100 lg:bg-white lg:shadow-[0_-6px_20px_rgba(0,0,0,.07)] lg:ring-0 lg:backdrop-blur-none">
            <div className="flex w-full max-w-[901px] items-center justify-between gap-3">
              <div>
                <p className="text-[.72rem] text-neutral-500">Subtotal</p>
                <p className="flex items-baseline gap-1 text-[.9rem] font-bold text-neutral-900">
                  {formatarPreco(cart.subtotal)}
                  <span className="text-[.72rem] font-normal text-neutral-500">{cart.totalItens} itens</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCartAberto(true)}
                className="shrink-0 rounded-full px-5 py-2.5 text-[.86rem] font-bold text-white"
                style={{ background: brown }}
              >
                Ver carrinho
              </button>
            </div>
          </div>
        )}

        {/* Bottom nav flutuante — so mobile, no desktop esses itens ja estao no topo. Fica escondido
            no topo da pagina e aparece (deslizando de baixo) quando o cliente comeca a rolar; a linha
            do grid encolhe junto, entao o carrinho desce para o lugar dele. */}
        <div
          className={`grid w-full max-w-[520px] transition-[grid-template-rows,opacity,margin,translate] duration-300 ease-out lg:hidden ${
            navVisivel ? "grid-rows-[1fr] translate-y-0 opacity-100" : "-mt-2 grid-rows-[0fr] translate-y-6 opacity-0"
          }`}
          aria-hidden={!navVisivel}
          inert={!navVisivel}
        >
        <nav
          aria-label="Menu da loja"
          className={`flex min-h-0 w-full gap-1 rounded-full border border-white/70 bg-white/60 p-1.5 shadow-[0_8px_30px_rgba(0,0,0,.12)] ring-1 ring-black/5 backdrop-blur-xl backdrop-saturate-150 ${
            navVisivel ? "pointer-events-auto" : "pointer-events-none"
          }`}
        >
          {(() => {
            const pontosAtivo = (authModalAberto && authDestino === "pontos") || pontosSheetAberto;
            const pedidosAtivo = (authModalAberto && authDestino === "pedidos") || pedidosSheetAberto;
            const menuAtivo = !pontosAtivo && !pedidosAtivo && !promoListaAberta;
            const item = (ativo: boolean) => ({
              className: `flex flex-1 cursor-pointer flex-col items-center gap-0.5 rounded-full py-1.5 text-[.62rem] font-bold tracking-wide transition-colors duration-200 ${
                ativo ? "" : "text-neutral-500 active:bg-black/5"
              }`,
              style: ativo ? { color: brown, background: `color-mix(in srgb, ${brown} 13%, transparent)` } : undefined,
              "aria-current": ativo ? ("page" as const) : undefined,
            });
            return (
              <>
                <button type="button" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })} {...item(menuAtivo)}>
                  <List size={19} />
                  Menu
                </button>
                {perfil.clubePontosAtivo && (
                  <button
                    type="button"
                    onClick={() => {
                      setAuthDestino("pontos");
                      setAuthModalAberto(true);
                    }}
                    {...item(pontosAtivo)}
                  >
                    <Coins size={19} />
                    Pontos
                  </button>
                )}
                <button type="button" onClick={abrirPromoNav} {...item(promoListaAberta)}>
                  <Gift size={19} />
                  Promoção
                </button>
                <button type="button" onClick={() => abrirMeusPedidos()} {...item(pedidosAtivo)}>
                  <ShoppingBag size={19} />
                  Pedidos
                </button>
              </>
            );
          })()}
        </nav>
        </div>
      </div>

      <StoreProdutoDialog
        produto={produtoAberto}
        lojaId={perfil.loja_id}
        mostrarPontos={perfil.clubePontosAtivo}
        jaNoCarrinho={produtoAberto ? (consumoCarrinho[produtoAberto.id] ?? 0) : 0}
        consumoVariacoes={produtoAberto ? consumoVariacoesDoProduto(cart.itens, produtoAberto.id) : undefined}
        open={produtoAberto !== null}
        onOpenChange={(v) => !v && setProdutoAberto(null)}
        onAdicionar={cart.adicionar}
        somenteVisualizar={somenteVitrine}
      />

      <StoreComboDialog
        combo={comboAberto}
        lojaId={perfil.loja_id}
        consumoCarrinho={consumoCarrinho}
        open={comboAberto !== null}
        onOpenChange={(v) => !v && setComboAberto(null)}
        onAdicionar={cart.adicionar}
        somenteVisualizar={somenteVitrine}
      />

      <StoreCartSheet
        open={cartAberto}
        onOpenChange={setCartAberto}
        perfil={perfil}
        nomeLoja={perfil.nomeLoja}
        logoLoja={perfil.perfilLoja}
        itens={cart.itens}
        subtotal={cart.subtotal}
        onAtualizarQtd={cart.atualizarQtd}
        onRemover={cart.remover}
        onAdicionar={cart.adicionar}
        cupomAplicado={cupomAplicado}
        onCupomAplicadoChange={setCupomAplicado}
        onFinalizar={() => {
          setCartAberto(false);
          setCheckoutAberto(true);
        }}
      />

      <StoreCheckoutDialog
        open={checkoutAberto}
        onOpenChange={setCheckoutAberto}
        perfil={perfil}
        itens={cart.itens}
        subtotal={cart.subtotal}
        cupomAplicado={cupomAplicado}
        onCupomAplicadoChange={setCupomAplicado}
        onSucesso={onSucessoPedido}
        onVoltarCarrinho={() => {
          setCheckoutAberto(false);
          setCartAberto(true);
        }}
      />

      <StoreSuccessDialog
        open={pedidoConfirmado !== null}
        onOpenChange={(v) => !v && setPedidoConfirmado(null)}
        codigo={pedidoConfirmado?.codigo ?? ""}
        perfil={perfil}
        snapshot={pedidoConfirmado?.snapshot ?? null}
        onAcompanhar={() => {
          const telefone = pedidoConfirmado?.snapshot.telefone ?? "";
          setPedidoConfirmado(null);
          abrirMeusPedidos(telefone);
        }}
      />

      <StoreInfoDialog open={infoAberto} onOpenChange={setInfoAberto} perfil={perfil} />

      <StoreAuthModal
        open={authModalAberto}
        onOpenChange={setAuthModalAberto}
        lojaId={perfil.loja_id}
        destino={authDestino}
        telefoneInicial={authTelefoneInicial}
        onAutenticado={(dados) => {
          setPedidosCliente(dados.cliente ?? null);
          setPedidosResumo(
            (dados.pedidos ?? []).slice(0, 5).map((p) => ({
              id: p.id,
              tipo: p.tipo,
              forma_pagamento: p.forma_pagamento,
              total: Number(p.total),
              criado_em: p.criado_em,
              token: p.token,
            }))
          );
          setAuthModalAberto(false);
          if (authDestino === "pontos") setPontosSheetAberto(true);
          else setPedidosSheetAberto(true);
        }}
      />

      <StorePedidosSheet
        open={pedidosSheetAberto}
        onOpenChange={setPedidosSheetAberto}
        perfil={perfil}
        cliente={pedidosCliente}
        pedidosResumo={pedidosResumo}
      />

      <StorePontosSheet
        open={pontosSheetAberto}
        onOpenChange={setPontosSheetAberto}
        lojaId={perfil.loja_id}
        clienteId={pedidosCliente?.id ?? null}
        clienteToken={pedidosCliente?.token ?? ""}
        clienteNome={pedidosCliente?.nome ?? ""}
        saldoInicial={pedidosCliente?.saldo ?? 0}
        itensCarrinho={cart.itens}
        onVerHistorico={() => {
          setPontosSheetAberto(false);
          setPedidosSheetAberto(true);
        }}
        onResgatar={cart.adicionar}
      />

      <StoreBuscaModal
        open={buscaAberta}
        onOpenChange={setBuscaAberta}
        nomeLoja={perfil.nomeLoja}
        categorias={categoriasFiltradas}
        mostrarPontos={perfil.clubePontosAtivo}
        onSelecionar={(item) => {
          setBuscaAberta(false);
          abrirItem(item);
        }}
      />

      <StorePromoListaModal
        open={promoListaAberta}
        onOpenChange={setPromoListaAberta}
        produtos={promosDisponiveis}
        onSelecionar={(produto) => {
          setPromoListaAberta(false);
          abrirItem(produto);
        }}
      />
    </div>
  );
}
