import "server-only";
import type { ProdutoFiscalExtra } from "@/lib/produtoFiscal";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { produtos, categorias, estoque, estoqueGrupoMembros, produtoVariacoes, produtoOpcoesGrupos, produtoOpcoesItens, configuracoes } from "@/db/schema";
import { storageSaveBase64, storageDelete } from "@/db/queries/storage";
import { sincronizarEstoqueProdutoComVariacoes } from "@/db/queries/variacaoEstoque";
import { dataLoja } from "@/db/queries/tempo";

/*
 * Equivalente de admin/api/v1/produtos.php (GET/POST/PATCH/DELETE): CRUD do
 * catalogo administrativo (produto, variacoes, extras, complementos).
 * Fora do escopo (igual ao PHP original): combos, vinculo de estoque entre
 * produtos (esse ultimo ja portado em estoqueVinculo.ts para o fluxo de
 * pedido/PDV, mas a TELA de vinculo em si nao).
 */

async function bumpCatalogoVersao(lojaId: number): Promise<void> {
  const valor = String(Date.now() / 1000);
  await db
    .insert(configuracoes)
    .values({ loja_id: lojaId, chave: "catalogo_versao", valor })
    .onConflictDoUpdate({ target: [configuracoes.loja_id, configuracoes.chave], set: { valor } });
}

export type ProdutoAdmin = {
  id: number;
  nome: string | null;
  codigo: string | null;
  ncm: string | null;
  cfop: string | null;
  icmsSituacaoTributaria: string | null;
  fiscal: ProdutoFiscalExtra;
  precoBase: number | null;
  preco: number;
  ativo: boolean | null;
  categoriaId: number | null;
  categoria: string | null;
  estoqueQuantidade: number;
  precoPromocional: number | null;
  precoCusto: number | null;
  promoDesativado: boolean;
  imagem: string | null;
  descricao: string | null;
  apenasAgendamento: boolean;
  disponivelOrcamento: boolean;
  quantidadeMinima: number;
  pontosGanho: number;
  pontosCusto: number;
  disponivelCatalogo: boolean;
  disponivelMesa: boolean;
  diasSemana: unknown[];
  horarioIni: string | null;
  horarioFim: string | null;
  dataFabricacao: string | null;
  dataValidade: string | null;
  temVariacoes: boolean;
  destaque: boolean;
};

/** Promocao com prazo (promo_dias, definido na tela de Promocoes) ja vencido hoje. */
function promoExpiradaSql(hoje: string) {
  return sql`(${produtos.promo_dias} is not null and ${produtos.promo_inicio} is not null and ${produtos.promo_inicio} + ${produtos.promo_dias} <= ${hoje}::date)`;
}

