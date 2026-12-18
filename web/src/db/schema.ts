/*
 * Esquema PostgreSQL (Neon) do Lilly Menu — gerado a partir do dump MariaDB de producao
 * (somente estrutura). Convencoes:
 *  - chaves das colunas em snake_case (iguais ao MySQL/PHP), para manter o formato JSON das APIs.
 *  - tinyint(1)/(4) -> boolean; decimal -> numeric (mode number); datetime/timestamp -> timestamp
 *    sem fuso em modo "string" ("YYYY-MM-DD HH:MM:SS"), preservando o horario gravado.
 *  - enum -> text com tipo TypeScript (validacao na aplicacao).
 *  - AUTO_INCREMENT -> identity "by default" (preserva os ids na migracao dos dados).
 */
import { bigint, boolean, char, date, foreignKey, index, integer, jsonb, numeric, pgTable, primaryKey, smallint, text, time, timestamp, unique, uniqueIndex, varchar } from "drizzle-orm/pg-core";

export const admins = pgTable(
  "admins",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    nome: varchar("nome", { length: 100 }),
    usuario: varchar("usuario", { length: 50 }),
    perfil: varchar("perfil", { length: 30 }).notNull().default("admin"),
    email: varchar("email", { length: 100 }),
    senha: varchar("senha", { length: 255 }),
    codigo_acesso: varchar("codigo_acesso", { length: 10 }),
    google_id: varchar("google_id", { length: 64 }),
    ativo: boolean("ativo").default(true),
    criado_em: timestamp("criado_em", { mode: "string" }).defaultNow(),
    reset_token: varchar("reset_token", { length: 255 }),
    reset_expira: timestamp("reset_expira", { mode: "string" }),
    loja_id: integer("loja_id").notNull().default(1),
    foto: varchar("foto", { length: 255 }),
  },
  (t) => [
    unique("admins_email").on(t.email),
    unique("admins_usuario").on(t.usuario),
    unique("admins_idx_admins_codigo_acesso").on(t.codigo_acesso),
    index("admins_idx_admins_google_id").on(t.google_id),
  ]
);

export const adminApiTokens = pgTable(
  "admin_api_tokens",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    admin_id: integer("admin_id").notNull(),
    loja_id: integer("loja_id").notNull(),
    token_hash: char("token_hash", { length: 64 }).notNull(),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
    expira_em: timestamp("expira_em", { mode: "string" }).notNull(),
  },
  (t) => [
    unique("admin_api_tokens_uq_token_hash").on(t.token_hash),
    index("admin_api_tokens_idx_admin").on(t.admin_id),
  ]
);

/** Sessao do app do garcom (/[slug]/garcom) — mesmo desenho do admin_api_tokens, token separado da sessao do lojista. */
export const garcomApiTokens = pgTable(
  "garcom_api_tokens",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    garcom_id: integer("garcom_id").notNull(),
    loja_id: integer("loja_id").notNull(),
    token_hash: char("token_hash", { length: 64 }).notNull(),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
    expira_em: timestamp("expira_em", { mode: "string" }).notNull(),
  },
  (t) => [
    unique("garcom_api_tokens_uq_token_hash").on(t.token_hash),
    index("garcom_api_tokens_idx_garcom").on(t.garcom_id),
  ]
);

export const assinaturas = pgTable(
  "assinaturas",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    loja_id: integer("loja_id").notNull(),
    plano_id: integer("plano_id").notNull(),
    status: text("status").$type<"trial" | "ativa" | "suspensa" | "cancelada">().notNull().default("trial"),
    trial_inicio: date("trial_inicio", { mode: "string" }),
    trial_fim: date("trial_fim", { mode: "string" }),
    ciclo_inicio: date("ciclo_inicio", { mode: "string" }),
    ciclo_fim: date("ciclo_fim", { mode: "string" }),
    bloqueada_em: timestamp("bloqueada_em", { mode: "string" }),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
  },
  (t) => [
    index("assinaturas_idx_assinatura_loja").on(t.loja_id),
    index("assinaturas_idx_assinatura_status").on(t.status),
  ]
);

export const avaliacoes = pgTable(
  "avaliacoes",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    pedido_id: integer("pedido_id").notNull(),
    loja_id: integer("loja_id").notNull(),
    cliente_id: integer("cliente_id"),
    nota: smallint("nota").notNull(),
    descricao: text("descricao"),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
  },
  (t) => [
    unique("avaliacoes_uq_pedido").on(t.pedido_id, t.loja_id),
  ]
);

export const caixaMovimentacoes = pgTable(
  "caixa_movimentacoes",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    caixa_id: integer("caixa_id").notNull(),
    operador_id: integer("operador_id").notNull(),
    tipo: text("tipo").$type<"suprimento" | "sangria">().notNull(),
    motivo: varchar("motivo", { length: 30 }),
    valor: numeric("valor", { precision: 10, scale: 2, mode: "number" }).notNull().default(0),
    observacoes: varchar("observacoes", { length: 255 }),
    autorizado_por_id: integer("autorizado_por_id"),
    autorizado_por_nome: varchar("autorizado_por_nome", { length: 100 }),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
    loja_id: integer("loja_id").notNull().default(1),
  },
  (t) => [
    index("caixa_movimentacoes_idx_caixa").on(t.caixa_id),
    index("caixa_movimentacoes_idx_operador").on(t.operador_id),
    index("caixa_movimentacoes_idx_data").on(t.criado_em),
  ]
);

export const caixaTurnos = pgTable(
  "caixa_turnos",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    operador_id: integer("operador_id"),
    status: text("status").$type<"aberto" | "fechado">().notNull().default("aberto"),
    saldo_inicial: numeric("saldo_inicial", { precision: 10, scale: 2, mode: "number" }).notNull().default(0),
    saldo_final: numeric("saldo_final", { precision: 10, scale: 2, mode: "number" }),
    aberto_em: timestamp("aberto_em", { mode: "string" }).notNull().defaultNow(),
    fechado_em: timestamp("fechado_em", { mode: "string" }),
    obs_abertura: text("obs_abertura"),
    obs_fechamento: text("obs_fechamento"),
    loja_id: integer("loja_id").notNull().default(1),
  }
);

export const cashbackMovimentacoes = pgTable(
  "cashback_movimentacoes",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    cliente_id: integer("cliente_id").notNull(),
    pedido_id: integer("pedido_id"),
    tipo: text("tipo").$type<"entrada" | "uso" | "expirado" | "ajuste" | "pendente">().notNull(),
    valor: numeric("valor", { precision: 10, scale: 2, mode: "number" }).notNull().default(0),
    saldo_antes: numeric("saldo_antes", { precision: 10, scale: 2, mode: "number" }).notNull().default(0),
    saldo_depois: numeric("saldo_depois", { precision: 10, scale: 2, mode: "number" }).notNull().default(0),
    expira_em: date("expira_em", { mode: "string" }),
    disponivel_em: timestamp("disponivel_em", { mode: "string" }),
    referencia_id: integer("referencia_id"),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
    loja_id: integer("loja_id").notNull().default(1),
  },
  (t) => [
    index("cashback_movimentacoes_idx_cashback_cliente").on(t.cliente_id),
    index("cashback_movimentacoes_idx_cashback_pedido").on(t.pedido_id),
    index("cashback_movimentacoes_idx_cashback_tipo").on(t.tipo),
    index("cashback_movimentacoes_idx_cashback_expira").on(t.expira_em),
    index("cashback_movimentacoes_idx_cashback_ref").on(t.referencia_id),
  ]
);

export const categorias = pgTable(
  "categorias",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    nome: varchar("nome", { length: 100 }),
    ordem: integer("ordem").default(0),
    ativo: boolean("ativo").default(true),
    loja_id: integer("loja_id").notNull().default(1),
    modo_exibicao: varchar("modo_exibicao", { length: 20 }).notNull().default("vertical"),
    dias_semana: text("dias_semana"),
    horario_ini: varchar("horario_ini", { length: 5 }),
    horario_fim: varchar("horario_fim", { length: 5 }),
  }
);

export const clientes = pgTable(
  "clientes",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    nome: varchar("nome", { length: 100 }),
    telefone: varchar("telefone", { length: 20 }),
    endereco: text("endereco"),
    criado_em: timestamp("criado_em", { mode: "string" }).defaultNow(),
    email: varchar("email", { length: 150 }),
    pontos: integer("pontos").default(0),
    nivel: text("nivel").$type<"Bronze" | "Prata" | "Ouro" | "VIP">().default("Bronze"),
    aniversario: date("aniversario", { mode: "string" }),
    cep: varchar("cep", { length: 20 }),
    rua: varchar("rua", { length: 255 }),
    numero: varchar("numero", { length: 20 }),
    bairro: varchar("bairro", { length: 100 }),
    cidade: varchar("cidade", { length: 100 }),
    estado: varchar("estado", { length: 50 }),
    complemento: varchar("complemento", { length: 255 }),
    cashback_saldo: numeric("cashback_saldo", { precision: 10, scale: 2, mode: "number" }).notNull().default(0),
    pontos_saldo: integer("pontos_saldo").notNull().default(0),
    loja_id: integer("loja_id").notNull().default(1),
    saldo_fiado: numeric("saldo_fiado", { precision: 10, scale: 2, mode: "number" }).notNull().default(0),
    /** Preenchido quando a loja bloqueia o cliente: ele nao consegue mais fazer pedidos pelo cardapio. */
    bloqueado_em: timestamp("bloqueado_em", { mode: "string" }),
  }
);

export const cobrancas = pgTable(
  "cobrancas",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    assinatura_id: integer("assinatura_id").notNull(),
    plano_id: integer("plano_id"),
    valor: numeric("valor", { precision: 10, scale: 2, mode: "number" }).notNull().default(0),
    vencimento: date("vencimento", { mode: "string" }).notNull(),
    status: text("status").$type<"pendente" | "pago" | "atrasado" | "cancelado">().notNull().default("pendente"),
    pago_em: timestamp("pago_em", { mode: "string" }),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
    comprovante_arquivo: varchar("comprovante_arquivo", { length: 255 }),
    comprovante_enviado_em: timestamp("comprovante_enviado_em", { mode: "string" }),
    motivo_rejeicao: varchar("motivo_rejeicao", { length: 255 }),
    origem: text("origem").$type<"manual" | "mercadopago">().notNull().default("manual"),
    mp_payment_id: varchar("mp_payment_id", { length: 64 }),
    mp_qr_code: text("mp_qr_code"),
    mp_qr_code_base64: text("mp_qr_code_base64"),
    mp_expiracao: timestamp("mp_expiracao", { mode: "string" }),
  },
  (t) => [
    unique("cobrancas_uq_cobrancas_mp_payment_id").on(t.mp_payment_id),
    index("cobrancas_idx_cobranca_assinatura").on(t.assinatura_id),
    index("cobrancas_idx_cobranca_status").on(t.status),
  ]
);

