import type { ComplementoEscolhido, ComplementoGrupoVenda } from "@/lib/complementos";

export type StorePerfil = {
  loja_id: number;
  nomeLoja: string;
  lojaVerificada: boolean;
  lojaAtiva: boolean;
  slug: string;
  lojaCanonicalUrl: string;
  descLoja: string;
  capaLoja: string;
  perfilLoja: string;
  lojaFlyers: string[];
  lojaFlyerLinks: string[];
  flyersAtivo: boolean;
  taxaEntrega: number;
  pedidoMin: number;
  pedidoMinEntregaAtivo: boolean;
  pedidoMinEntrega: number;
  pedidoMinRetiradaAtivo: boolean;
  pedidoMinRetirada: number;
  pedidoMinExibir: number;
  tEntMin: number;
  tEntMax: number;
  tRetMin: number;
  tRetMax: number;
  pixAtivo: boolean;
  pixChave: string;
  pixNome: string;
  dinAtivo: boolean;
  credAtivo: boolean;
  debAtivo: boolean;
  bandeirasCredito: string[];
  bandeirasDebito: string[];
  credTaxaPercent: number;
  debTaxaPercent: number;
  entAtiva: boolean;
  retAtiva: boolean;
  taxasBairro: Record<string, number>;
  taxaEntregaTipo: "sem" | "fixa" | "bairro" | "dinamica" | "area";
  taxaEntregaGratis: boolean;
  clubePontosAtivo: boolean;
  temaCorMenu: string;
  cashbackPct: number;
  cashbackAtivo: boolean;
  cuponsAtivo: boolean;
  /** Cupons publicos (ativos e nao esgotados), listados no carrinho. */
  cuponsPublicos: { codigo: string; tipo: "percent" | "valor" | "frete"; desconto: number; minimo: number; primeiraCompra: boolean }[];
  avaliacaoMedia: number;
  avaliacaoTotal: number;
  lojaAberta: boolean;
  receberPedidosAtivo: boolean;
  notificarPedidoWhatsappAtivo: boolean;
  pausaAtivaTitulo: string;
  pausaAtivaFim: string;
  proximoHorario: string;
  fechaAs: string;
  lojaContato: string;
  lojaWhatsappPedidos: string;
  lojaInstagram: string;
  lojaTiktok: string;
  lojaRua: string;
  lojaNumero: string;
  lojaBairro: string;
  lojaCidade: string;
  lojaEstado: string;
  lojaCep: string;
  enderecoLoja: string;
  catalogoVersao: string;
  mesaId: number | null;
  mesaNome: string | null;
  cupomPreenchido: string | null;
  semanaHorarios: StoreHorarioDia[];
  geoAtivo: boolean;
  agendamentoDeliveryAtivo: boolean;
  agendamentoRetiradaAtivo: boolean;
  agendDeliveryMinTipo: "horas" | "dias";
  agendDeliveryMinVal: number;
  agendDeliveryMaxVal: number;
  agendDeliveryMaxTipo: "horas" | "dias";
  agendRetiradaMinTipo: "horas" | "dias";
  agendRetiradaMinVal: number;
  agendRetiradaMaxVal: number;
  agendRetiradaMaxTipo: "horas" | "dias";
  agendDeliveryHorarios: Record<string, StoreAgendHorario>;
  agendRetiradaHorarios: Record<string, StoreAgendHorario>;
  nfceDisponivel: boolean;
  /** Taxa de servico do garcom (Modo Garcom) — tambem cobrada no pedido de mesa feito pelo
      proprio cliente via QR Code (ver mesaId/mesaNome). */
  taxaServicoAtiva: boolean;
  taxaServicoPct: number;
};

export type StoreAgendHorario = { inicio: string; fim: string };

export type StoreHorarioDia = {
  dia: string;
  hoje: boolean;
  aberto: boolean;
  inicio: string;
  fim: string;
  /** Ate 2 turnos no dia (o 1o e o mesmo de inicio/fim). Ausente em dados antigos em cache. */
  turnos?: { inicio: string; fim: string }[];
  fechaBreve: boolean;
};