export async function listarProdutosAdmin(lojaId: number): Promise<ProdutoAdmin[]> {
  const expirada = promoExpiradaSql((await dataLoja(lojaId)));
  // promocao vencida aparece como desativada no form, igual a loja (catalogo.ts)
  const promoDesativadoExpr = sql<boolean>`(${produtos.promo_desativado} or ${expirada})`;
  const precoExpr = sql<number>`case when not ${promoDesativadoExpr} and ${produtos.preco_promocional} is not null and ${produtos.preco_promocional} > 0 then ${produtos.preco_promocional} else ${produtos.preco} end`;

  const linhas = await db
    .select({
      id: produtos.id,
      nome: produtos.nome,
      codigo: produtos.codigo,
      ncm: produtos.ncm,
      cfop: produtos.cfop,
      icmsSituacaoTributaria: produtos.icms_situacao_tributaria,
      fCest: produtos.cest,
      fOrigem: produtos.origem_mercadoria,
      fIcmsAliquota: produtos.icms_aliquota,
      fIcmsReducaoBase: produtos.icms_reducao_base,
      fPisCst: produtos.pis_cst,
      fPisAliquota: produtos.pis_aliquota,
      fCofinsCst: produtos.cofins_cst,
      fCofinsAliquota: produtos.cofins_aliquota,
      precoBase: produtos.preco,
      preco: precoExpr,
      ativo: produtos.ativo,
      categoriaId: produtos.categoria_id,
      categoria: categorias.nome,
      estoqueQuantidade: sql<number>`coalesce(${estoque.quantidade}, 0)`,
      precoPromocional: produtos.preco_promocional,
      precoCusto: produtos.preco_custo,
      promoDesativado: promoDesativadoExpr,
      imagem: produtos.imagem,
      descricao: produtos.descricao,
      apenasAgendamento: produtos.apenas_agendamento,
      disponivelOrcamento: produtos.disponivel_orcamento,
      quantidadeMinima: produtos.quantidade_minima,
      pontosGanho: produtos.pontos_ganho,
      pontosCusto: produtos.pontos_custo,
      disponivelCatalogo: produtos.disponivel_catalogo,
      disponivelMesa: produtos.disponivel_mesa,
      diasSemana: produtos.dias_semana,
      horarioIni: produtos.horario_ini,
      horarioFim: produtos.horario_fim,
      dataFabricacao: produtos.data_fabricacao,
      dataValidade: produtos.data_validade,
      temVariacoes: produtos.tem_variacoes,
      destaque: produtos.destaque,
    })
    .from(produtos)
    .leftJoin(categorias, and(eq(categorias.id, produtos.categoria_id), eq(categorias.loja_id, produtos.loja_id)))
    .leftJoin(estoque, and(eq(estoque.produto_id, produtos.id), eq(estoque.loja_id, produtos.loja_id)))
    .where(eq(produtos.loja_id, lojaId))
    .orderBy(sql`${categorias.ordem} is null`, categorias.ordem, categorias.nome, sql`${produtos.ordem} is null`, produtos.ordem, produtos.nome);

  return linhas.map((l) => {
    let diasSemana: unknown[] = [];
    if (l.diasSemana) {
      try {
        const decoded = JSON.parse(l.diasSemana);
        diasSemana = Array.isArray(decoded) ? decoded : [];
      } catch {
        diasSemana = [];
      }
    }
    const { fCest, fOrigem, fIcmsAliquota, fIcmsReducaoBase, fPisCst, fPisAliquota, fCofinsCst, fCofinsAliquota, ...resto } = l;
    const fiscal: ProdutoFiscalExtra = {
      cest: fCest,
      origem: fOrigem,
      icmsAliquota: fIcmsAliquota,
      icmsReducaoBase: fIcmsReducaoBase,
      pisCst: fPisCst,
      pisAliquota: fPisAliquota,
      cofinsCst: fCofinsCst,
      cofinsAliquota: fCofinsAliquota,
    };
    return { ...resto, fiscal, preco: Number(l.preco), diasSemana };
  });
}

export async function alterarAtivoDestaque(lojaId: number, id: number, ativo?: boolean, destaque?: boolean): Promise<{ ok: true } | { ok: false; msg: string }> {
  if (id <= 0) return { ok: false, msg: "Dados invalidos." };
  const set: Partial<typeof produtos.$inferInsert> = {};
  if (ativo !== undefined) set.ativo = ativo;
  if (destaque !== undefined) set.destaque = destaque;
  if (Object.keys(set).length === 0) return { ok: false, msg: "Dados invalidos." };

  await db.update(produtos).set(set).where(and(eq(produtos.id, id), eq(produtos.loja_id, lojaId)));
  await bumpCatalogoVersao(lojaId);
  return { ok: true };
}

export async function excluirProduto(lojaId: number, id: number): Promise<{ ok: true } | { ok: false; msg: string }> {
  if (id <= 0) return { ok: false, msg: "ID invalido." };
  const linhas = await db.select({ imagem: produtos.imagem }).from(produtos).where(and(eq(produtos.id, id), eq(produtos.loja_id, lojaId))).limit(1);
  // Sem FK entre estoque_grupo_membros e produtos: sem essa limpeza, o produto excluido fica "preso"
  // como membro do grupo de estoque vinculado e quebra a venda de qualquer outro membro do grupo.
  await db.delete(estoqueGrupoMembros).where(and(eq(estoqueGrupoMembros.produto_id, id), eq(estoqueGrupoMembros.loja_id, lojaId)));
  await db.delete(produtos).where(and(eq(produtos.id, id), eq(produtos.loja_id, lojaId)));
  await storageDelete(linhas[0]?.imagem ?? null);
  await bumpCatalogoVersao(lojaId);
  return { ok: true };
}