export const combos = pgTable(
  "combos",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    loja_id: integer("loja_id").notNull(),
    categoria_id: integer("categoria_id"),
    nome: varchar("nome", { length: 255 }).notNull(),
    descricao: text("descricao"),
    imagem: varchar("imagem", { length: 500 }),
    tipo_preco: text("tipo_preco").$type<"por_combo" | "por_item">().notNull().default("por_combo"),
    preco: numeric("preco", { precision: 10, scale: 2, mode: "number" }).notNull().default(0),
    preco_promocional: numeric("preco_promocional", { precision: 10, scale: 2, mode: "number" }),
    promo_desativado: boolean("promo_desativado").notNull().default(false),
    ativo: boolean("ativo").notNull().default(true),
    ordem: integer("ordem"),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
  },
  (t) => [
    index("combos_idx_combos_loja").on(t.loja_id),
    index("combos_idx_combos_categoria").on(t.categoria_id),
  ]
);

export const comboPassos = pgTable(
  "combo_passos",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    combo_id: integer("combo_id").notNull(),
    loja_id: integer("loja_id").notNull(),
    nome: varchar("nome", { length: 255 }).notNull(),
    descricao: text("descricao"),
    obrigatorio: boolean("obrigatorio").notNull().default(true),
    min_itens: integer("min_itens").notNull().default(1),
    max_itens: integer("max_itens").notNull().default(1),
    permite_repetir: boolean("permite_repetir").notNull().default(false),
    ordem: integer("ordem"),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
  },
  (t) => [
    index("combo_passos_idx_cp_combo").on(t.combo_id),
    index("combo_passos_idx_cp_loja").on(t.loja_id),
  ]
);

export const comboPassoOpcoes = pgTable(
  "combo_passo_opcoes",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    passo_id: integer("passo_id").notNull(),
    combo_id: integer("combo_id").notNull(),
    loja_id: integer("loja_id").notNull(),
    produto_id: integer("produto_id").notNull(),
    preco_adicional: numeric("preco_adicional", { precision: 10, scale: 2, mode: "number" }).notNull().default(0),
    /** Preco desta opcao dentro do combo "preco por opcao"; null = preco normal do produto. */
    preco_combo: numeric("preco_combo", { precision: 10, scale: 2, mode: "number" }),
    ativo: boolean("ativo").notNull().default(true),
    ordem: integer("ordem"),
  },
  (t) => [
    index("combo_passo_opcoes_idx_cpo_passo").on(t.passo_id),
    index("combo_passo_opcoes_idx_cpo_combo").on(t.combo_id),
    index("combo_passo_opcoes_idx_cpo_loja").on(t.loja_id),
  ]
);

export const complementosGrupos = pgTable(
  "complementos_grupos",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    nome: varchar("nome", { length: 120 }).notNull(),
    descricao: varchar("descricao", { length: 255 }),
    ativo: boolean("ativo").notNull().default(true),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
    atualizado_em: timestamp("atualizado_em", { mode: "string" }),
    opcional: boolean("opcional").notNull().default(true),
    obrigatorio: boolean("obrigatorio").notNull().default(false),
    quantidade_minima: integer("quantidade_minima").notNull().default(0),
    quantidade_maxima: integer("quantidade_maxima").notNull().default(0),
    /* Pizza meio a meio: o preco do grupo e a media dos itens escolhidos (em vez da soma). */
    cobrar_media: boolean("cobrar_media").notNull().default(false),
    loja_id: integer("loja_id").notNull().default(1),
  }
);

export const complementosGruposCategorias = pgTable(
  "complementos_grupos_categorias",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    grupo_id: integer("grupo_id").notNull(),
    categoria_id: integer("categoria_id").notNull(),
    loja_id: integer("loja_id").notNull(),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
  },
  (t) => [
    unique("complementos_grupos_categorias_uniq_comp_grupo_cat").on(t.grupo_id, t.categoria_id),
    index("complementos_grupos_categorias_idx_comp_grupo_cat_grupo").on(t.grupo_id),
    index("complementos_grupos_categorias_idx_comp_grupo_cat_cat").on(t.categoria_id),
    index("complementos_grupos_categorias_idx_comp_grupo_cat_loja").on(t.loja_id),
    foreignKey({ columns: [t.grupo_id], foreignColumns: [complementosGrupos.id], name: "complementos_grupos_categorias_fk_comp_grupo_cat_grupo" }).onDelete("cascade"),
  ]
);

export const complementosGruposProdutos = pgTable(
  "complementos_grupos_produtos",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    grupo_id: integer("grupo_id").notNull(),
    produto_id: integer("produto_id").notNull(),
    loja_id: integer("loja_id").notNull(),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
  },
  (t) => [
    unique("complementos_grupos_produtos_uniq_comp_grupo_prod").on(t.grupo_id, t.produto_id),
    index("complementos_grupos_produtos_idx_comp_grupo_prod_grupo").on(t.grupo_id),
    index("complementos_grupos_produtos_idx_comp_grupo_prod_prod").on(t.produto_id),
    index("complementos_grupos_produtos_idx_comp_grupo_prod_loja").on(t.loja_id),
    foreignKey({ columns: [t.grupo_id], foreignColumns: [complementosGrupos.id], name: "complementos_grupos_produtos_fk_comp_grupo_prod_grupo" }).onDelete("cascade"),
  ]
);

export const complementosItens = pgTable(
  "complementos_itens",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    grupo_id: integer("grupo_id").notNull(),
    nome: varchar("nome", { length: 120 }).notNull(),
    descricao: varchar("descricao", { length: 255 }),
    preco: numeric("preco", { precision: 10, scale: 2, mode: "number" }).notNull().default(0),
    pode_repetir: boolean("pode_repetir").notNull().default(true),
    ativo: boolean("ativo").notNull().default(true),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
    atualizado_em: timestamp("atualizado_em", { mode: "string" }),
    ordem: integer("ordem").notNull().default(0),
    loja_id: integer("loja_id").notNull().default(1),
    imagem: varchar("imagem", { length: 255 }),
    pontos_ganho: integer("pontos_ganho").notNull().default(0),
    pontos_custo: integer("pontos_custo").notNull().default(0),
    /* Estoque do item (no maximo um dos dois): o de um produto (tabela estoque, compartilhado com
       o produto) ou um estoque proprio de complementos, que outros itens tambem podem usar. */
    estoque_produto_id: integer("estoque_produto_id"),
    estoque_complemento_id: integer("estoque_complemento_id"),
  },
  (t) => [
    index("complementos_itens_idx_comp_grupo").on(t.grupo_id),
    foreignKey({ columns: [t.grupo_id], foreignColumns: [complementosGrupos.id], name: "complementos_itens_fk_comp_grupo" }).onDelete("cascade"),
    foreignKey({ columns: [t.estoque_produto_id], foreignColumns: [produtos.id], name: "complementos_itens_fk_estoque_produto" }).onDelete("set null"),
    foreignKey({ columns: [t.estoque_complemento_id], foreignColumns: [complementosEstoques.id], name: "complementos_itens_fk_estoque_complemento" }).onDelete("set null"),
  ]
);

/* Estoque proprio de complementos (item que nao e vendido como produto, ex.: "Nutella"). */
export const complementosEstoques = pgTable("complementos_estoques", {
  id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
  loja_id: integer("loja_id").notNull(),
  nome: varchar("nome", { length: 120 }).notNull(),
  quantidade: integer("quantidade").notNull().default(0),
  quantidade_minima: integer("quantidade_minima").notNull().default(0),
  criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
  atualizado_em: timestamp("atualizado_em", { mode: "string" }),
});

export const configuracoes = pgTable(
  "configuracoes",
  {
    chave: varchar("chave", { length: 50 }).notNull(),
    valor: text("valor").notNull(),
    loja_id: integer("loja_id").notNull().default(1),
  },
  (t) => [
    primaryKey({ columns: [t.loja_id, t.chave] }),
  ]
);

export const cupons = pgTable(
  "cupons",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    codigo: varchar("codigo", { length: 15 }).notNull(),
    tipo: text("tipo").$type<"percent" | "valor" | "frete">().notNull().default("percent"),
    desconto: numeric("desconto", { precision: 10, scale: 2, mode: "number" }).notNull().default(0),
    minimo: numeric("minimo", { precision: 10, scale: 2, mode: "number" }).notNull().default(0),
    quantidade_total: integer("quantidade_total").notNull().default(0),
    quantidade_usada: integer("quantidade_usada").notNull().default(0),
    ativo: boolean("ativo").notNull().default(true),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
    atualizado_em: timestamp("atualizado_em", { mode: "string" }),
    primeira_compra: boolean("primeira_compra").notNull().default(false),
    publico: boolean("publico").notNull().default(false),
    loja_id: integer("loja_id").notNull().default(1),
  },
  (t) => [
    unique("cupons_loja_codigo").on(t.loja_id, t.codigo),
  ]
);

export const entradaSaidaBancos = pgTable(
  "entrada_saida_bancos",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    loja_id: integer("loja_id").notNull().default(1),
    nome: varchar("nome", { length: 120 }).notNull(),
    saldo_atual: numeric("saldo_atual", { precision: 10, scale: 2, mode: "number" }).notNull().default(0),
    ativo: boolean("ativo").notNull().default(true),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
    atualizado_em: timestamp("atualizado_em", { mode: "string" }),
  },
  (t) => [
    index("entrada_saida_bancos_idx_entrada_saida_bancos_loja").on(t.loja_id),
  ]
);

export const entradaSaidaCategorias = pgTable(
  "entrada_saida_categorias",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    loja_id: integer("loja_id").notNull().default(1),
    nome: varchar("nome", { length: 120 }).notNull(),
    tipo: text("tipo").$type<"entrada" | "saida" | "ambos">().notNull().default("ambos"),
    ativo: boolean("ativo").notNull().default(true),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
  },
  (t) => [
    unique("entrada_saida_categorias_uniq_entrada_saida_categoria_loja_nome").on(t.loja_id, t.nome),
    index("entrada_saida_categorias_idx_entrada_saida_categorias_loja").on(t.loja_id),
  ]
);