export type StoreProduto = {
  id: number;
  nome: string;
  descricao: string | null;
  preco: number;
  preco_produto: number;
  preco_base: number;
  preco_final: number;
  em_promo: boolean;
  desc_pct: number;
  imagem: string;
  promo_imagem?: string | null;
  promo_descricao?: string | null;
  promo_etiqueta?: string | null;
  estoque: number;
  esgotado: boolean;
  tem_variacoes: 0 | 1;
  /** Produto com grupos de complementos (tela Complementos) — abre o modal de opcoes mesmo sem variacoes. */
  tem_complementos?: 0 | 1;
  /** Preco R$ 0,00 cobrado pelos complementos obrigatorios: menor valor possivel, exibido como "a partir de". */
  preco_a_partir?: number | null;
  quantidade_minima?: number;
  pontos_ganho?: number;
  destaque?: number;
};

export type StoreCombo = {
  id: number;
  nome: string;
  descricao: string | null;
  preco: number;
  preco_base: number;
  preco_final: number;
  em_promo: boolean;
  desc_pct: number;
  imagem: string;
  tipo: "combo";
  /** Combo "preco por opcao": o cliente paga a soma dos itens escolhidos; preco_final e o menor valor possivel. */
  por_opcao?: boolean;
};

export type StoreCategoria = {
  id: number;
  nome: string;
  modo_exibicao: "vertical" | "horizontal" | "grid";
};

export type StoreCatalogo = {
  loja_id: number;
  categorias: StoreCategoria[];
  produtosPorCat: Record<string, StoreProduto[]>;
  combosPorCat: Record<string, StoreCombo[]>;
  destaques: (StoreProduto | StoreCombo)[];
  produtosEmPromo: StoreProduto[];
  promoAutoPopup: StoreProduto | null;
};

/** estoque: saldo da variacao; null = o produto nao controla estoque por variacao. */
export type StoreVariacao = { id: number; tamanho: string; cor: string; preco: number; estoque: number | null };
export type StoreOpcaoItem = { id: number; nome: string; preco: number };
export type StoreGrupoOpcoes = { id: number; titulo: string; tipo_selecao: "unica" | "multipla"; obrigatorio: 0 | 1; max_selecao: number; itens: StoreOpcaoItem[] };

export type StoreProdutoVariacoes = {
  variacoes: StoreVariacao[];
  variacao_titulo: string | null;
  variacao_obrigatorio: 0 | 1;
  grupos_opcoes: StoreGrupoOpcoes[];
  /** Grupos da tela Complementos que valem para o produto. */
  complementos?: ComplementoGrupoVenda[];
};

export type StoreComboPassoOpcao = {
  id: number;
  nome: string;
  /** Preco do produto (usado nos combos "preco por opcao"). */
  preco?: number;
  imagem: string;
  estoque: number;
  esgotado: boolean;
};

export type StoreComboPasso = {
  id: number;
  nome: string;
  descricao: string | null;
  obrigatorio: 0 | 1;
  min_itens: number;
  max_itens: number;
  permite_repetir: 0 | 1;
  opcoes: StoreComboPassoOpcao[];
};

export type StoreComboDetalhe = {
  passos: StoreComboPasso[];
};

export type StoreCupomResultado = {
  codigo: string;
  tipo: "valor" | "percent" | "frete";
  desconto: number;
  valor: number;
  /** Pedido minimo do cupom (0 = sem minimo). */
  minimo?: number;
  primeira_compra: 0 | 1;
  msg: string;
};

/** Item do carrinho no formato client-side. Vira `itens[]` no payload de pedido_criar.php. */
export type StoreCartItem = {
  key: string;
  id: number;
  tipo: "produto" | "combo";
  nome: string;
  precoUnit: number;
  qtd: number;
  obs: string;
  /** So preenchido em itens de combo: a observacao livre digitada pelo cliente, separada dos nomes das opcoes escolhidas (que ja vao em `combosels`) — `obs` continua com tudo concatenado, no formato que o resto do sistema (pedido_criar.php, WhatsLilly) espera. */
  obsUsuario?: string;
  imagem?: string;
  /** Limite de unidades (estoque do produto, ou do combo mais restritivo entre os componentes escolhidos). Sem limite conhecido se ausente. */
  estoqueMax?: number;
  combosels?: { id: number; nome: string; qtd: number; passoNome?: string }[];
  /** true quando adicionado a partir da sugestao "Peça também" no carrinho — vira pedido_itens.cross_sell no pedido_criar.php, base do relatorio de cross-sell. */
  crossSell?: boolean;
  /** So preenchido em resgates do Clube de Pontos — quantos pontos custou (obs fica "[Resgate de pontos]", precoUnit 0). */
  pontosCusto?: number;
  /** Pontos que o Clube da por unidade deste produto (o total do item e pontosGanho * qtd). */
  pontosGanho?: number;
  /** Variacao e grupos de opcoes escolhidos (produtos com `tem_variacoes`) — persistidos em pedido_item_opcoes pra reabrir o pedido com as opcoes ja marcadas. */
  variacaoId?: number | null;
  selecoesGrupos?: Record<number, number[]>;
  /** Mesma selecao de variacaoId/selecoesGrupos, ja resolvida em titulo+nome pra exibir no carrinho (igual ao `combosels` com `passoNome`, so que pra produtos com grupos de opcoes em vez de combo). */
  opcoesSelecionadas?: { titulo: string; nome: string }[];
  /** Complementos escolhidos (tela Complementos), com a quantidade de cada um. */
  complementos?: ComplementoEscolhido[];
};