/* estoque/estoqueInicial: saldo da variacao e o que o form carregou — so grava o saldo quando o
   usuario mudou, pra nao desfazer uma venda que aconteceu com o modal aberto. */
export type VariacaoInput = { id?: number; tamanho?: string; cor?: string; preco?: number; estoque?: number; estoqueInicial?: number };
export type OpcaoItemInput = { nome?: string; preco?: number };
export type GrupoOpcoesInput = { titulo?: string; tipoSelecao?: "unica" | "multipla"; obrigatorio?: boolean; maxSelecao?: number; itens?: OpcaoItemInput[] };

/* Atualiza no lugar (mantem o id das variacoes existentes): pedido_item_opcoes guarda o id da
   variacao vendida, e o cancelamento usa esse id pra devolver o estoque dela. */
async function salvarVariacoes(produtoId: number, lojaId: number, variacoes: VariacaoInput[], controlaEstoque: boolean): Promise<void> {
  const existentes = await db
    .select({ id: produtoVariacoes.id })
    .from(produtoVariacoes)
    .where(and(eq(produtoVariacoes.produto_id, produtoId), eq(produtoVariacoes.loja_id, lojaId)));
  const idsExistentes = new Set(existentes.map((v) => v.id));
  const mantidos: number[] = [];

  let ordem = 1;
  for (const v of variacoes) {
    const tamanho = (v.tamanho ?? "").trim();
    const cor = (v.cor ?? "").trim();
    const preco = Number(v.preco ?? 0);
    if (tamanho === "" && cor === "" && preco <= 0) continue;
    const estoqueNovo = Math.max(0, Math.floor(Number(v.estoque ?? 0)) || 0);

    if (v.id && idsExistentes.has(v.id)) {
      const set: Partial<typeof produtoVariacoes.$inferInsert> = { tamanho, cor, preco, ordem };
      if (controlaEstoque && v.estoque !== undefined && estoqueNovo !== v.estoqueInicial) set.estoque_quantidade = estoqueNovo;
      await db.update(produtoVariacoes).set(set).where(and(eq(produtoVariacoes.id, v.id), eq(produtoVariacoes.loja_id, lojaId)));
      mantidos.push(v.id);
    } else {
      await db.insert(produtoVariacoes).values({ produto_id: produtoId, tamanho, cor, preco, ordem, loja_id: lojaId, estoque_quantidade: controlaEstoque ? estoqueNovo : 0 });
    }
    ordem++;
  }

  const removidos = [...idsExistentes].filter((id) => !mantidos.includes(id));
  if (removidos.length > 0) {
    await db.delete(produtoVariacoes).where(and(inArray(produtoVariacoes.id, removidos), eq(produtoVariacoes.loja_id, lojaId)));
  }

  if (controlaEstoque) await sincronizarEstoqueProdutoComVariacoes(db, produtoId, lojaId);
}

/* Grupos de opcoes configuraveis (ex.: "Escolha seu extra", "Coberturas") — substitui os antigos
   produto_extras/produto_complementos_itens por uma lista de N grupos com titulo/selecao/obrigatorio proprios. */
async function salvarGruposOpcoes(produtoId: number, lojaId: number, grupos: GrupoOpcoesInput[]): Promise<void> {
  await db.delete(produtoOpcoesGrupos).where(and(eq(produtoOpcoesGrupos.produto_id, produtoId), eq(produtoOpcoesGrupos.loja_id, lojaId)));
  let ordemGrupo = 1;
  for (const g of grupos) {
    const titulo = (g.titulo ?? "").trim();
    const itensValidos = (g.itens ?? []).filter((it) => (it.nome ?? "").trim() !== "" || Number(it.preco ?? 0) > 0);
    if (titulo === "" || itensValidos.length === 0) continue;

    const [grupoInserido] = await db
      .insert(produtoOpcoesGrupos)
      .values({
        produto_id: produtoId,
        titulo,
        tipo_selecao: g.tipoSelecao === "multipla" ? "multipla" : "unica",
        obrigatorio: Boolean(g.obrigatorio),
        max_selecao: Math.max(0, Number(g.maxSelecao ?? 0)),
        ordem: ordemGrupo,
        loja_id: lojaId,
      })
      .returning({ id: produtoOpcoesGrupos.id });

    let ordemItem = 1;
    for (const it of itensValidos) {
      await db.insert(produtoOpcoesItens).values({
        grupo_id: grupoInserido.id,
        nome: (it.nome ?? "").trim(),
        preco: Number(it.preco ?? 0),
        ordem: ordemItem,
        loja_id: lojaId,
      });
      ordemItem++;
    }
    ordemGrupo++;
  }
}