export const entradaSaidaFormas = pgTable(
  "entrada_saida_formas",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    loja_id: integer("loja_id").notNull().default(1),
    nome: varchar("nome", { length: 120 }).notNull(),
    ativo: boolean("ativo").notNull().default(true),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
  },
  (t) => [
    unique("entrada_saida_formas_uniq_entrada_saida_forma_loja_nome").on(t.loja_id, t.nome),
    index("entrada_saida_formas_idx_entrada_saida_formas_loja").on(t.loja_id),
  ]
);

export const entradaSaidaLancamentos = pgTable(
  "entrada_saida_lancamentos",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    loja_id: integer("loja_id").notNull().default(1),
    tipo: text("tipo").$type<"entrada" | "saida">().notNull().default("entrada"),
    data_lancamento: date("data_lancamento", { mode: "string" }).notNull(),
    descricao: varchar("descricao", { length: 180 }).notNull(),
    quantidade: integer("quantidade").notNull().default(1),
    desconto: numeric("desconto", { precision: 10, scale: 2, mode: "number" }).notNull().default(0),
    valor: numeric("valor", { precision: 10, scale: 2, mode: "number" }).notNull().default(0),
    forma_id: integer("forma_id"),
    categoria_id: integer("categoria_id"),
    subcategoria_id: integer("subcategoria_id"),
    banco_id: integer("banco_id"),
    criado_por: integer("criado_por"),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
    atualizado_em: timestamp("atualizado_em", { mode: "string" }),
  },
  (t) => [
    index("entrada_saida_lancamentos_idx_entrada_saida_lancamentos_loja").on(t.loja_id),
    index("entrada_saida_lancamentos_idx_entrada_saida_lancamentos_data").on(t.data_lancamento),
    index("entrada_saida_lancamentos_idx_entrada_saida_lancamentos_tipo").on(t.tipo),
  ]
);

export const entradaSaidaSubcategorias = pgTable(
  "entrada_saida_subcategorias",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    loja_id: integer("loja_id").notNull().default(1),
    categoria_id: integer("categoria_id").notNull(),
    nome: varchar("nome", { length: 120 }).notNull(),
    ativo: boolean("ativo").notNull().default(true),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
  },
  (t) => [
    unique("entrada_saida_subcategorias_uniq_entrada_saida_subcategoria_loj").on(t.loja_id, t.categoria_id, t.nome),
    index("entrada_saida_subcategorias_idx_entrada_saida_subcategorias_loj").on(t.loja_id),
    index("entrada_saida_subcategorias_idx_entrada_saida_subcategorias_cat").on(t.categoria_id),
  ]
);

export const estoque = pgTable(
  "estoque",
  {
    produto_id: integer("produto_id").notNull().primaryKey(),
    quantidade: integer("quantidade").notNull().default(0),
    atualizado_em: timestamp("atualizado_em", { mode: "string" }).defaultNow(), // ON UPDATE CURRENT_TIMESTAMP no MySQL: atualizar na aplicacao
    quantidade_minima: integer("quantidade_minima").notNull().default(0),
    loja_id: integer("loja_id").notNull().default(1),
  },
  (t) => [
    foreignKey({ columns: [t.produto_id], foreignColumns: [produtos.id], name: "estoque_fk_estoque_produto" }).onDelete("cascade"),
  ]
);

export const estoqueGrupos = pgTable(
  "estoque_grupos",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    loja_id: integer("loja_id").notNull(),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
  }
);

export const estoqueGrupoMembros = pgTable(
  "estoque_grupo_membros",
  {
    produto_id: integer("produto_id").notNull().primaryKey(),
    grupo_id: integer("grupo_id").notNull(),
    loja_id: integer("loja_id").notNull(),
  },
  (t) => [
    index("estoque_grupo_membros_idx_egm_grupo").on(t.grupo_id, t.loja_id),
  ]
);

export const estoqueMovimentacoes = pgTable(
  "estoque_movimentacoes",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    produto_id: integer("produto_id").notNull(),
    tipo: text("tipo").$type<"entrada" | "saida">().notNull(),
    quantidade: integer("quantidade").notNull(),
    origem: varchar("origem", { length: 50 }),
    referencia_id: integer("referencia_id"),
    criado_em: timestamp("criado_em", { mode: "string" }).defaultNow(),
    loja_id: integer("loja_id").notNull().default(1),
  },
  (t) => [
    index("estoque_movimentacoes_fk_mov_produto").on(t.produto_id),
    foreignKey({ columns: [t.produto_id], foreignColumns: [produtos.id], name: "estoque_movimentacoes_fk_mov_produto" }).onDelete("cascade"),
  ]
);

export const fiadoLancamentos = pgTable(
  "fiado_lancamentos",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    loja_id: integer("loja_id").notNull(),
    cliente_id: integer("cliente_id").notNull(),
    pedido_id: integer("pedido_id"),
    operador_id: integer("operador_id"),
    tipo: text("tipo").$type<"venda" | "pagamento" | "estorno">().notNull(),
    forma_pagamento: varchar("forma_pagamento", { length: 30 }),
    valor: numeric("valor", { precision: 10, scale: 2, mode: "number" }).notNull(),
    saldo_antes: numeric("saldo_antes", { precision: 10, scale: 2, mode: "number" }).notNull().default(0),
    saldo_depois: numeric("saldo_depois", { precision: 10, scale: 2, mode: "number" }).notNull().default(0),
    observacao: varchar("observacao", { length: 255 }),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
  },
  (t) => [
    index("fiado_lancamentos_idx_loja_cliente").on(t.loja_id, t.cliente_id),
  ]
);

export const financialAccounts = pgTable(
  "financial_accounts",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    tenant_id: integer("tenant_id").notNull().default(1),
    name: varchar("name", { length: 160 }).notNull(),
    initial_balance: numeric("initial_balance", { precision: 14, scale: 2, mode: "number" }).notNull().default(0),
    current_balance: numeric("current_balance", { precision: 14, scale: 2, mode: "number" }).notNull().default(0),
    active: boolean("active").notNull().default(true),
    created_at: timestamp("created_at", { mode: "string" }).notNull().defaultNow(),
    updated_at: timestamp("updated_at", { mode: "string" }),
  },
  (t) => [
    unique("financial_accounts_uniq_financial_accounts_tenant_name").on(t.tenant_id, t.name),
    index("financial_accounts_idx_financial_accounts_tenant").on(t.tenant_id),
  ]
);

export const financialCategories = pgTable(
  "financial_categories",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    tenant_id: integer("tenant_id").notNull().default(1),
    name: varchar("name", { length: 160 }).notNull(),
    type: text("type").$type<"income" | "expense">().notNull(),
    parent_id: integer("parent_id"),
    active: boolean("active").notNull().default(true),
    created_at: timestamp("created_at", { mode: "string" }).notNull().defaultNow(),
    updated_at: timestamp("updated_at", { mode: "string" }),
  },
  (t) => [
    unique("financial_categories_uniq_financial_categories_tenant_name_type").on(t.tenant_id, t.name, t.type, t.parent_id),
    index("financial_categories_idx_financial_categories_tenant").on(t.tenant_id),
    index("financial_categories_idx_financial_categories_parent").on(t.parent_id),
    index("financial_categories_idx_financial_categories_type").on(t.type),
    foreignKey({ columns: [t.parent_id], foreignColumns: [t.id], name: "financial_categories_fk_financial_categories_parent" }).onDelete("set null").onUpdate("cascade"),
  ]
);

export const financialTransactions = pgTable(
  "financial_transactions",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    tenant_id: integer("tenant_id").notNull().default(1),
    order_id: integer("order_id"),
    account_id: integer("account_id").notNull(),
    category_id: integer("category_id").notNull(),
    payment_method_id: integer("payment_method_id"),
    type: text("type").$type<"income" | "expense">().notNull(),
    description: varchar("description", { length: 255 }).notNull(),
    amount: numeric("amount", { precision: 14, scale: 2, mode: "number" }).notNull().default(0),
    transaction_date: date("transaction_date", { mode: "string" }).notNull(),
    reference_month: smallint("reference_month").notNull(),
    reference_year: smallint("reference_year").notNull(),
    notes: text("notes"),
    created_at: timestamp("created_at", { mode: "string" }).notNull().defaultNow(),
    updated_at: timestamp("updated_at", { mode: "string" }),
  },
  (t) => [
    unique("financial_transactions_uniq_financial_transactions_sale_payment").on(t.tenant_id, t.order_id, t.payment_method_id, t.type),
    index("financial_transactions_idx_financial_transactions_tenant").on(t.tenant_id),
    index("financial_transactions_idx_financial_transactions_account").on(t.account_id),
    index("financial_transactions_idx_financial_transactions_category").on(t.category_id),
    index("financial_transactions_idx_financial_transactions_payment_metho").on(t.payment_method_id),
    index("financial_transactions_idx_financial_transactions_date").on(t.transaction_date),
    index("financial_transactions_idx_financial_transactions_reference").on(t.reference_year, t.reference_month),
    index("financial_transactions_idx_financial_transactions_type").on(t.type),
    index("financial_transactions_idx_financial_transactions_order").on(t.order_id),
    foreignKey({ columns: [t.account_id], foreignColumns: [financialAccounts.id], name: "financial_transactions_fk_financial_transactions_account" }).onUpdate("cascade"),
    foreignKey({ columns: [t.category_id], foreignColumns: [financialCategories.id], name: "financial_transactions_fk_financial_transactions_category" }).onUpdate("cascade"),
    foreignKey({ columns: [t.payment_method_id], foreignColumns: [paymentMethods.id], name: "financial_transactions_fk_financial_transactions_payment_method" }).onDelete("set null").onUpdate("cascade"),
  ]
);

export const garcons = pgTable(
  "garcons",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    loja_id: integer("loja_id").notNull(),
    nome: varchar("nome", { length: 120 }).notNull(),
    email: varchar("email", { length: 150 }).notNull(),
    codigo_acesso_hash: varchar("codigo_acesso_hash", { length: 255 }).notNull(),
    ativo: boolean("ativo").notNull().default(true),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
  },
  (t) => [
    unique("garcons_uq_garcom_loja_email").on(t.loja_id, t.email),
    index("garcons_idx_garcons_loja").on(t.loja_id),
  ]
);

export const landingConfig = pgTable(
  "landing_config",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    chave: varchar("chave", { length: 80 }).notNull(),
    valor: text("valor").notNull(),
    atualizado_em: timestamp("atualizado_em", { mode: "string" }).notNull().defaultNow(), // ON UPDATE CURRENT_TIMESTAMP no MySQL: atualizar na aplicacao
  },
  (t) => [
    unique("landing_config_uniq_chave").on(t.chave),
  ]
);