export type StoreCrossSellProduto = {
  id: number;
  nome: string;
  preco: number;
  imagem: string;
  estoque: number;
  pontos_ganho?: number;
};

export type StorePedidoCriarResposta = {
  id: number;
  codigo: number | string;
  token: string;
};

export type StorePedidosClienteResposta = {
  ok: boolean;
  msg?: string;
  cliente?: {
    id: number;
    nome: string;
    telefone: string;
    saldo: number;
    /** Assinado pelo servidor: prova que o cliente entrou com o telefone (resgate de pontos). */
    token: string;
  };
  pedidos?: {
    id: number;
    status: string;
    total: string | number;
    forma_pagamento: string;
    criado_em: string;
    tipo: string;
    codigo: number | string;
    /** Assinado pelo servidor: exigido por pedido-status e avaliacao-salvar. */
    token: string;
  }[];
};

export type StorePedidoStatusResposta = {
  ok: boolean;
  msg?: string;
  pedido?: {
    id: number;
    codigo: number | string;
    status: string;
    tipo: string;
    total: number;
    taxa_entrega: number;
    forma_pagamento: string;
    troco: number | null;
    subtotal: number | null;
    desconto: number;
    cashback_usado: number | null;
    endereco_entrega: string;
    avaliado: boolean;
    criado_em: string;
    nome: string;
    telefone: string;
    agendamento: string | null;
    agendamento_em: string | null;
    tipo_agendamento: string | null;
    token?: string;
  };
  itens?: { produto_nome: string; quantidade: number; preco: number | string; observacoes: string }[];
};

/** Status da mesa pro acesso via QR Code (sem telefone/OTP — ver StorePedidosSheet). */
export type StoreMesaStatusResposta = {
  ok: boolean;
  msg?: string;
  mesa?: {
    nome: string;
    aberta_em: string | null;
    conta_solicitada: boolean;
  };
  pedidos?: {
    pedido: NonNullable<StorePedidoStatusResposta["pedido"]>;
    itens: NonNullable<StorePedidoStatusResposta["itens"]>;
  }[];
};

export type StorePontosProduto = {
  id: number;
  nome: string;
  descricao: string | null;
  pontos_custo: number;
  imagem: string;
  pontos_ganho: number;
  categoria: string | null;
};

export type StorePontosProdutosResposta = {
  ok: boolean;
  produtos: StorePontosProduto[];
};

export type StorePontosResgatarResposta = {
  ok: boolean;
  msg?: string;
  produto?: { id: number; nome: string; preco: number };
  custo?: number;
  saldo_antes?: number;
  saldo_novo?: number;
};

/** Foto do pedido no momento em que foi criado — base da mensagem completa de WhatsApp (o carrinho e limpo logo depois). */
export type StorePedidoSnapshot = {
  nome: string;
  telefone: string;
  itens: StoreCartItem[];
  tipo: "entrega" | "entrega_agendada" | "retirada" | "retirada_agendada" | "mesa";
  formaPagamento: string;
  trocoValor: number;
  endereco: string;
  agendamentoTexto: string;
  taxa: number;
  desconto: number;
  cashbackUsado: number;
  total: number;
  /** Cupom que foi junto no pedido (o de frete gratis nao tem valor em `desconto`: zera a taxa). */
  cupom?: { codigo: string; freteGratis: boolean; taxaIsenta: number } | null;
  /** So preenchido quando tipo === "mesa" (pedido feito via QR Code da mesa). */
  mesaNome?: string | null;
};