export type SalvarProdutoInput = {
  id?: number;
  nome: string;
  codigo?: string;
  ncm?: string;
  cfop?: string;
  icmsSituacaoTributaria?: string;
  /** Campos fiscais do emissor proprio (ja normalizados). undefined = nao mexe. */
  fiscal?: ProdutoFiscalExtra;
  preco: number;
  categoriaId?: number | null;
  descricao?: string;
  precoPromocional?: number | null;
  /** undefined = nao mexe; null = limpa. */
  precoCusto?: number | null;
  promoDesativado?: boolean;
  ativo?: boolean;
  imagemBase64?: string;
  imagemRemover?: boolean;
  apenasAgendamento?: boolean;
  disponivelOrcamento?: boolean;
  quantidadeMinima?: number;
  pontosGanho?: number;
  pontosCusto?: number;
  disponivelCatalogo?: boolean;
  disponivelMesa?: boolean;
  diasSemana?: unknown[];
  horarioIni?: string;
  horarioFim?: string;
  dataFabricacao?: string;
  dataValidade?: string;
  temVariacoes?: boolean;
  variacoesTitulo?: string;
  variacoesObrigatorio?: boolean;
  variacoes?: VariacaoInput[];
  variacoesEstoque?: boolean;
  gruposOpcoes?: GrupoOpcoesInput[];
};

export type SalvarProdutoResultado = { ok: true; action: "insert" | "update"; id: number; imagem: string | null } | { ok: false; msg: string };