export const leadsEspecialista = pgTable(
  "leads_especialista",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    nome: varchar("nome", { length: 160 }).notNull(),
    email: varchar("email", { length: 160 }).notNull(),
    telefone: varchar("telefone", { length: 30 }).notNull(),
    empresa: varchar("empresa", { length: 160 }).notNull(),
    faturamento: varchar("faturamento", { length: 120 }),
    modelo_negocio: varchar("modelo_negocio", { length: 120 }),
    aceite_whatsapp: boolean("aceite_whatsapp").notNull().default(false),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
  }
);

export const leadsLojas = pgTable(
  "leads_lojas",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    nome: varchar("nome", { length: 160 }).notNull(),
    empresa: varchar("empresa", { length: 160 }).notNull(),
    email: varchar("email", { length: 160 }).notNull(),
    whatsapp: varchar("whatsapp", { length: 30 }).notNull(),
    cnpj: varchar("cnpj", { length: 20 }).notNull(),
    cep: varchar("cep", { length: 12 }).notNull(),
    rua: varchar("rua", { length: 160 }).notNull(),
    numero: varchar("numero", { length: 20 }).notNull(),
    bairro: varchar("bairro", { length: 120 }).notNull(),
    cidade: varchar("cidade", { length: 120 }).notNull(),
    estado: varchar("estado", { length: 10 }).notNull(),
    complemento: varchar("complemento", { length: 160 }),
    faturamento: varchar("faturamento", { length: 120 }),
    segmento: varchar("segmento", { length: 120 }),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
  },
  (t) => [
    index("leads_lojas_idx_leads_email").on(t.email),
  ]
);

export const listasTransmissao = pgTable(
  "listas_transmissao",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    loja_id: integer("loja_id").notNull(),
    nome: varchar("nome", { length: 160 }).notNull(),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
    atualizado_em: timestamp("atualizado_em", { mode: "string" }),
  },
  (t) => [
    index("listas_transmissao_idx_lt_loja").on(t.loja_id),
  ]
);

export const listasTransmissaoEnvios = pgTable(
  "listas_transmissao_envios",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    lista_id: integer("lista_id").notNull(),
    loja_id: integer("loja_id").notNull(),
    mensagem: text("mensagem").notNull(),
    total_destinatarios: integer("total_destinatarios").notNull().default(0),
    total_enviados: integer("total_enviados").notNull().default(0),
    total_falhas: integer("total_falhas").notNull().default(0),
    status: text("status").$type<"em_andamento" | "concluido">().notNull().default("em_andamento"),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
    finalizado_em: timestamp("finalizado_em", { mode: "string" }),
  },
  (t) => [
    index("listas_transmissao_envios_idx_lte_lista").on(t.lista_id),
    foreignKey({ columns: [t.lista_id], foreignColumns: [listasTransmissao.id], name: "listas_transmissao_envios_fk_lte_lista" }).onDelete("cascade"),
  ]
);

export const listasTransmissaoMembros = pgTable(
  "listas_transmissao_membros",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    lista_id: integer("lista_id").notNull(),
    cliente_id: integer("cliente_id").notNull(),
    loja_id: integer("loja_id").notNull(),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
  },
  (t) => [
    unique("listas_transmissao_membros_uq_lista_cliente").on(t.lista_id, t.cliente_id),
    index("listas_transmissao_membros_idx_ltm_lista").on(t.lista_id),
    foreignKey({ columns: [t.lista_id], foreignColumns: [listasTransmissao.id], name: "listas_transmissao_membros_fk_ltm_lista" }).onDelete("cascade"),
  ]
);

export const lojas = pgTable(
  "lojas",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    nome: varchar("nome", { length: 100 }),
    whatsapp: varchar("whatsapp", { length: 20 }),
    endereco: text("endereco"),
    horario_funcionamento: varchar("horario_funcionamento", { length: 100 }),
    ativo: boolean("ativo").default(true),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
    plano_id: integer("plano_id"),
  }
);

export const lojaEventos = pgTable(
  "loja_eventos",
  {
    id: bigint("id", { mode: "number" }).generatedByDefaultAsIdentity().notNull().primaryKey(),
    loja_id: integer("loja_id").notNull(),
    tipo: varchar("tipo", { length: 20 }).notNull(),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
    visitante: varchar("visitante", { length: 40 }),
  },
  (t) => [
    index("loja_eventos_idx_loja_tipo_data").on(t.loja_id, t.tipo, t.criado_em),
  ]
);

export const materiaPrimaCadastros = pgTable(
  "materia_prima_cadastros",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    loja_id: integer("loja_id").notNull().default(1),
    nome_produto: varchar("nome_produto", { length: 180 }).notNull(),
    data_compra: date("data_compra", { mode: "string" }).notNull(),
    valor_unitario: numeric("valor_unitario", { precision: 10, scale: 2, mode: "number" }).notNull().default(0),
    quantidade: numeric("quantidade", { precision: 10, scale: 3, mode: "number" }).notNull().default(1),
    unidade: varchar("unidade", { length: 40 }).notNull().default("unidade"),
    desconto: numeric("desconto", { precision: 10, scale: 2, mode: "number" }).notNull().default(0),
    categoria_id: integer("categoria_id"),
    subcategoria_id: integer("subcategoria_id"),
    fornecedor: varchar("fornecedor", { length: 160 }),
    observacao: text("observacao"),
    valor_total: numeric("valor_total", { precision: 10, scale: 2, mode: "number" }).notNull().default(0),
    criado_por: integer("criado_por"),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
    atualizado_em: timestamp("atualizado_em", { mode: "string" }),
  },
  (t) => [
    index("materia_prima_cadastros_idx_materia_prima_loja").on(t.loja_id),
    index("materia_prima_cadastros_idx_materia_prima_data").on(t.data_compra),
    index("materia_prima_cadastros_idx_materia_prima_categoria").on(t.categoria_id),
    index("materia_prima_cadastros_idx_materia_prima_subcategoria").on(t.subcategoria_id),
  ]
);

export const mesas = pgTable(
  "mesas",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    loja_id: integer("loja_id").notNull(),
    nome: varchar("nome", { length: 60 }).notNull(),
    cliente_id: integer("cliente_id"),
    ativo: boolean("ativo").notNull().default(true),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
    /* Numero sequencial POR LOJA (1, 2, 3...), atribuido uma unica vez na criacao da mesa e nunca
       reaproveitado — diferente de `id` (sequencia global do Postgres, compartilhada entre todas as
       lojas). E o que vai no link do QR Code (?mesa=N): usar o `id` direto resultava em numeros tipo
       "?mesa=37" pra "Mesa 01", sem relacao nenhuma com a mesa de verdade pro lojista. */
    numero: integer("numero").notNull().default(1),
    /* Preenchido quando o cliente pede a conta pela tela "Meus pedidos" (acesso via QR Code da
       mesa) — fica null de novo quando o garcom/lojista dispensa o aviso (ja levou a conta). */
    conta_solicitada_em: timestamp("conta_solicitada_em", { mode: "string" }),
  },
  (t) => [
    index("mesas_idx_mesas_loja").on(t.loja_id),
    index("mesas_idx_mesas_ativo").on(t.loja_id, t.ativo),
    unique("mesas_uq_mesas_loja_numero").on(t.loja_id, t.numero),
  ]
);

export const motoboys = pgTable(
  "motoboys",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    loja_id: integer("loja_id").notNull(),
    nome: varchar("nome", { length: 160 }).notNull(),
    whatsapp: varchar("whatsapp", { length: 30 }).notNull(),
    data_cadastro: date("data_cadastro", { mode: "string" }).notNull(),
    ativo: boolean("ativo").notNull().default(true),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
    atualizado_em: timestamp("atualizado_em", { mode: "string" }),
  },
  (t) => [
    index("motoboys_idx_motoboys_loja").on(t.loja_id),
    index("motoboys_idx_motoboys_ativo").on(t.loja_id, t.ativo),
  ]
);

export const notificacoesBroadcast = pgTable(
  "notificacoes_broadcast",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    titulo: varchar("titulo", { length: 160 }).notNull(),
    mensagem: text("mensagem").notNull(),
    imagem: varchar("imagem", { length: 255 }),
    link: varchar("link", { length: 500 }),
    status: text("status").$type<"rascunho" | "programada" | "enviada" | "cancelada">().notNull().default("rascunho"),
    agendado_para: timestamp("agendado_para", { mode: "string" }),
    enviado_em: timestamp("enviado_em", { mode: "string" }),
    criado_por: integer("criado_por"),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
  },
  (t) => [
    index("notificacoes_broadcast_idx_status").on(t.status),
  ]
);

export const notificacoesBroadcastVisualizacoes = pgTable(
  "notificacoes_broadcast_visualizacoes",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    notificacao_id: integer("notificacao_id").notNull(),
    loja_id: integer("loja_id").notNull(),
    visualizado_em: timestamp("visualizado_em", { mode: "string" }).notNull().defaultNow(),
  },
  (t) => [
    unique("notificacoes_broadcast_visualizacoes_uq_notif_loja").on(t.notificacao_id, t.loja_id),
  ]
);

export const operacaoLogs = pgTable(
  "operacao_logs",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    operador_id: integer("operador_id"),
    acao: varchar("acao", { length: 60 }).notNull(),
    referencia: varchar("referencia", { length: 60 }),
    dados: text("dados"),
    criado_em: timestamp("criado_em", { mode: "string" }).defaultNow(),
  }
);

export const orcamentos = pgTable(
  "orcamentos",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    loja_id: integer("loja_id").notNull(),
    status: text("status").$type<"pendente" | "aprovado" | "recusado">().notNull().default("pendente"),
    cliente_nome: varchar("cliente_nome", { length: 191 }).notNull(),
    cliente_tipo_documento: text("cliente_tipo_documento").$type<"fisica" | "juridica">().notNull().default("fisica"),
    cliente_documento: varchar("cliente_documento", { length: 30 }),
    cliente_whatsapp: varchar("cliente_whatsapp", { length: 30 }),
    cliente_endereco: text("cliente_endereco"),
    desconto_tipo: text("desconto_tipo").$type<"valor" | "percent">().notNull().default("valor"),
    desconto_valor: numeric("desconto_valor", { precision: 10, scale: 2, mode: "number" }).notNull().default(0),
    subtotal: numeric("subtotal", { precision: 10, scale: 2, mode: "number" }).notNull().default(0),
    total: numeric("total", { precision: 10, scale: 2, mode: "number" }).notNull().default(0),
    admin_id: integer("admin_id"),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
    atualizado_em: timestamp("atualizado_em", { mode: "string" }),
  },
  (t) => [
    index("orcamentos_idx_orcamentos_loja").on(t.loja_id, t.criado_em),
  ]
);