export async function salvarProduto(lojaId: number, input: SalvarProdutoInput): Promise<SalvarProdutoResultado> {
  const nome = input.nome.trim();
  const preco = Number(input.preco ?? 0);
  if (!nome) return { ok: false, msg: "Informe o nome do produto." };
  /* R$ 0,00 e permitido (ex.: pizza meio a meio cobrada so pelos sabores nos complementos). */
  if (!Number.isFinite(preco) || preco < 0) return { ok: false, msg: "Informe um preco valido." };

  const categoriaId = input.categoriaId && input.categoriaId > 0 ? input.categoriaId : null;
  const codigo = (input.codigo ?? "").trim() || null;
  const ncm = (input.ncm ?? "").replace(/\D/g, "").slice(0, 8) || null;
  const cfop = (input.cfop ?? "").replace(/\D/g, "").slice(0, 4) || null;
  const icmsSituacaoTributaria = (input.icmsSituacaoTributaria ?? "").replace(/\D/g, "").slice(0, 3) || null;
  const descricao = (input.descricao ?? "").trim() || null;
  const precoPromocional = input.precoPromocional !== undefined && input.precoPromocional !== null ? Number(input.precoPromocional) : null;
  const diasSemanaJson = input.diasSemana && input.diasSemana.length > 0 ? JSON.stringify(input.diasSemana) : null;
  const temVariacoes = Boolean(input.temVariacoes);
  const variacoesArr = input.variacoes ?? [];
  const variacoesEstoque = temVariacoes && Boolean(input.variacoesEstoque);
  const gruposOpcoesArr = input.gruposOpcoes ?? [];

  const campos = {
    nome,
    codigo,
    ncm,
    cfop,
    icms_situacao_tributaria: icmsSituacaoTributaria,
    ...(input.fiscal
      ? {
          cest: input.fiscal.cest,
          origem_mercadoria: input.fiscal.origem,
          icms_aliquota: input.fiscal.icmsAliquota,
          icms_reducao_base: input.fiscal.icmsReducaoBase,
          pis_cst: input.fiscal.pisCst,
          pis_aliquota: input.fiscal.pisAliquota,
          cofins_cst: input.fiscal.cofinsCst,
          cofins_aliquota: input.fiscal.cofinsAliquota,
        }
      : {}),
    preco,
    categoria_id: categoriaId,
    ativo: Boolean(input.ativo),
    descricao,
    preco_promocional: precoPromocional,
    ...(input.precoCusto !== undefined ? { preco_custo: input.precoCusto } : {}),
    promo_desativado: Boolean(input.promoDesativado),
    /* promo_dias/promo_inicio pertencem a tela de Promocoes: este form nao
       mexe neles (antes zerava, e a promocao com prazo virava permanente).
       Reativar uma promocao desativada/vencida por aqui reinicia o prazo
       (promo_inicio = hoje) — ver o update abaixo. */
    apenas_agendamento: Boolean(input.apenasAgendamento),
    disponivel_orcamento: Boolean(input.disponivelOrcamento),
    quantidade_minima: Math.max(0, Number(input.quantidadeMinima ?? 0)),
    pontos_ganho: Math.max(0, Number(input.pontosGanho ?? 0)),
    pontos_custo: Math.max(0, Number(input.pontosCusto ?? 0)),
    disponivel_catalogo: Boolean(input.disponivelCatalogo),
    disponivel_mesa: Boolean(input.disponivelMesa),
    dias_semana: diasSemanaJson,
    horario_ini: input.horarioIni?.trim() || null,
    horario_fim: input.horarioFim?.trim() || null,
    data_fabricacao: input.dataFabricacao?.trim() || null,
    data_validade: input.dataValidade?.trim() || null,
    tem_variacoes: temVariacoes,
    variacoes_titulo: input.variacoesTitulo?.trim() || null,
    variacoes_obrigatorio: input.variacoesObrigatorio !== undefined ? Boolean(input.variacoesObrigatorio) : true,
    variacoes_estoque: variacoesEstoque,
  };

  if (input.id && input.id > 0) {
    const idInt = input.id;
    const hoje = (await dataLoja(lojaId));
    const atual = await db
      .select({ imagem: produtos.imagem, promoDesativado: produtos.promo_desativado, promoInicio: produtos.promo_inicio, promoExpirada: sql<boolean>`${promoExpiradaSql(hoje)}` })
      .from(produtos)
      .where(and(eq(produtos.id, idInt), eq(produtos.loja_id, lojaId)))
      .limit(1);
    let imagemAtual = atual[0]?.imagem ?? null;

    const set: Record<string, unknown> = { ...campos };
    const promoLigada = !campos.promo_desativado && (precoPromocional ?? 0) > 0;
    if (promoLigada && atual[0] && (atual[0].promoDesativado || atual[0].promoExpirada || !atual[0].promoInicio)) {
      set.promo_inicio = hoje;
    }
    if (input.imagemRemover) {
      await storageDelete(imagemAtual);
      set.imagem = null;
      imagemAtual = null;
    } else if (input.imagemBase64) {
      const novaImagem = await storageSaveBase64(input.imagemBase64, "produtos", "produto", lojaId);
      if (!novaImagem) return { ok: false, msg: "Imagem invalida." };
      await storageDelete(imagemAtual);
      set.imagem = novaImagem;
      imagemAtual = novaImagem;
    }

    await db.update(produtos).set(set).where(and(eq(produtos.id, idInt), eq(produtos.loja_id, lojaId)));

    await salvarVariacoes(idInt, lojaId, temVariacoes ? variacoesArr : [], variacoesEstoque);
    await salvarGruposOpcoes(idInt, lojaId, gruposOpcoesArr);

    await bumpCatalogoVersao(lojaId);
    return { ok: true, action: "update", id: idInt, imagem: imagemAtual };
  }

  const [{ novaOrdem }] = categoriaId === null
    ? await db.select({ novaOrdem: sql<number>`coalesce(max(${produtos.ordem}), 0) + 1` }).from(produtos).where(and(sql`${produtos.categoria_id} is null`, eq(produtos.loja_id, lojaId)))
    : await db.select({ novaOrdem: sql<number>`coalesce(max(${produtos.ordem}), 0) + 1` }).from(produtos).where(and(eq(produtos.categoria_id, categoriaId), eq(produtos.loja_id, lojaId)));

  let imagemSalva: string | null = null;
  if (input.imagemBase64) {
    imagemSalva = await storageSaveBase64(input.imagemBase64, "produtos", "produto", lojaId);
    if (!imagemSalva) return { ok: false, msg: "Imagem invalida." };
  }

  const [inserido] = await db
    .insert(produtos)
    .values({ ...campos, loja_id: lojaId, ordem: novaOrdem, imagem: imagemSalva })
    .returning({ id: produtos.id });

  await salvarVariacoes(inserido.id, lojaId, temVariacoes ? variacoesArr : [], variacoesEstoque);
  await salvarGruposOpcoes(inserido.id, lojaId, gruposOpcoesArr);

  await bumpCatalogoVersao(lojaId);
  return { ok: true, action: "insert", id: inserido.id, imagem: imagemSalva };
}