export const orcamentoItens = pgTable(
  "orcamento_itens",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    orcamento_id: integer("orcamento_id").notNull(),
    produto_id: integer("produto_id"),
    nome: varchar("nome", { length: 191 }).notNull(),
    preco: numeric("preco", { precision: 10, scale: 2, mode: "number" }).notNull(),
    qtd: integer("qtd").notNull(),
    observacoes: varchar("observacoes", { length: 255 }),
  },
  (t) => [
    index("orcamento_itens_orcamento_id").on(t.orcamento_id),
    foreignKey({ columns: [t.orcamento_id], foreignColumns: [orcamentos.id], name: "orcamento_itens_orcamento_itens_ibfk_1" }).onDelete("cascade"),
  ]
);

export const pausasProgramadas = pgTable(
  "pausas_programadas",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    loja_id: integer("loja_id").notNull(),
    titulo: varchar("titulo", { length: 100 }).notNull(),
    data_inicio: date("data_inicio", { mode: "string" }).notNull(),
    hora_inicio: time("hora_inicio").notNull(),
    data_fim: date("data_fim", { mode: "string" }).notNull(),
    hora_fim: time("hora_fim").notNull(),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
  },
  (t) => [
    index("pausas_programadas_idx_loja").on(t.loja_id),
  ]
);

export const paymentMethods = pgTable(
  "payment_methods",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    tenant_id: integer("tenant_id").notNull().default(1),
    name: varchar("name", { length: 120 }).notNull(),
    active: boolean("active").notNull().default(true),
    created_at: timestamp("created_at", { mode: "string" }).notNull().defaultNow(),
    updated_at: timestamp("updated_at", { mode: "string" }),
  },
  (t) => [
    unique("payment_methods_uniq_payment_methods_tenant_name").on(t.tenant_id, t.name),
    index("payment_methods_idx_payment_methods_tenant").on(t.tenant_id),
  ]
);

export const pdvReservas = pgTable(
  "pdv_reservas",
  {
    loja_id: integer("loja_id").notNull(),
    sessao: varchar("sessao", { length: 64 }).notNull(),
    produto_id: integer("produto_id").notNull(),
    quantidade: integer("quantidade").notNull(),
    atualizado_em: timestamp("atualizado_em", { mode: "string" }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.loja_id, t.sessao, t.produto_id] }),
    index("pdv_reservas_idx_pdvres_loja_atual").on(t.loja_id, t.atualizado_em),
  ]
);

export const pedidos = pgTable(
  "pedidos",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    codigo: varchar("codigo", { length: 64 }),
    cliente_id: integer("cliente_id"),
    mesa_id: integer("mesa_id"),
    garcom_id: integer("garcom_id"),
    motoboy_id: integer("motoboy_id"),
    operador_id: integer("operador_id"),
    caixa_id: integer("caixa_id"),
    offline_uuid: varchar("offline_uuid", { length: 36 }),
    tipo_entrega: text("tipo_entrega").$type<"retirada" | "entrega">(),
    taxa_entrega: numeric("taxa_entrega", { precision: 10, scale: 2, mode: "number" }),
    taxa_servico: numeric("taxa_servico", { precision: 10, scale: 2, mode: "number" }),
    total: numeric("total", { precision: 10, scale: 2, mode: "number" }),
    criado_em: timestamp("criado_em", { mode: "string" }).defaultNow(),
    tipo: text("tipo").$type<"retirada" | "entrega" | "mesa" | "venda_rapida">().notNull().default("retirada"),
    endereco_entrega: text("endereco_entrega"),
    subtotal: numeric("subtotal", { precision: 10, scale: 2, mode: "number" }).notNull().default(0),
    desconto: numeric("desconto", { precision: 10, scale: 2, mode: "number" }).notNull().default(0),
    forma_pagamento: varchar("forma_pagamento", { length: 30 }).notNull().default("pix"),
    valor_pago: numeric("valor_pago", { precision: 10, scale: 2, mode: "number" }),
    troco: numeric("troco", { precision: 10, scale: 2, mode: "number" }),
    status: text("status").$type<"pendente" | "aceito" | "preparando" | "entrega" | "finalizado" | "cancelado">().notNull().default("pendente"),
    origem: varchar("origem", { length: 20 }),
    updated_at: timestamp("updated_at", { mode: "string" }).defaultNow(), // ON UPDATE CURRENT_TIMESTAMP no MySQL: atualizar na aplicacao
    cupom: varchar("cupom", { length: 60 }),
    taxa_maquininha: numeric("taxa_maquininha", { precision: 10, scale: 2, mode: "number" }).notNull().default(0),
    cashback_valor: numeric("cashback_valor", { precision: 10, scale: 2, mode: "number" }).notNull().default(0),
    cashback_percentual: numeric("cashback_percentual", { precision: 5, scale: 2, mode: "number" }).notNull().default(0),
    cashback_expira_em: date("cashback_expira_em", { mode: "string" }),
    cashback_aplicado: boolean("cashback_aplicado").notNull().default(false),
    agendamento: timestamp("agendamento", { mode: "string" }),
    observacoes_cliente: varchar("observacoes_cliente", { length: 255 }),
    loja_id: integer("loja_id").notNull().default(1),
    cashback_usado: numeric("cashback_usado", { precision: 10, scale: 2, mode: "number" }).notNull().default(0),
    /* CPF/CNPJ opcional do cliente final, so quando o modulo NFCe esta ativo — vai como destinatario na nota se preenchido. */
    cpf_cnpj_nota: varchar("cpf_cnpj_nota", { length: 18 }),
  },
  (t) => [
    unique("pedidos_idx_pedidos_offline_uuid").on(t.offline_uuid),
    index("pedidos_cliente_id").on(t.cliente_id),
    index("pedidos_idx_pedidos_motoboy").on(t.motoboy_id),
    index("pedidos_idx_pedidos_mesa").on(t.mesa_id),
    index("pedidos_idx_pedidos_garcom").on(t.garcom_id),
    foreignKey({ columns: [t.cliente_id], foreignColumns: [clientes.id], name: "pedidos_pedidos_ibfk_1" }),
  ]
);

export const pedidoComboItens = pgTable(
  "pedido_combo_itens",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    pedido_id: integer("pedido_id").notNull(),
    pedido_item_id: integer("pedido_item_id").notNull(),
    produto_id: integer("produto_id").notNull(),
    quantidade: integer("quantidade").notNull(),
    loja_id: integer("loja_id").notNull(),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
  },
  (t) => [
    index("pedido_combo_itens_idx_pci_pedido").on(t.pedido_id, t.loja_id),
    index("pedido_combo_itens_idx_pci_item").on(t.pedido_item_id),
  ]
);

export const pedidoItens = pgTable(
  "pedido_itens",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    pedido_id: integer("pedido_id"),
    /* text, nao varchar(150): o nome do item inclui o nome de todas as opcoes escolhidas
       concatenadas (variacao + cada grupo de opcoes selecionado) — com produtos de varios
       grupos (ex.: acai com Cremes/Mix/Embalagem/Adicionais) isso passa facil de 150
       caracteres e o insert falhava com "value too long for type character varying(150)". */
    produto_nome: text("produto_nome"),
    quantidade: integer("quantidade"),
    preco: numeric("preco", { precision: 10, scale: 2, mode: "number" }),
    observacoes: text("observacoes"),
    cross_sell: boolean("cross_sell").notNull().default(false),
    loja_id: integer("loja_id").notNull().default(1),
    produto_id: integer("produto_id"),
  },
  (t) => [
    index("pedido_itens_pedido_id").on(t.pedido_id),
    foreignKey({ columns: [t.pedido_id], foreignColumns: [pedidos.id], name: "pedido_itens_pedido_itens_ibfk_1" }),
  ]
);

/*
 * Selecao estruturada de variacao/grupos de opcoes escolhida pelo cliente num item do
 * pedido — sem isso, a composicao so existia "achatada" em pedido_itens.produto_nome
 * (texto livre), entao reabrir o pedido pra editar (loja ou PDV) nunca conseguia
 * vir com as opcoes ja marcadas. `referencia_id` e o id de produto_variacoes (tipo
 * "variacao") ou produto_opcoes_itens (tipo "grupo"); `grupo_id` so e preenchido no
 * tipo "grupo", pra saber em qual grupo encaixar a opcao ao reconstituir a selecao.
 * Sem FK pras tabelas de catalogo (produto_variacoes/produto_opcoes_itens/_grupos):
 * elas sao reescritas por delete-all+reinsert a cada "Salvar" do produto, entao os
 * ids nao sao estaveis — se a opcao referenciada nao existir mais, a reconstituicao
 * so nao marca nada (sem quebrar a leitura do pedido antigo).
 */
export const pedidoItemOpcoes = pgTable(
  "pedido_item_opcoes",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    pedido_item_id: integer("pedido_item_id").notNull(),
    tipo: text("tipo").$type<"variacao" | "grupo" | "complemento">().notNull(),
    grupo_id: integer("grupo_id"),
    referencia_id: integer("referencia_id").notNull(),
    /* Snapshot do titulo do grupo (ou do titulo de variacoes) e do nome da opcao escolhida,
       capturados na hora do pedido — exibir o resumo do pedido depois nao depende mais de
       um join ao vivo com produto_opcoes_grupos/itens, que sao reescritos por delete-all+
       reinsert a cada "Salvar" do produto (os ids ficariam orfaos e o resumo perderia a
       composicao de pedidos antigos assim que o lojista editasse qualquer coisa no produto). */
    titulo: varchar("titulo", { length: 120 }).notNull().default(""),
    nome: varchar("nome", { length: 120 }).notNull().default(""),
    loja_id: integer("loja_id").notNull(),
    /* Quantidade escolhida (complementos que podem repetir, ex.: 2x Nutella). Variacao/grupo sempre 1. */
    quantidade: integer("quantidade").notNull().default(1),
  },
  (t) => [
    index("pedido_item_opcoes_idx_pedido_item_opcoes_item").on(t.pedido_item_id),
    foreignKey({ columns: [t.pedido_item_id], foreignColumns: [pedidoItens.id], name: "pedido_item_opcoes_fk_pedido_item_opcoes_item" }).onDelete("cascade"),
  ]
);