/* Equivalente de admin/api/v1/produto_duplicar.php: clona produto + variacoes + grupos de opcoes
   (com itens) com "(Copia)" no nome. */
export async function duplicarProduto(lojaId: number, produtoId: number): Promise<{ ok: true; id: number } | { ok: false; msg: string }> {
  if (produtoId <= 0) return { ok: false, msg: "ID invalido." };

  const linhas = await db.select().from(produtos).where(and(eq(produtos.id, produtoId), eq(produtos.loja_id, lojaId))).limit(1);
  const original = linhas[0];
  if (!original) return { ok: false, msg: "Produto nao encontrado." };

  /* produtos nao tem coluna criado_em/atualizado_em nesta instalacao — so `id` precisa ser omitido. */
  const resto = { ...original };
  delete (resto as { id?: number }).id;
  const [copia] = await db.insert(produtos).values({ ...resto, nome: `${original.nome} (Cópia)` }).returning({ id: produtos.id });

  const variacoesOriginais = await db.select().from(produtoVariacoes).where(and(eq(produtoVariacoes.produto_id, produtoId), eq(produtoVariacoes.loja_id, lojaId)));
  for (const v of variacoesOriginais) {
    const vResto = { ...v };
    delete (vResto as { id?: number }).id;
    /* A copia nasce sem estoque (o estoque do produto tambem nao e copiado). */
    await db.insert(produtoVariacoes).values({ ...vResto, produto_id: copia.id, estoque_quantidade: 0 });
  }

  const gruposOriginais = await db.select().from(produtoOpcoesGrupos).where(and(eq(produtoOpcoesGrupos.produto_id, produtoId), eq(produtoOpcoesGrupos.loja_id, lojaId)));
  for (const g of gruposOriginais) {
    const itensOriginais = await db.select().from(produtoOpcoesItens).where(and(eq(produtoOpcoesItens.grupo_id, g.id), eq(produtoOpcoesItens.loja_id, lojaId)));
    const gResto = { ...g };
    delete (gResto as { id?: number }).id;
    const [grupoCopia] = await db.insert(produtoOpcoesGrupos).values({ ...gResto, produto_id: copia.id }).returning({ id: produtoOpcoesGrupos.id });
    for (const it of itensOriginais) {
      const itResto = { ...it };
      delete (itResto as { id?: number }).id;
      await db.insert(produtoOpcoesItens).values({ ...itResto, grupo_id: grupoCopia.id });
    }
  }

  await bumpCatalogoVersao(lojaId);
  return { ok: true, id: copia.id };
}

export type VariacaoDetalhe = { id: number; tamanho: string | null; cor: string | null; preco: number; estoque: number };
export type OpcaoItemDetalhe = { id: number; nome: string; preco: number };
export type GrupoOpcoesDetalhe = { id: number; titulo: string; tipoSelecao: "unica" | "multipla"; obrigatorio: boolean; maxSelecao: number; itens: OpcaoItemDetalhe[] };

/* Equivalente de admin/api/v1/produto_variacoes_detalhe.php. */
export async function detalheVariacoesProduto(
  lojaId: number,
  produtoId: number
): Promise<
  | { ok: false; msg: string }
  | {
      ok: true;
      variacoes: VariacaoDetalhe[];
      variacoesTitulo: string | null;
      variacoesObrigatorio: boolean;
      variacoesEstoque: boolean;
      gruposOpcoes: GrupoOpcoesDetalhe[];
    }