export const pedidoPagamentos = pgTable(
  "pedido_pagamentos",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    pedido_id: integer("pedido_id").notNull(),
    forma: varchar("forma", { length: 30 }).notNull(),
    valor: numeric("valor", { precision: 10, scale: 2, mode: "number" }).notNull(),
    taxa_maquininha: numeric("taxa_maquininha", { precision: 10, scale: 2, mode: "number" }).notNull().default(0),
    criado_em: timestamp("criado_em", { mode: "string" }).defaultNow(),
    loja_id: integer("loja_id").notNull().default(1),
  }
);

export const pedidoStatusLog = pgTable(
  "pedido_status_log",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    pedido_id: integer("pedido_id").notNull(),
    loja_id: integer("loja_id").notNull().default(1),
    status: varchar("status", { length: 20 }).notNull(),
    criado_em: timestamp("criado_em", { mode: "string" }).defaultNow(),
  },
  (t) => [
    index("pedido_status_log_pedido_id").on(t.pedido_id),
    index("pedido_status_log_idx_pedido_status_log_loja_pedido").on(t.loja_id, t.pedido_id),
    foreignKey({ columns: [t.pedido_id], foreignColumns: [pedidos.id], name: "pedido_status_log_pedido_status_log_ibfk_1" }).onDelete("cascade"),
  ]
);

export const permissoesNiveis = pgTable(
  "permissoes_niveis",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    nome: varchar("nome", { length: 80 }).notNull(),
    slug: varchar("slug", { length: 80 }).notNull(),
    permissoes_json: text("permissoes_json").notNull(),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
    atualizado_em: timestamp("atualizado_em", { mode: "string" }),
    /** Loja dona do nivel personalizado. null = nivel padrao do sistema (nivel-1/2/3), visivel a todas. */
    loja_id: integer("loja_id"),
  },
  (t) => [
    unique("permissoes_niveis_slug").on(t.slug),
    index("permissoes_niveis_idx_loja").on(t.loja_id),
  ]
);

export const permissoesUsuarios = pgTable(
  "permissoes_usuarios",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    permissao_id: integer("permissao_id").notNull(),
    admin_id: integer("admin_id").notNull(),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
  },
  (t) => [
    unique("permissoes_usuarios_uniq_perm_usuario").on(t.permissao_id, t.admin_id),
    index("permissoes_usuarios_idx_perm_admin").on(t.admin_id),
    index("permissoes_usuarios_idx_perm_perm").on(t.permissao_id),
  ]
);

export const planos = pgTable(
  "planos",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    nome: varchar("nome", { length: 120 }).notNull(),
    valor: numeric("valor", { precision: 10, scale: 2, mode: "number" }).notNull().default(0),
    periodicidade: text("periodicidade").$type<"mensal">().notNull().default("mensal"),
    dias_trial: integer("dias_trial").notNull().default(15),
    ativo: boolean("ativo").notNull().default(true),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
    landing_slug: varchar("landing_slug", { length: 20 }),
    recursos_json: text("recursos_json"),
  },
  (t) => [
    unique("planos_uq_planos_landing_slug").on(t.landing_slug),
  ]
);

export const pontosMovimentacoes = pgTable(
  "pontos_movimentacoes",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    cliente_id: integer("cliente_id").notNull(),
    pedido_id: integer("pedido_id"),
    tipo: text("tipo").$type<"ganho" | "resgate" | "expirado" | "ajuste" | "pendente">().notNull(),
    pontos: integer("pontos").notNull().default(0),
    saldo_antes: integer("saldo_antes").notNull().default(0),
    saldo_depois: integer("saldo_depois").notNull().default(0),
    referencia_id: integer("referencia_id"),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
    loja_id: integer("loja_id").notNull().default(1),
  },
  (t) => [
    index("pontos_movimentacoes_idx_pontos_cliente").on(t.cliente_id),
    index("pontos_movimentacoes_idx_pontos_pedido").on(t.pedido_id),
    index("pontos_movimentacoes_idx_pontos_tipo").on(t.tipo),
    index("pontos_movimentacoes_idx_pontos_ref").on(t.referencia_id),
  ]
);

export const produtos = pgTable(
  "produtos",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    categoria_id: integer("categoria_id"),
    nome: varchar("nome", { length: 150 }),
    codigo: varchar("codigo", { length: 60 }),
    descricao: text("descricao"),
    preco: numeric("preco", { precision: 10, scale: 2, mode: "number" }),
    /* Custo do produto (so referencia interna — usado no controle de desperdicio). */
    preco_custo: numeric("preco_custo", { precision: 10, scale: 2, mode: "number" }),
    pontos_ganho: integer("pontos_ganho").notNull().default(0),
    pontos_custo: integer("pontos_custo").notNull().default(0),
    imagem: varchar("imagem", { length: 255 }),
    ativo: boolean("ativo").default(true),
    ordem: integer("ordem"),
    preco_promocional: numeric("preco_promocional", { precision: 10, scale: 2, mode: "number" }),
    promo_desativado: boolean("promo_desativado").notNull().default(true),
    tem_variacoes: boolean("tem_variacoes").notNull().default(false),
    variacoes_titulo: varchar("variacoes_titulo", { length: 120 }),
    variacoes_obrigatorio: boolean("variacoes_obrigatorio").notNull().default(true),
    /* Estoque por variacao: cada variacao tem saldo proprio e o estoque do produto vira a soma delas. */
    variacoes_estoque: boolean("variacoes_estoque").notNull().default(false),
    disponivel_catalogo: boolean("disponivel_catalogo").notNull().default(true),
    disponivel_mesa: boolean("disponivel_mesa").notNull().default(true),
    loja_id: integer("loja_id").notNull().default(1),
    apenas_agendamento: boolean("apenas_agendamento").notNull().default(false),
    disponivel_orcamento: boolean("disponivel_orcamento").notNull().default(false),
    quantidade_minima: integer("quantidade_minima").notNull().default(0),
    dias_semana: text("dias_semana"),
    horario_ini: varchar("horario_ini", { length: 5 }),
    horario_fim: varchar("horario_fim", { length: 5 }),
    data_fabricacao: date("data_fabricacao", { mode: "string" }),
    data_validade: date("data_validade", { mode: "string" }),
    promo_dias: integer("promo_dias"),
    promo_inicio: date("promo_inicio", { mode: "string" }),
    promo_imagem: varchar("promo_imagem", { length: 255 }),
    promo_descricao: text("promo_descricao"),
    promo_etiqueta: varchar("promo_etiqueta", { length: 30 }),
    destaque: boolean("destaque").notNull().default(false),
    ncm: varchar("ncm", { length: 8 }),
    cfop: varchar("cfop", { length: 4 }),
    /* CST (regime normal) ou CSOSN (Simples Nacional) do ICMS — exigido pelo Focus NFe por item; o PlugNotas nao pede isso diretamente. */
    icms_situacao_tributaria: varchar("icms_situacao_tributaria", { length: 3 }),
    /* Campos fiscais usados so pelo emissor proprio de NFC-e (lib/nfceProprio). Nulos = padrao:
       origem 0 (nacional); PIS/COFINS CST 49 sem aliquota (Simples Nacional). Aliquota de ICMS
       so e exigida com CST 00/20 (Regime Normal); aliquota de PIS/COFINS com CST 01/02. */
    cest: varchar("cest", { length: 7 }),
    origem_mercadoria: varchar("origem_mercadoria", { length: 1 }),
    icms_aliquota: numeric("icms_aliquota", { precision: 5, scale: 2, mode: "number" }),
    icms_reducao_base: numeric("icms_reducao_base", { precision: 5, scale: 2, mode: "number" }),
    pis_cst: varchar("pis_cst", { length: 2 }),
    pis_aliquota: numeric("pis_aliquota", { precision: 6, scale: 4, mode: "number" }),
    cofins_cst: varchar("cofins_cst", { length: 2 }),
    cofins_aliquota: numeric("cofins_aliquota", { precision: 6, scale: 4, mode: "number" }),
  },
  (t) => [
    index("produtos_fk_produtos_categoria").on(t.categoria_id),
    foreignKey({ columns: [t.categoria_id], foreignColumns: [categorias.id], name: "produtos_fk_produtos_categoria" }).onDelete("set null").onUpdate("cascade"),
    foreignKey({ columns: [t.categoria_id], foreignColumns: [categorias.id], name: "produtos_produtos_ibfk_1" }),
  ]
);

/*
 * Grupo de opcoes configuravel por produto (ex.: "Escolha o tamanho do acai",
 * "Coberturas") — substitui os blocos fixos "Escolha seu extra"/"Escolha o
 * tipo" (antigas produto_extras/produto_complementos_itens) por uma lista
 * de N grupos com titulo, tipo de selecao e obrigatoriedade proprios.
 */
export const produtoOpcoesGrupos = pgTable(
  "produto_opcoes_grupos",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    produto_id: integer("produto_id").notNull(),
    titulo: varchar("titulo", { length: 120 }).notNull(),
    tipo_selecao: text("tipo_selecao").$type<"unica" | "multipla">().notNull().default("unica"),
    obrigatorio: boolean("obrigatorio").notNull().default(false),
    /* Limite de itens que o cliente pode escolher num grupo de selecao multipla — 0 = sem limite
       (mesma convencao de cupons.quantidade_total). Sem efeito em grupos de selecao unica. */
    max_selecao: integer("max_selecao").notNull().default(0),
    ordem: integer("ordem").notNull().default(0),
    loja_id: integer("loja_id").notNull(),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
  },
  (t) => [
    index("produto_opcoes_grupos_idx_produto_opcoes_grupos_produto").on(t.produto_id),
    index("produto_opcoes_grupos_idx_produto_opcoes_grupos_loja").on(t.loja_id),
    foreignKey({ columns: [t.produto_id], foreignColumns: [produtos.id], name: "produto_opcoes_grupos_fk_produto_opcoes_grupos_produto" }).onDelete("cascade"),
  ]
);

export const produtoOpcoesItens = pgTable(
  "produto_opcoes_itens",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    grupo_id: integer("grupo_id").notNull(),
    nome: varchar("nome", { length: 120 }).notNull(),
    preco: numeric("preco", { precision: 10, scale: 2, mode: "number" }).notNull().default(0),
    ordem: integer("ordem").notNull().default(0),
    loja_id: integer("loja_id").notNull(),
  },
  (t) => [
    index("produto_opcoes_itens_idx_produto_opcoes_itens_grupo").on(t.grupo_id),
    foreignKey({ columns: [t.grupo_id], foreignColumns: [produtoOpcoesGrupos.id], name: "produto_opcoes_itens_fk_produto_opcoes_itens_grupo" }).onDelete("cascade"),
  ]
);

export const produtoVariacoes = pgTable(
  "produto_variacoes",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    produto_id: integer("produto_id").notNull(),
    tamanho: varchar("tamanho", { length: 60 }),
    cor: varchar("cor", { length: 60 }),
    preco: numeric("preco", { precision: 10, scale: 2, mode: "number" }).notNull().default(0),
    ordem: integer("ordem").notNull().default(0),
    ativo: boolean("ativo").notNull().default(true),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
    atualizado_em: timestamp("atualizado_em", { mode: "string" }),
    loja_id: integer("loja_id").notNull().default(1),
    /* Saldo da variacao; so vale quando produtos.variacoes_estoque esta ligado. */
    estoque_quantidade: integer("estoque_quantidade").notNull().default(0),
  },
  (t) => [
    index("produto_variacoes_idx_produto_variacoes_produto").on(t.produto_id),
    foreignKey({ columns: [t.produto_id], foreignColumns: [produtos.id], name: "produto_variacoes_fk_produto_variacoes_produto" }).onDelete("cascade"),
  ]
);

export const suporteDigitando = pgTable(
  "suporte_digitando",
  {
    loja_id: integer("loja_id").notNull(),
    quem: text("quem").$type<"loja" | "suporte">().notNull(),
    atualizado_em: timestamp("atualizado_em", { mode: "string" }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.loja_id, t.quem] }),
  ]
);

export const suporteMensagens = pgTable(
  "suporte_mensagens",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    loja_id: integer("loja_id").notNull(),
    remetente: text("remetente").$type<"loja" | "suporte">().notNull(),
    mensagem: text("mensagem").notNull(),
    lida_loja: boolean("lida_loja").notNull().default(false),
    lida_suporte: boolean("lida_suporte").notNull().default(false),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
    anexo_arquivo: varchar("anexo_arquivo", { length: 255 }),
  },
  (t) => [
    index("suporte_mensagens_idx_loja").on(t.loja_id),
  ]
);

export const taxasBairro = pgTable(
  "taxas_bairro",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    bairro: varchar("bairro", { length: 120 }).notNull(),
    taxa: numeric("taxa", { precision: 10, scale: 2, mode: "number" }).notNull().default(0),
    tempo_min: integer("tempo_min"),
    tempo_max: integer("tempo_max"),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
    atualizado_em: timestamp("atualizado_em", { mode: "string" }),
    loja_id: integer("loja_id").notNull().default(1),
  },
  (t) => [
    unique("taxas_bairro_uniq_bairro").on(t.loja_id, t.bairro),
  ]
);

export const taxasDinamicas = pgTable(
  "taxas_dinamicas",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    distancia_km: numeric("distancia_km", { precision: 10, scale: 2, mode: "number" }).notNull().default(0),
    valor: numeric("valor", { precision: 10, scale: 2, mode: "number" }).notNull().default(0),
    tipo: text("tipo").$type<"fixa" | "por_km">().notNull().default("fixa"),
    tempo_min: integer("tempo_min"),
    tempo_max: integer("tempo_max"),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
    atualizado_em: timestamp("atualizado_em", { mode: "string" }),
    loja_id: integer("loja_id").notNull().default(1),
  }
);

export const taxasAreas = pgTable(
  "taxas_areas",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    nome: varchar("nome", { length: 120 }).notNull(),
    poligono: jsonb("poligono").notNull(),
    taxa: numeric("taxa", { precision: 10, scale: 2, mode: "number" }).notNull().default(0),
    tempo_min: integer("tempo_min"),
    tempo_max: integer("tempo_max"),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
    atualizado_em: timestamp("atualizado_em", { mode: "string" }),
    loja_id: integer("loja_id").notNull().default(1),
  },
  (t) => [
    unique("taxas_areas_uniq_nome").on(t.loja_id, t.nome),
  ]
);

export const versiculoReacoes = pgTable(
  "versiculo_reacoes",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    admin_id: integer("admin_id").notNull(),
    data_versiculo: date("data_versiculo", { mode: "string" }).notNull(),
    reacao: text("reacao").$type<"gostou" | "nao_gostou">().notNull(),
    referencia: varchar("referencia", { length: 80 }),
    texto: text("texto"),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
    atualizado_em: timestamp("atualizado_em", { mode: "string" }),
  },
  (t) => [
    unique("versiculo_reacoes_uniq_reacao_admin_data").on(t.admin_id, t.data_versiculo),
    index("versiculo_reacoes_idx_reacao_data").on(t.data_versiculo),
    index("versiculo_reacoes_idx_reacao_admin").on(t.admin_id),
  ]
);

export const whatsConversas = pgTable(
  "whats_conversas",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    loja_id: integer("loja_id").notNull(),
    numero: varchar("numero", { length: 30 }).notNull(),
    nome: varchar("nome", { length: 150 }),
    ultimo_msg: text("ultimo_msg"),
    ultimo_msg_em: timestamp("ultimo_msg_em", { mode: "string" }),
    nao_lidas: integer("nao_lidas").default(0),
    created_at: timestamp("created_at", { mode: "string" }).defaultNow(),
  },
  (t) => [
    unique("whats_conversas_uq_loja_numero").on(t.loja_id, t.numero),
  ]
);

export const whatsMensagens = pgTable(
  "whats_mensagens",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    conversa_id: integer("conversa_id").notNull(),
    loja_id: integer("loja_id").notNull(),
    direcao: text("direcao").$type<"entrada" | "saida">().notNull(),
    tipo: text("tipo").$type<"texto" | "pedido">().default("texto"),
    mensagem: text("mensagem").notNull(),
    pedido_id: integer("pedido_id"),
    whats_msg_id: varchar("whats_msg_id", { length: 120 }),
    created_at: timestamp("created_at", { mode: "string" }).defaultNow(),
  },
  (t) => [
    index("whats_mensagens_idx_conversa").on(t.conversa_id),
    foreignKey({ columns: [t.conversa_id], foreignColumns: [whatsConversas.id], name: "whats_mensagens_whats_mensagens_ibfk_1" }).onDelete("cascade"),
  ]
);

/*
 * Modulo NFCe (integracao PlugNotas, https://docs.plugnotas.com.br) — conta
 * unica da Lilly Menu no PlugNotas; cada loja e cadastrada la como "empresa"
 * (POST /empresa) usando os dados desta tabela. idCodigoSegurancaContribuinte
 * e codigoSegurancaContribuinte sao o CSC que a loja gera no portal da SEFAZ
 * da sua UF — exigido pra montar o QR Code da NFC-e.
 */
export const dadosFiscaisLoja = pgTable(
  "dados_fiscais_loja",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    loja_id: integer("loja_id").notNull(),
    razao_social: varchar("razao_social", { length: 200 }),
    inscricao_estadual: varchar("inscricao_estadual", { length: 20 }),
    inscricao_municipal: varchar("inscricao_municipal", { length: 20 }),
    regime_tributario: integer("regime_tributario"),
    regime_tributario_especial: integer("regime_tributario_especial"),
    simples_nacional: boolean("simples_nacional").notNull().default(false),
    ambiente_producao: boolean("ambiente_producao").notNull().default(false),
    serie_nfce: integer("serie_nfce").notNull().default(1),
    numero_inicial_nfce: integer("numero_inicial_nfce").notNull().default(1),
    numeracao_automatica: boolean("numeracao_automatica").notNull().default(true),
    id_codigo_seguranca_contribuinte: varchar("id_codigo_seguranca_contribuinte", { length: 10 }),
    codigo_seguranca_contribuinte: varchar("codigo_seguranca_contribuinte", { length: 60 }),
    plugnotas_empresa_cadastrada: boolean("plugnotas_empresa_cadastrada").notNull().default(false),
    /* Focus NFe: cada empresa cadastrada tem seu proprio par de tokens (nao usa uma api-key unica de conta como o PlugNotas) — usados nas chamadas de emissao/consulta/cancelamento dessa loja especifica. */
    focusnfe_empresa_id: varchar("focusnfe_empresa_id", { length: 30 }),
    focusnfe_token_producao: varchar("focusnfe_token_producao", { length: 100 }),
    focusnfe_token_homologacao: varchar("focusnfe_token_homologacao", { length: 100 }),
    /* Emissor proprio: contador de numeracao por ambiente (incremento atomico no UPDATE). Nulo = comeca em numero_inicial_nfce. */
    proximo_numero_nfce_producao: integer("proximo_numero_nfce_producao"),
    proximo_numero_nfce_homologacao: integer("proximo_numero_nfce_homologacao"),
    status: text("status").$type<"pendente" | "ativo" | "erro">().notNull().default("pendente"),
    erro_mensagem: text("erro_mensagem"),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
    atualizado_em: timestamp("atualizado_em", { mode: "string" }),
  },
  (t) => [
    unique("dados_fiscais_loja_uq_loja").on(t.loja_id),
  ]
);

/* Certificado digital A1 da loja. PlugNotas/Focus NFe: o arquivo e a senha so trafegam em transito pro provedor — no PlugNotas fica um id referenciavel (plugnotas_certificado_id); no Focus NFe o certificado vai embutido no cadastro da empresa, sem id proprio, e essa linha so marca "certificado ja enviado". Emissor proprio ("proprio"): o .pfx e a senha ficam AQUI, cifrados com AES-256-GCM (lib/nfceProprio/cripto.ts, chave na env NFCE_CERT_KEY). */
export const certificadosFiscais = pgTable(
  "certificados_fiscais",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    loja_id: integer("loja_id").notNull(),
    provedor: text("provedor").$type<"plugnotas" | "focusnfe" | "proprio">().notNull().default("plugnotas"),
    plugnotas_certificado_id: varchar("plugnotas_certificado_id", { length: 60 }),
    pfx_cifrado: text("pfx_cifrado"),
    senha_cifrada: text("senha_cifrada"),
    cnpj: varchar("cnpj", { length: 14 }),
    titular: varchar("titular", { length: 200 }),
    validade: date("validade", { mode: "string" }),
    status: text("status").$type<"ativo" | "vencido" | "erro">().notNull().default("ativo"),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
    atualizado_em: timestamp("atualizado_em", { mode: "string" }),
  },
  (t) => [
    unique("certificados_fiscais_uq_loja").on(t.loja_id),
  ]
);