> {
  if (produtoId <= 0) return { ok: false, msg: "Produto invalido." };
  const existe = await db
    .select({ id: produtos.id, variacoesTitulo: produtos.variacoes_titulo, variacoesObrigatorio: produtos.variacoes_obrigatorio, variacoesEstoque: produtos.variacoes_estoque })
    .from(produtos)
    .where(and(eq(produtos.id, produtoId), eq(produtos.loja_id, lojaId)))
    .limit(1);
  if (existe.length === 0) return { ok: false, msg: "Produto nao encontrado." };

  const variacoes = await db
    .select({ id: produtoVariacoes.id, tamanho: produtoVariacoes.tamanho, cor: produtoVariacoes.cor, preco: produtoVariacoes.preco, estoque: produtoVariacoes.estoque_quantidade })
    .from(produtoVariacoes)
    .where(and(eq(produtoVariacoes.produto_id, produtoId), eq(produtoVariacoes.loja_id, lojaId)))
    .orderBy(produtoVariacoes.ordem, produtoVariacoes.id);

  const grupos = await db
    .select({
      id: produtoOpcoesGrupos.id,
      titulo: produtoOpcoesGrupos.titulo,
      tipoSelecao: produtoOpcoesGrupos.tipo_selecao,
      obrigatorio: produtoOpcoesGrupos.obrigatorio,
      maxSelecao: produtoOpcoesGrupos.max_selecao,
    })
    .from(produtoOpcoesGrupos)
    .where(and(eq(produtoOpcoesGrupos.produto_id, produtoId), eq(produtoOpcoesGrupos.loja_id, lojaId)))
    .orderBy(produtoOpcoesGrupos.ordem, produtoOpcoesGrupos.id);

  const itens = grupos.length
    ? await db
        .select({ id: produtoOpcoesItens.id, grupoId: produtoOpcoesItens.grupo_id, nome: produtoOpcoesItens.nome, preco: produtoOpcoesItens.preco })
        .from(produtoOpcoesItens)
        .where(and(inArray(produtoOpcoesItens.grupo_id, grupos.map((g) => g.id)), eq(produtoOpcoesItens.loja_id, lojaId)))
        .orderBy(produtoOpcoesItens.ordem, produtoOpcoesItens.id)
    : [];

  const gruposOpcoes: GrupoOpcoesDetalhe[] = grupos.map((g) => ({
    id: g.id,
    titulo: g.titulo,
    tipoSelecao: g.tipoSelecao,
    obrigatorio: g.obrigatorio,
    maxSelecao: g.maxSelecao,
    itens: itens.filter((it) => it.grupoId === g.id).map((it) => ({ id: it.id, nome: it.nome, preco: it.preco })),
  }));

  return { ok: true, variacoes, variacoesTitulo: existe[0].variacoesTitulo, variacoesObrigatorio: existe[0].variacoesObrigatorio, variacoesEstoque: existe[0].variacoesEstoque, gruposOpcoes };
}

export type ProdutoValidadeAviso = { id: number; nome: string | null; dataValidade: string; diasRestantes: number; vencido: boolean };

/* Equivalente de admin/api/v1/produtos_validade_check.php: produtos ativos vencendo em ate 2 dias (ou ja vencidos). */
export async function produtosValidadeCheck(lojaId: number): Promise<ProdutoValidadeAviso[]> {
  const DIAS_AVISO = 2;
  const diasRestantesExpr = sql<string>`(${produtos.data_validade}::date - ${await dataLoja(lojaId)}::date)`;

  const linhas = await db
    .select({ id: produtos.id, nome: produtos.nome, dataValidade: produtos.data_validade, diasRestantes: diasRestantesExpr })
    .from(produtos)
    .where(and(eq(produtos.loja_id, lojaId), eq(produtos.ativo, true), sql`${produtos.data_validade} is not null`, sql`${diasRestantesExpr} <= ${DIAS_AVISO}`))
    .orderBy(produtos.data_validade);

  return linhas.map((l) => {
    const diasRestantes = Number(l.diasRestantes);
    return { id: l.id, nome: l.nome, dataValidade: l.dataValidade as string, diasRestantes, vencido: diasRestantes < 0 };
  });
}