/* Uma NFCe por pedido — id_integracao (= pedido_id) garante idempotencia na chamada POST /nfce. Status final chega pelo webhook do PlugNotas. */
export const notasFiscais = pgTable(
  "notas_fiscais",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    loja_id: integer("loja_id").notNull(),
    pedido_id: integer("pedido_id").notNull(),
    id_integracao: varchar("id_integracao", { length: 60 }).notNull(),
    plugnotas_id: varchar("plugnotas_id", { length: 60 }),
    numero: varchar("numero", { length: 20 }),
    serie: varchar("serie", { length: 10 }),
    chave: varchar("chave", { length: 44 }),
    protocolo: varchar("protocolo", { length: 30 }),
    /* contingencia = emitida off-line (tpEmis 9) com a SEFAZ fora, aguardando transmissao (emissor proprio). */
    status: text("status").$type<"processando" | "contingencia" | "concluido" | "rejeitado" | "denegado" | "cancelado" | "erro">().notNull().default("processando"),
    mensagem_erro: text("mensagem_erro"),
    xml_url: varchar("xml_url", { length: 255 }),
    pdf_url: varchar("pdf_url", { length: 255 }),
    xml_cancelamento_url: varchar("xml_cancelamento_url", { length: 255 }),
    /* Quem emitiu esta nota — o provedor pode mudar por loja depois, e consulta/cancelamento tem que ir pro mesmo. Nulo = nota antiga (usa o provedor global). */
    provedor: text("provedor").$type<"plugnotas" | "focusnfe" | "proprio">(),
    /* Emissor proprio: XML autorizado (nfeProc) e do evento de cancelamento (procEventoNFe), guardados no banco (bucket R2 e publico, e o XML pode ter CPF do cliente). Guarda obrigatoria: 5 anos. */
    xml_autorizado: text("xml_autorizado"),
    xml_cancelamento: text("xml_cancelamento"),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
    atualizado_em: timestamp("atualizado_em", { mode: "string" }),
  },
  (t) => [
    unique("notas_fiscais_uq_pedido").on(t.pedido_id),
    index("notas_fiscais_idx_loja").on(t.loja_id),
  ]
);

/*
 * Inutilizacoes de numeracao da NFC-e (emissor proprio) homologadas pela SEFAZ: numeros que nunca
 * vao ter nota (pulados, rejeitados e abandonados). xml = procInutNFe, guarda obrigatoria de 5 anos.
 */
export const nfceInutilizacoes = pgTable(
  "nfce_inutilizacoes",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    loja_id: integer("loja_id").notNull(),
    /* 1 = producao, 2 = homologacao (tpAmb). */
    ambiente: integer("ambiente").notNull(),
    serie: integer("serie").notNull(),
    numero_inicial: integer("numero_inicial").notNull(),
    numero_final: integer("numero_final").notNull(),
    justificativa: text("justificativa").notNull(),
    protocolo: varchar("protocolo", { length: 30 }).notNull(),
    xml: text("xml").notNull(),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
  },
  (t) => [index("nfce_inutilizacoes_idx_loja").on(t.loja_id, t.ambiente, t.serie)]
);

/*
 * Controle de desperdicio (/desperdicios): perdas de produtos, insumos e embalagens com o custo.
 * produto_id so referencia o produto pros relatorios — lancar perda NAO mexe no estoque.
 */
export const desperdicios = pgTable(
  "desperdicios",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    loja_id: integer("loja_id").notNull(),
    data: date("data", { mode: "string" }).notNull(),
    tipo: text("tipo").$type<"produto_vencido" | "insumo" | "embalagem" | "outros">().notNull(),
    motivo: text("motivo").$type<"vencido" | "estragou" | "quebra" | "erro_producao" | "outros">().notNull(),
    origem: text("origem").$type<"produto" | "avulsa">().notNull(),
    produto_id: integer("produto_id"),
    /* Nome do produto (snapshot) ou descricao da despesa avulsa. */
    descricao: varchar("descricao", { length: 160 }).notNull(),
    quantidade: numeric("quantidade", { precision: 12, scale: 3, mode: "number" }).notNull(),
    custo_unitario: numeric("custo_unitario", { precision: 10, scale: 2, mode: "number" }).notNull(),
    total: numeric("total", { precision: 12, scale: 2, mode: "number" }).notNull(),
    observacao: varchar("observacao", { length: 255 }),
    admin_id: integer("admin_id"),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
    atualizado_em: timestamp("atualizado_em", { mode: "string" }),
  },
  (t) => [
    index("desperdicios_idx_loja_data").on(t.loja_id, t.data),
    foreignKey({ columns: [t.produto_id], foreignColumns: [produtos.id], name: "desperdicios_fk_produto" }).onDelete("set null"),
  ]
);

/*
 * Fila de impressao entre computadores: um computador sem a impressora pede a impressao de um
 * pedido num perfil da loja (configuracoes.impressoras_perfis); o computador que tem esse perfil
 * vinculado (QZ Tray) pega o trabalho (pendente -> imprimindo), imprime e marca impresso/erro.
 */
export const impressaoFila = pgTable(
  "impressao_fila",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    loja_id: integer("loja_id").notNull(),
    pedido_id: integer("pedido_id").notNull(),
    perfil_id: varchar("perfil_id", { length: 60 }).notNull(),
    status: text("status").$type<"pendente" | "imprimindo" | "impresso" | "erro" | "cancelado">().notNull().default("pendente"),
    erro: varchar("erro", { length: 255 }),
    /* Ate quando um computador pode pegar o trabalho (null = 60s apos criado). Pedidos da loja
       online esperam mais: imprimem quando o computador da impressora voltar. */
    expira_em: timestamp("expira_em", { mode: "string" }),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
    atualizado_em: timestamp("atualizado_em", { mode: "string" }),
  },
  (t) => [index("impressao_fila_idx_loja_status").on(t.loja_id, t.status)]
);

/*
 * Midia Indoor - Menu Digital (/midia-indoor): TVs pareadas com a loja que exibem o catalogo.
 * A TV guarda o token (so leitura do catalogo, nunca acesso ao painel). config: opcoes do player.
 */
export const midiaTvs = pgTable(
  "midia_tvs",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    loja_id: integer("loja_id").notNull(),
    nome: varchar("nome", { length: 60 }).notNull(),
    token: varchar("token", { length: 64 }).notNull(),
    layout: text("layout").$type<"vitrine" | "grade" | "misto">().notNull().default("vitrine"),
    config: jsonb("config").$type<Record<string, unknown>>().notNull().default({}),
    ultimo_acesso: timestamp("ultimo_acesso", { mode: "string" }),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
  },
  (t) => [unique("midia_tvs_token_unico").on(t.token), index("midia_tvs_idx_loja").on(t.loja_id)]
);

/*
 * Pareamento temporario: a TV gera o codigo (mostrado no QR) e consulta o status com o segredo,
 * que so ela conhece; o admin confirma pelo celular e o pareamento recebe a TV criada.
 */
export const midiaPareamentos = pgTable(
  "midia_pareamentos",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    codigo: varchar("codigo", { length: 8 }).notNull(),
    segredo: varchar("segredo", { length: 64 }).notNull(),
    tv_id: integer("tv_id"),
    expira_em: timestamp("expira_em", { mode: "string" }).notNull(),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
  },
  (t) => [unique("midia_pareamentos_codigo_unico").on(t.codigo)]
);

/*
 * Web Push: aparelhos (celular/PC) que ativaram as notificacoes de pedido novo no Gestor de pedidos.
 * Uma linha por inscricao do navegador (endpoint unico). No iPhone so funciona com o site adicionado
 * a Tela de Inicio (PWA, iOS 16.4+). Inscricoes que o servico de push responde 404/410 sao apagadas.
 */
export const pushInscricoes = pgTable(
  "push_inscricoes",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    loja_id: integer("loja_id").notNull(),
    admin_id: integer("admin_id").notNull(),
    endpoint: text("endpoint").notNull(),
    p256dh: varchar("p256dh", { length: 255 }).notNull(),
    auth: varchar("auth", { length: 255 }).notNull(),
    user_agent: varchar("user_agent", { length: 255 }),
    criado_em: timestamp("criado_em", { mode: "string" }).notNull().defaultNow(),
    ultimo_envio_em: timestamp("ultimo_envio_em", { mode: "string" }),
  },
  (t) => [uniqueIndex("push_inscricoes_endpoint_unq").on(t.endpoint), index("push_inscricoes_idx_loja").on(t.loja_id)]
);

/*
 * Limite de tentativas (login, reset de senha, cadastro, rotas publicas do cardapio). Uma linha
 * por chave ("login:ip:1.2.3.4", "login:email:x@y.com"...): contador dentro de uma janela de tempo.
 * Ver lib/limiteTentativas.ts. Linhas velhas sao apagadas sozinhas de tempos em tempos.
 */
export const limitesTentativas = pgTable(
  "limites_tentativas",
  {
    chave: varchar("chave", { length: 255 }).notNull().primaryKey(),
    tentativas: integer("tentativas").notNull().default(0),
    janela_inicio: timestamp("janela_inicio", { withTimezone: true, mode: "string" }).notNull().defaultNow(),
  },
  (t) => [index("limites_tentativas_janela_idx").on(t.janela_inicio)]
);

/*
 * Tabela IBPT ("De Olho no Imposto"): aliquotas aproximadas de tributos por NCM e UF,
 * usadas no valor aproximado de tributos da NFC-e (Lei 12.741/2012 - vTotTrib). Global
 * (nao e por loja): o superadmin importa o CSV de cada UF a cada semestre e a importacao
 * substitui a tabela inteira daquela UF. So o tipo 0 (NCM) e guardado.
 */
export const ibptAliquotas = pgTable(
  "ibpt_aliquotas",
  {
    id: integer("id").generatedByDefaultAsIdentity().notNull().primaryKey(),
    uf: varchar("uf", { length: 2 }).notNull(),
    ncm: varchar("ncm", { length: 8 }).notNull(),
    ex: varchar("ex", { length: 3 }).notNull().default(""),
    nacional_federal: numeric("nacional_federal", { precision: 7, scale: 2, mode: "number" }).notNull().default(0),
    importados_federal: numeric("importados_federal", { precision: 7, scale: 2, mode: "number" }).notNull().default(0),
    estadual: numeric("estadual", { precision: 7, scale: 2, mode: "number" }).notNull().default(0),
    municipal: numeric("municipal", { precision: 7, scale: 2, mode: "number" }).notNull().default(0),
    vigencia_inicio: date("vigencia_inicio", { mode: "string" }),
    vigencia_fim: date("vigencia_fim", { mode: "string" }),
    versao: varchar("versao", { length: 20 }),
    chave: varchar("chave", { length: 20 }),
    fonte: varchar("fonte", { length: 60 }),
  },
  (t) => [uniqueIndex("ibpt_aliquotas_uf_ncm_ex").on(t.uf, t.ncm, t.ex)]
);
