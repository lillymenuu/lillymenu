import "server-only";
import { and, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import type { NotaRelatorio, TributosNota } from "@/lib/nfceRelatorio";
import { db } from "@/db";
import { configuracoes, dadosFiscaisLoja, certificadosFiscais, lojas, notasFiscais, pedidos, pedidoPagamentos } from "@/db/schema";
import { getConfig, getConfigs } from "@/db/queries/config";
import { itensFiscaisDoPedido } from "@/db/queries/nfceItens";
import { dataNoFuso, fusoLoja, timestampLoja } from "@/db/queries/tempo";
import {
  pnCadastrarCertificado,
  pnCadastrarEmpresa,
  pnAtualizarEmpresa,
  pnEmitirNfce,
  pnConsultarResumoNfce,
  pnCancelarNfce,
  type EnderecoFiscal,
} from "@/db/queries/plugnotas";
import { fnCriarEmpresa, fnAtualizarEmpresa, fnEmitirNfce, fnConsultarNfce, fnCancelarNfce, type EnderecoFiscalFn, type DadosEmpresaFocusNfe } from "@/db/queries/focusnfe";
import { ativarEmissorProprio, atualizarNfceProprio, cancelarNfceProprio, emitirNfceProprio, salvarCertificadoProprio } from "@/db/queries/nfceProprio";

/*
 * Orquestra o modulo NFCe: cadastro fiscal da loja, upload de certificado,
 * emissao a partir de um pedido e atualizacao de status. Provedores:
 *  - PlugNotas e Focus NFe: escolhidos por uma configuracao GLOBAL
 *    (nfce_provedor_ativo — ver getProvedorNfceAtivo). Clientes HTTP em
 *    db/queries/plugnotas.ts e db/queries/focusnfe.ts.
 *  - Emissor proprio (direto na SEFAZ, db/queries/nfceProprio.ts): ativado POR
 *    LOJA (config "nfce_provedor" = "proprio"), porque so atende algumas UFs.
 *    A loja com ele ativo ignora o provedor global (getProvedorNfceLoja).
 * Cada nota guarda o provedor que a emitiu (notas_fiscais.provedor): consulta e
 * cancelamento vao sempre pro mesmo, mesmo que a loja troque depois.
 */

const CHAVE_POR_MEIO_PAGAMENTO: Record<string, string> = {
  dinheiro: "01",
  pix: "17",
  credito: "03",
  debito: "04",
  fiado: "99",
  cashback: "19",
};

export type ProvedorNfce = "plugnotas" | "focusnfe";
export type ProvedorNfceLoja = ProvedorNfce | "proprio";

export async function getProvedorNfceAtivo(): Promise<ProvedorNfce> {
  const valor = await getConfig(0, "nfce_provedor_ativo", "plugnotas");
  return valor === "focusnfe" ? "focusnfe" : "plugnotas";
}

export async function salvarProvedorNfceAtivo(provedor: ProvedorNfce): Promise<void> {
  await db
    .insert(configuracoes)
    .values({ loja_id: 0, chave: "nfce_provedor_ativo", valor: provedor })
    .onConflictDoUpdate({ target: [configuracoes.loja_id, configuracoes.chave], set: { valor: provedor } });
}

/** Provedor efetivo da loja: emissor proprio se ativado pra ela, senao o global. */
export async function getProvedorNfceLoja(lojaId: number): Promise<ProvedorNfceLoja> {
  const [porLoja, global] = await Promise.all([getConfig(lojaId, "nfce_provedor", ""), getProvedorNfceAtivo()]);
  return porLoja === "proprio" ? "proprio" : global;
}

export async function salvarEmissorProprioLoja(lojaId: number, ativo: boolean): Promise<void> {
  const valor = ativo ? "proprio" : "";
  await db
    .insert(configuracoes)
    .values({ loja_id: lojaId, chave: "nfce_provedor", valor })
    .onConflictDoUpdate({ target: [configuracoes.loja_id, configuracoes.chave], set: { valor } });
  // Os dados fiscais continuam, mas o cadastro precisa ser refeito no provedor novo.
  await db.update(dadosFiscaisLoja).set({ status: "pendente", erro_mensagem: null }).where(eq(dadosFiscaisLoja.loja_id, lojaId));
}

export type LojaEmissorProprio = {
  id: number;
  nome: string;
  uf: string;
  ativo: boolean;
  statusFiscal: DadosFiscaisLoja["status"] | null;
  /** Dados fiscais em producao (o teste de SEFAZ fora so vale em homologacao). */
  producao: boolean;
  /** Teste "simular SEFAZ fora do ar" ligado (config nfce_simular_sefaz_fora). */
  simularSefazFora: boolean;
};

/** Lojas que podem usar o emissor proprio (UF atendida) e as que ja usam (mesmo fora da UF), pro painel superadmin. */
export async function listarLojasEmissorProprio(ufsSuportadas: string[]): Promise<LojaEmissorProprio[]> {
  const [listaLojas, cfgs, fiscais] = await Promise.all([
    db.select({ id: lojas.id, nome: lojas.nome }).from(lojas),
    db.select({ lojaId: configuracoes.loja_id, chave: configuracoes.chave, valor: configuracoes.valor }).from(configuracoes).where(inArray(configuracoes.chave, ["loja_estado", "nfce_provedor", "nfce_simular_sefaz_fora"])),
    db.select({ lojaId: dadosFiscaisLoja.loja_id, status: dadosFiscaisLoja.status, producao: dadosFiscaisLoja.ambiente_producao }).from(dadosFiscaisLoja),
  ]);
  const uf = new Map<number, string>();
  const proprio = new Set<number>();
  const simulando = new Set<number>();
  for (const c of cfgs) {
    if (c.chave === "nfce_simular_sefaz_fora" && c.valor === "1") simulando.add(c.lojaId);
    if (c.chave === "loja_estado") uf.set(c.lojaId, String(c.valor ?? "").toUpperCase());
    if (c.chave === "nfce_provedor" && c.valor === "proprio") proprio.add(c.lojaId);
  }
  const statusFiscal = new Map(fiscais.map((f) => [f.lojaId, f.status]));
  const producao = new Set(fiscais.filter((f) => f.producao).map((f) => f.lojaId));
  return listaLojas
    .filter((l) => proprio.has(l.id) || ufsSuportadas.includes(uf.get(l.id) ?? ""))
    .map((l) => ({ id: l.id, nome: l.nome ?? `Loja ${l.id}`, uf: uf.get(l.id) ?? "", ativo: proprio.has(l.id), statusFiscal: statusFiscal.get(l.id) ?? null, producao: producao.has(l.id), simularSefazFora: simulando.has(l.id) }))
    .sort((x, y) => Number(y.ativo) - Number(x.ativo) || x.nome.localeCompare(y.nome));
}

export type DadosFiscaisLoja = typeof dadosFiscaisLoja.$inferSelect;

export async function getDadosFiscaisLoja(lojaId: number): Promise<DadosFiscaisLoja | null> {
  const [linha] = await db.select().from(dadosFiscaisLoja).where(eq(dadosFiscaisLoja.loja_id, lojaId)).limit(1);
  return linha ?? null;
}

export type CertificadoFiscal = typeof certificadosFiscais.$inferSelect;

export async function getCertificadoFiscal(lojaId: number): Promise<CertificadoFiscal | null> {
  const [linha] = await db.select().from(certificadosFiscais).where(eq(certificadosFiscais.loja_id, lojaId)).limit(1);
  return linha ?? null;
}

async function upsertCertificadoFiscalRegistro(lojaId: number, provedor: ProvedorNfce, plugnotasCertificadoId: string | null): Promise<void> {
  const existente = await getCertificadoFiscal(lojaId);
  const patch = { provedor, plugnotas_certificado_id: plugnotasCertificadoId, status: "ativo" as const, atualizado_em: new Date().toISOString() };
  if (existente) {
    await db.update(certificadosFiscais).set(patch).where(eq(certificadosFiscais.loja_id, lojaId));
  } else {
    await db.insert(certificadosFiscais).values({ loja_id: lojaId, ...patch });
  }
}

export type SalvarDadosFiscaisInput = {
  razaoSocial: string;
  inscricaoEstadual?: string;
  inscricaoMunicipal?: string;
  regimeTributario: number;
  regimeTributarioEspecial: number;
  simplesNacional: boolean;
  ambienteProducao: boolean;
  serieNfce: number;
  numeroInicialNfce: number;
  numeracaoAutomatica: boolean;
  idCodigoSegurancaContribuinte?: string;
  codigoSegurancaContribuinte?: string;
};

async function upsertDadosFiscaisLoja(lojaId: number, patch: Partial<typeof dadosFiscaisLoja.$inferInsert>): Promise<void> {
  const existente = await getDadosFiscaisLoja(lojaId);
  if (existente) {
    await db.update(dadosFiscaisLoja).set({ ...patch, atualizado_em: new Date().toISOString() }).where(eq(dadosFiscaisLoja.loja_id, lojaId));
  } else {
    await db.insert(dadosFiscaisLoja).values({ loja_id: lojaId, ...patch });
  }
}

/** Salva os dados fiscais da loja e tenta cadastrar/atualizar a empresa no provedor ativo (exige certificado ja cadastrado). */
export async function salvarDadosFiscaisLoja(lojaId: number, input: SalvarDadosFiscaisInput): Promise<{ ok: true } | { ok: false; erro: string }> {
  await upsertDadosFiscaisLoja(lojaId, {
    razao_social: input.razaoSocial,
    inscricao_estadual: input.inscricaoEstadual,
    inscricao_municipal: input.inscricaoMunicipal,
    regime_tributario: input.regimeTributario,
    regime_tributario_especial: input.regimeTributarioEspecial,
    simples_nacional: input.simplesNacional,
    ambiente_producao: input.ambienteProducao,
    serie_nfce: input.serieNfce,
    numero_inicial_nfce: input.numeroInicialNfce,
    numeracao_automatica: input.numeracaoAutomatica,
    id_codigo_seguranca_contribuinte: input.idCodigoSegurancaContribuinte,
    codigo_seguranca_contribuinte: input.codigoSegurancaContribuinte,
    // Emissor proprio: o campo "Proximo numero" da tela e o contador do ambiente escolhido.
    ...((await getProvedorNfceLoja(lojaId)) === "proprio"
      ? input.ambienteProducao
        ? { proximo_numero_nfce_producao: input.numeroInicialNfce }
        : { proximo_numero_nfce_homologacao: input.numeroInicialNfce }
      : {}),
    status: "pendente",
  });

  return cadastrarEmpresaFiscal(lojaId);
}

/** Envia o certificado digital pro provedor ativo. PlugNotas tem endpoint proprio (gera um id referenciavel); Focus NFe nao — o certificado vai embutido direto no cadastro/atualizacao da empresa. */
export async function salvarCertificadoFiscal(
  lojaId: number,
  arquivo: Buffer,
  nomeArquivo: string,
  senha: string
): Promise<{ ok: true } | { ok: false; erro: string }> {
  const provedor = await getProvedorNfceLoja(lojaId);

  if (provedor === "proprio") {
    const resultado = await salvarCertificadoProprio(lojaId, arquivo, senha);
    if (!resultado.ok) return resultado;
    // Se os dados fiscais ja estavam preenchidos, ja tenta ativar com o certificado novo.
    if (await getDadosFiscaisLoja(lojaId)) await cadastrarEmpresaFiscal(lojaId);
    return { ok: true };
  }

  if (provedor === "focusnfe") {
    const resultado = await cadastrarEmpresaFiscal(lojaId, { certificadoBase64: arquivo.toString("base64"), senhaCertificado: senha });
    if (!resultado.ok) return resultado;
    await upsertCertificadoFiscalRegistro(lojaId, "focusnfe", null);
    return { ok: true };
  }

  const dadosFiscais = await getDadosFiscaisLoja(lojaId);
  const producao = dadosFiscais?.ambiente_producao ?? false;
  const emailNotificacao = await getConfig(lojaId, "loja_email", "");

  const resultado = await pnCadastrarCertificado(arquivo, nomeArquivo, senha, producao, emailNotificacao || undefined);
  if (!resultado.ok) return { ok: false, erro: resultado.erro };

  await upsertCertificadoFiscalRegistro(lojaId, "plugnotas", resultado.dados.id);
  return { ok: true };
}

type CertificadoEmbutido = { certificadoBase64: string; senhaCertificado: string };
type MarcarErro = (erro: string) => Promise<{ ok: false; erro: string }>;

/** Cadastra (ou re-cadastra) a loja como empresa no provedor ativo, usando certificado e dados fiscais ja salvos. `certificadoOverride` so e usado pelo fluxo do Focus NFe (ver salvarCertificadoFiscal). */
export async function cadastrarEmpresaFiscal(lojaId: number, certificadoOverride?: CertificadoEmbutido): Promise<{ ok: true } | { ok: false; erro: string }> {
  const provedor = await getProvedorNfceLoja(lojaId);
  const [dadosFiscais, cfg] = await Promise.all([
    getDadosFiscaisLoja(lojaId),
    getConfigs(lojaId, ["loja_cnpj", "loja_email", "loja_rua", "loja_numero", "loja_bairro", "loja_cidade", "loja_estado", "loja_cep", "loja_codigo_ibge", "nome_loja"]),
  ]);

  if (!dadosFiscais) return { ok: false, erro: "Preencha os dados fiscais da loja antes de cadastrar." };

  const marcarErro: MarcarErro = async (erro) => {
    await upsertDadosFiscaisLoja(lojaId, { status: "erro", erro_mensagem: erro });
    return { ok: false, erro };
  };

  if (!cfg.loja_cnpj) return marcarErro("CNPJ da loja não cadastrado em Configurações.");
  if (!cfg.loja_codigo_ibge) return marcarErro("Código IBGE do município não cadastrado (use o CEP pra preencher automaticamente).");

  if (provedor === "proprio") {
    const resultado = await ativarEmissorProprio(lojaId, dadosFiscais, cfg);
    if (!resultado.ok) return marcarErro(resultado.erro);
    await upsertDadosFiscaisLoja(lojaId, { status: "ativo", erro_mensagem: null });
    return { ok: true };
  }
  if (provedor === "focusnfe") return cadastrarEmpresaFocusNfe(lojaId, dadosFiscais, cfg, certificadoOverride, marcarErro);
  return cadastrarEmpresaPlugNotas(lojaId, dadosFiscais, cfg, marcarErro);
}

async function cadastrarEmpresaPlugNotas(
  lojaId: number,
  dadosFiscais: DadosFiscaisLoja,
  cfg: Record<string, string>,
  marcarErro: MarcarErro
): Promise<{ ok: true } | { ok: false; erro: string }> {
  const certificado = await getCertificadoFiscal(lojaId);
  if (!certificado || !certificado.plugnotas_certificado_id) return marcarErro("Cadastre o certificado digital antes de prosseguir.");

  const endereco: EnderecoFiscal = {
    logradouro: cfg.loja_rua,
    numero: cfg.loja_numero || "S/N",
    bairro: cfg.loja_bairro,
    cep: cfg.loja_cep.replace(/\D/g, ""),
    estado: cfg.loja_estado,
    codigoCidade: cfg.loja_codigo_ibge,
    descricaoCidade: cfg.loja_cidade,
  };

  const dadosEmpresa = {
    cpfCnpj: cfg.loja_cnpj.replace(/\D/g, ""),
    razaoSocial: dadosFiscais.razao_social ?? cfg.nome_loja,
    nomeFantasia: cfg.nome_loja,
    email: cfg.loja_email || "contato@lillymenu.com",
    inscricaoEstadual: dadosFiscais.inscricao_estadual ?? undefined,
    inscricaoMunicipal: dadosFiscais.inscricao_municipal ?? undefined,
    simplesNacional: dadosFiscais.simples_nacional,
    regimeTributario: dadosFiscais.regime_tributario ?? 1,
    regimeTributarioEspecial: dadosFiscais.regime_tributario_especial ?? 0,
    endereco,
    certificadoId: certificado.plugnotas_certificado_id,
    producao: dadosFiscais.ambiente_producao,
    serieNfce: dadosFiscais.serie_nfce,
    numeroInicialNfce: dadosFiscais.numero_inicial_nfce,
    numeracaoAutomatica: dadosFiscais.numeracao_automatica,
    idCodigoSegurancaContribuinte: dadosFiscais.id_codigo_seguranca_contribuinte ?? undefined,
    codigoSegurancaContribuinte: dadosFiscais.codigo_seguranca_contribuinte ?? undefined,
  };

  // Tenta sempre POST primeiro; se o CNPJ ja estiver cadastrado naquele ambiente
  // (sandbox e producao sao cadastros independentes no PlugNotas), cai pra PATCH.
  let resultado = await pnCadastrarEmpresa(dadosEmpresa);
  if (!resultado.ok && resultado.status === 409) resultado = await pnAtualizarEmpresa(dadosEmpresa);
  if (!resultado.ok) return marcarErro(resultado.erro);

  await upsertDadosFiscaisLoja(lojaId, { status: "ativo", plugnotas_empresa_cadastrada: true, erro_mensagem: null });
  return { ok: true };
}

async function cadastrarEmpresaFocusNfe(
  lojaId: number,
  dadosFiscais: DadosFiscaisLoja,
  cfg: Record<string, string>,
  certificadoOverride: CertificadoEmbutido | undefined,
  marcarErro: MarcarErro
): Promise<{ ok: true } | { ok: false; erro: string }> {
  const endereco: EnderecoFiscalFn = {
    logradouro: cfg.loja_rua,
    numero: cfg.loja_numero || "S/N",
    bairro: cfg.loja_bairro,
    cep: cfg.loja_cep.replace(/\D/g, ""),
    municipio: cfg.loja_cidade,
    uf: cfg.loja_estado,
  };

  const dadosEmpresa: DadosEmpresaFocusNfe = {
    cnpj: cfg.loja_cnpj.replace(/\D/g, ""),
    nome: dadosFiscais.razao_social ?? cfg.nome_loja,
    nomeFantasia: cfg.nome_loja,
    email: cfg.loja_email || undefined,
    inscricaoEstadual: dadosFiscais.inscricao_estadual ?? undefined,
    inscricaoMunicipal: dadosFiscais.inscricao_municipal ?? undefined,
    regimeTributario: dadosFiscais.regime_tributario ?? 1,
    endereco,
    serieNfce: dadosFiscais.serie_nfce,
    numeroInicialNfce: dadosFiscais.numero_inicial_nfce,
    cscIdProducao: dadosFiscais.id_codigo_seguranca_contribuinte ?? undefined,
    cscProducao: dadosFiscais.codigo_seguranca_contribuinte ?? undefined,
    certificadoBase64: certificadoOverride?.certificadoBase64,
    senhaCertificado: certificadoOverride?.senhaCertificado,
  };

  const resultado = dadosFiscais.focusnfe_empresa_id
    ? await fnAtualizarEmpresa(dadosFiscais.focusnfe_empresa_id, dadosEmpresa)
    : await fnCriarEmpresa(dadosEmpresa);

  if (!resultado.ok) return marcarErro(resultado.erro);

  const certificadoPresente = Boolean(certificadoOverride) || Boolean(await getCertificadoFiscal(lojaId));

  await upsertDadosFiscaisLoja(lojaId, {
    status: certificadoPresente ? "ativo" : "pendente",
    erro_mensagem: certificadoPresente ? null : "Cadastre o certificado digital pra ativar a emissão.",
    focusnfe_empresa_id: resultado.dados.id,
    focusnfe_token_producao: resultado.dados.tokenProducao || dadosFiscais.focusnfe_token_producao,
    focusnfe_token_homologacao: resultado.dados.tokenHomologacao || dadosFiscais.focusnfe_token_homologacao,
  });

  return { ok: true };
}

export type NotaFiscal = typeof notasFiscais.$inferSelect;

export async function getNotaFiscalPorPedido(pedidoId: number): Promise<NotaFiscal | null> {
  const [linha] = await db.select().from(notasFiscais).where(eq(notasFiscais.pedido_id, pedidoId)).limit(1);
  return linha ?? null;
}

/** Nota do pedido, so se o pedido for da loja (as rotas recebem pedidoId do navegador). */
export async function getNotaFiscalDaLoja(lojaId: number, pedidoId: number): Promise<NotaFiscal | null> {
  const nota = await getNotaFiscalPorPedido(pedidoId);
  return nota && nota.loja_id === lojaId ? nota : null;
}

/** CPF/CNPJ do consumidor gravado no pedido (vai como destinatario da NFC-e). */
export async function getCpfCnpjNotaPedido(lojaId: number, pedidoId: number): Promise<string | null> {
  const [p] = await db.select({ doc: pedidos.cpf_cnpj_nota, loja: pedidos.loja_id }).from(pedidos).where(eq(pedidos.id, pedidoId)).limit(1);
  return p && p.loja === lojaId ? (p.doc ?? null) : null;
}

/** Troca o CPF/CNPJ da nota no pedido (vazio = consumidor nao identificado). So antes de a nota ser emitida. */
export async function salvarCpfCnpjNotaPedido(lojaId: number, pedidoId: number, doc: string | null): Promise<void> {
  await db.update(pedidos).set({ cpf_cnpj_nota: doc }).where(and(eq(pedidos.id, pedidoId), eq(pedidos.loja_id, lojaId)));
}

/** Status de nota que ainda permite emitir de novo pro mesmo pedido. No emissor proprio a rejeitada tambem (corrige o cadastro e reenvia). */
function statusReemitiveis(provedor: ProvedorNfceLoja): string[] {
  return provedor === "proprio" ? ["erro", "cancelado", "rejeitado"] : ["erro", "cancelado"];
}

/** O que a tela do pedido pode oferecer pra nota atual. */
export async function acoesNotaFiscal(lojaId: number, nota: NotaFiscal | null): Promise<{ podeEmitir: boolean; podeCancelar: boolean }> {
  if (!nota) return { podeEmitir: true, podeCancelar: false };
  const provedor = await getProvedorNfceLoja(lojaId);
  return { podeEmitir: statusReemitiveis(provedor).includes(nota.status), podeCancelar: nota.status === "concluido" };
}

type ResultadoEmissao = { ok: true; nota: NotaFiscal } | { ok: false; erro: string; produtosSemFiscal?: string[] };
type ValoresBaseNota = { loja_id: number; pedido_id: number; id_integracao: string; provedor: ProvedorNfceLoja };

async function registrarErroNota(notaExistente: NotaFiscal | null, valoresBase: ValoresBaseNota, erro: string): Promise<void> {
  if (notaExistente) {
    await db.update(notasFiscais).set({ status: "erro", mensagem_erro: erro, provedor: valoresBase.provedor, atualizado_em: new Date().toISOString() }).where(eq(notasFiscais.pedido_id, notaExistente.pedido_id));
  } else {
    await db.insert(notasFiscais).values({ ...valoresBase, criado_em: await timestampLoja(valoresBase.loja_id), status: "erro", mensagem_erro: erro });
  }
}

const STATUS_MAP_FOCUSNFE: Record<string, NotaFiscal["status"]> = {
  autorizado: "concluido",
  erro_autorizacao: "rejeitado",
  denegado: "denegado",
  processando_autorizacao: "processando",
  cancelado: "cancelado",
};

/** Emite a NFCe de um pedido (botao manual no detalhe do pedido). idIntegracao/ref = pedido_id garante idempotencia. */
export async function emitirNfceDoPedido(lojaId: number, pedidoId: number): Promise<ResultadoEmissao> {
  const [pedido] = await db.select().from(pedidos).where(eq(pedidos.id, pedidoId)).limit(1);
  if (!pedido || pedido.loja_id !== lojaId) return { ok: false, erro: "Pedido não encontrado." };

  const notaExistente = await getNotaFiscalPorPedido(pedidoId);
  const provedor = await getProvedorNfceLoja(lojaId);
  if (notaExistente && !statusReemitiveis(provedor).includes(notaExistente.status)) {
    return { ok: true, nota: notaExistente };
  }

  const dadosFiscais = await getDadosFiscaisLoja(lojaId);
  if (!dadosFiscais || dadosFiscais.status !== "ativo") {
    return { ok: false, erro: "Cadastro fiscal da loja ainda não está ativo." };
  }

  if (provedor === "proprio") return emitirNfceProprio(lojaId, pedidoId, dadosFiscais, notaExistente);

  // Combos ja vem abertos nos produtos que os compoem, cada um com o seu fiscal.
  const itensRaw = await itensFiscaisDoPedido(pedidoId);

  const produtosSemFiscal = [...new Set(itensRaw.filter((i) => !i.ncm || !i.cfop || (provedor === "focusnfe" && !i.icms)).map((i) => i.nome))];
  if (produtosSemFiscal.length > 0) {
    return { ok: false, erro: "Produtos sem dados fiscais cadastrados.", produtosSemFiscal };
  }

  const pagamentosRaw = await db.select({ forma: pedidoPagamentos.forma, valor: pedidoPagamentos.valor }).from(pedidoPagamentos).where(eq(pedidoPagamentos.pedido_id, pedidoId));
  const pagamentos = pagamentosRaw.map((p) => ({ meio: CHAVE_POR_MEIO_PAGAMENTO[p.forma] ?? "99", valor: p.valor }));
  const cfg = await getConfigs(lojaId, ["loja_cnpj"]);
  const idIntegracao = String(pedidoId);
  const valoresBase: ValoresBaseNota = { loja_id: lojaId, pedido_id: pedidoId, id_integracao: idIntegracao, provedor };

  if (provedor === "focusnfe") {
    const token = dadosFiscais.ambiente_producao ? dadosFiscais.focusnfe_token_producao : dadosFiscais.focusnfe_token_homologacao;
    if (!token) return { ok: false, erro: "Empresa ainda não tem token do Focus NFe — refaça o cadastro em /nfce." };

    const resultado = await fnEmitirNfce(
      {
        ref: idIntegracao,
        cnpjEmitente: cfg.loja_cnpj.replace(/\D/g, ""),
        cpfCnpjDestinatario: pedido.cpf_cnpj_nota ?? undefined,
        itens: itensRaw.map((i, idx) => ({
          numeroItem: idx + 1,
          codigo: i.codigo || "SEM-CODIGO",
          descricao: i.nome,
          ncm: i.ncm!,
          cfop: i.cfop!,
          quantidade: i.quantidade,
          valorUnitario: i.preco,
          unidade: "UN",
          icmsSituacaoTributaria: i.icms!,
        })),
        pagamentos,
      },
      token,
      dadosFiscais.ambiente_producao
    );

    if (!resultado.ok) {
      await registrarErroNota(notaExistente, valoresBase, resultado.erro);
      return { ok: false, erro: resultado.erro };
    }

    const r = resultado.dados;
    const patch = {
      provedor,
      status: STATUS_MAP_FOCUSNFE[r.status] ?? "erro",
      numero: r.numero ?? null,
      serie: r.serie ?? null,
      chave: r.chave ?? null,
      mensagem_erro: r.status !== "autorizado" ? (r.mensagemSefaz ?? null) : null,
      xml_url: r.xml ?? null,
      pdf_url: r.pdf ?? null,
      atualizado_em: new Date().toISOString(),
    };

    const [nota] = notaExistente
      ? await db.update(notasFiscais).set(patch).where(eq(notasFiscais.pedido_id, pedidoId)).returning()
      : await db.insert(notasFiscais).values({ ...valoresBase, criado_em: await timestampLoja(valoresBase.loja_id), ...patch }).returning();

    return { ok: true, nota };
  }

  const resultado = await pnEmitirNfce(
    {
      idIntegracao,
      cpfCnpjEmitente: cfg.loja_cnpj.replace(/\D/g, ""),
      cpfCnpjDestinatario: pedido.cpf_cnpj_nota ?? undefined,
      itens: itensRaw.map((i) => ({
        codigo: i.codigo || "SEM-CODIGO",
        descricao: i.nome,
        ncm: i.ncm!,
        cfop: i.cfop!,
        quantidade: i.quantidade,
        valorUnitario: i.preco,
        unidade: "UN",
      })),
      pagamentos,
      valorTotal: pedido.total ?? 0,
    },
    dadosFiscais.ambiente_producao
  );

  if (!resultado.ok) {
    await registrarErroNota(notaExistente, valoresBase, resultado.erro);
    return { ok: false, erro: resultado.erro };
  }

  const [nota] = notaExistente
    ? await db
        .update(notasFiscais)
        .set({ status: "processando", provedor, protocolo: resultado.dados.protocol, mensagem_erro: null, atualizado_em: new Date().toISOString() })
        .where(eq(notasFiscais.pedido_id, pedidoId))
        .returning()
    : await db.insert(notasFiscais).values({ ...valoresBase, criado_em: await timestampLoja(valoresBase.loja_id), status: "processando", protocolo: resultado.dados.protocol }).returning();

  return { ok: true, nota };
}

/** Reconsulta o status real na API do provedor ativo (chamado pelo webhook ou pelo botao manual, nunca confia so no payload recebido) e grava o resultado. */
export async function atualizarStatusNotaFiscal(pedidoId: number): Promise<void> {
  const nota = await getNotaFiscalPorPedido(pedidoId);
  if (!nota) return;

  const provedor = nota.provedor ?? (await getProvedorNfceAtivo());
  if (provedor === "proprio") {
    await atualizarNfceProprio(pedidoId);
    return;
  }
  const dadosFiscais = await getDadosFiscaisLoja(nota.loja_id);
  const producao = dadosFiscais?.ambiente_producao ?? false;

  if (provedor === "focusnfe") {
    const token = producao ? dadosFiscais?.focusnfe_token_producao : dadosFiscais?.focusnfe_token_homologacao;
    if (!token) return;
    const resultado = await fnConsultarNfce(nota.id_integracao, token, producao);
    if (!resultado.ok) return;
    const r = resultado.dados;
    await db
      .update(notasFiscais)
      .set({
        status: STATUS_MAP_FOCUSNFE[r.status] ?? "erro",
        numero: r.numero ?? nota.numero,
        serie: r.serie ?? nota.serie,
        chave: r.chave ?? null,
        mensagem_erro: r.mensagemSefaz ?? null,
        xml_url: r.xml ?? null,
        pdf_url: r.pdf ?? null,
        xml_cancelamento_url: r.xmlCancelamento ?? null,
        atualizado_em: new Date().toISOString(),
      })
      .where(eq(notasFiscais.pedido_id, pedidoId));
    return;
  }

  const resultado = await pnConsultarResumoNfce(nota.id_integracao, producao);
  if (!resultado.ok || resultado.dados.length === 0) return;

  const resumo = resultado.dados[0];
  const statusMap: Record<string, NotaFiscal["status"]> = {
    CONCLUIDO: "concluido",
    REJEITADO: "rejeitado",
    DENEGADO: "denegado",
    CANCELADO: "cancelado",
  };

  await db
    .update(notasFiscais)
    .set({
      status: statusMap[resumo.status] ?? "erro",
      plugnotas_id: resumo.id ?? nota.plugnotas_id,
      numero: resumo.numero ?? nota.numero,
      serie: resumo.serie ?? nota.serie,
      chave: resumo.chave ?? null,
      protocolo: resumo.protocolo ?? nota.protocolo,
      mensagem_erro: resumo.erro ?? resumo.mensagem ?? null,
      xml_url: resumo.xml ?? null,
      pdf_url: resumo.pdf ?? null,
      xml_cancelamento_url: resumo.xmlCancelamento ?? null,
      atualizado_em: new Date().toISOString(),
    })
    .where(eq(notasFiscais.pedido_id, pedidoId));
}

export async function cancelarNotaFiscal(lojaId: number, pedidoId: number, justificativa: string): Promise<{ ok: true } | { ok: false; erro: string }> {
  const nota = await getNotaFiscalDaLoja(lojaId, pedidoId);
  if (!nota || nota.status !== "concluido") {
    return { ok: false, erro: "Só é possível cancelar uma nota concluída." };
  }

  const provedor = nota.provedor ?? (await getProvedorNfceAtivo());
  if (provedor === "proprio") return cancelarNfceProprio(nota, justificativa);
  const dadosFiscais = await getDadosFiscaisLoja(lojaId);
  const producao = dadosFiscais?.ambiente_producao ?? false;

  if (provedor === "focusnfe") {
    const token = producao ? dadosFiscais?.focusnfe_token_producao : dadosFiscais?.focusnfe_token_homologacao;
    if (!token) return { ok: false, erro: "Token da empresa no Focus NFe não encontrado." };
    const resultado = await fnCancelarNfce(nota.id_integracao, justificativa, token, producao);
    if (!resultado.ok) return { ok: false, erro: resultado.erro };
    await db.update(notasFiscais).set({ status: "cancelado", atualizado_em: new Date().toISOString() }).where(eq(notasFiscais.pedido_id, pedidoId));
    return { ok: true };
  }

  if (!nota.plugnotas_id) return { ok: false, erro: "Nota sem identificador do PlugNotas." };
  const resultado = await pnCancelarNfce(nota.plugnotas_id, justificativa, producao);
  if (!resultado.ok) return { ok: false, erro: resultado.erro };

  await db.update(notasFiscais).set({ status: "cancelado", atualizado_em: new Date().toISOString() }).where(eq(notasFiscais.pedido_id, pedidoId));
  return { ok: true };
}

function resolverPeriodoNfce(fuso: string, periodo: string, dataIni?: string, dataFim?: string): { inicio: string; fim: string } {
  const hoje = dataNoFuso(fuso);
  if (dataIni && dataFim) return { inicio: `${dataIni} 00:00:00`, fim: `${dataFim} 23:59:59` };
  if (periodo === "hoje") return { inicio: `${hoje} 00:00:00`, fim: `${hoje} 23:59:59` };

  const dias = periodo === "7dias" ? 7 : 30;
  const [y, m, d] = hoje.split("-").map(Number);
  const inicioDt = new Date(Date.UTC(y, m - 1, d) - (dias - 1) * 86_400_000);
  const inicio = `${inicioDt.getUTCFullYear()}-${String(inicioDt.getUTCMonth() + 1).padStart(2, "0")}-${String(inicioDt.getUTCDate()).padStart(2, "0")}`;
  return { inicio: `${inicio} 00:00:00`, fim: `${hoje} 23:59:59` };
}

export type NotaFiscalRelatorio = NotaRelatorio;

/* Le um valor numerico de dentro de um trecho do XML (ex.: <vTotTrib>1.23</vTotTrib>). */
function valorTag(trecho: string | null, tag: string): number {
  const m = trecho?.match(new RegExp(`<${tag}>([0-9.]+)</${tag}>`));
  return m ? Number(m[1]) || 0 : 0;
}

/* infCpl do emissor proprio: "Trib aprox R$ 1,23 Federal, R$ 0,45 Estadual, R$ 0,10 Municipal Fonte: ..." */
function tributosDoXml(icmsTot: string | null, infCpl: string | null): TributosNota | null {
  if (!icmsTot) return null;
  const total = valorTag(icmsTot, "vTotTrib");
  const num = (s: string | undefined) => (s ? Number(s.replace(",", ".")) || 0 : 0);
  const fed = infCpl?.match(/R\$ ([0-9]+,[0-9]{2}) Federal/)?.[1];
  const est = infCpl?.match(/R\$ ([0-9]+,[0-9]{2}) Estadual/)?.[1];
  const mun = infCpl?.match(/R\$ ([0-9]+,[0-9]{2}) Municipal/)?.[1];
  return { total, federal: num(fed), estadual: num(est), municipal: num(mun) };
}

/**
 * Relatorio de NFC-e (/nfcereport). Os tributos aproximados (Lei 12.741/2012) saem do XML autorizado
 * guardado pelo emissor proprio; notas de provedor externo (PlugNotas/Focus) nao tem XML aqui (tributos null).
 * So os trechos pequenos do XML (ICMSTot, infCpl, tpAmb) saem do banco.
 */
export async function listarNotasFiscais(lojaId: number, periodo: string, dataIni?: string, dataFim?: string): Promise<{ notas: NotaFiscalRelatorio[]; inicio: string; fim: string }> {
  const { inicio, fim } = resolverPeriodoNfce(await fusoLoja(lojaId), periodo, dataIni, dataFim);

  const linhas = await db
    .select({
      pedidoId: notasFiscais.pedido_id,
      pedidoCodigo: pedidos.codigo,
      numero: notasFiscais.numero,
      serie: notasFiscais.serie,
      status: notasFiscais.status,
      valorPedido: pedidos.total,
      protocolo: notasFiscais.protocolo,
      chave: notasFiscais.chave,
      pdfUrl: notasFiscais.pdf_url,
      criadoEm: notasFiscais.criado_em,
      icmsTot: sql<string | null>`substring(${notasFiscais.xml_autorizado} from '<ICMSTot>(.*?)</ICMSTot>')`,
      infCpl: sql<string | null>`substring(${notasFiscais.xml_autorizado} from '<infCpl>(.*?)</infCpl>')`,
      tpAmb: sql<string | null>`substring(${notasFiscais.xml_autorizado} from '<tpAmb>([12])</tpAmb>')`,
    })
    .from(notasFiscais)
    .leftJoin(pedidos, eq(pedidos.id, notasFiscais.pedido_id))
    .where(and(eq(notasFiscais.loja_id, lojaId), gte(notasFiscais.criado_em, inicio), lte(notasFiscais.criado_em, fim)))
    .orderBy(desc(notasFiscais.criado_em));

  if (linhas.length === 0) return { notas: [], inicio, fim };

  const pedidoIds = linhas.map((l) => l.pedidoId);
  const pagamentosLinhas = await db
    .select({ pedidoId: pedidoPagamentos.pedido_id, forma: pedidoPagamentos.forma })
    .from(pedidoPagamentos)
    .where(inArray(pedidoPagamentos.pedido_id, pedidoIds));

  const pagamentosPorPedido = new Map<number, string[]>();
  for (const p of pagamentosLinhas) {
    const lista = pagamentosPorPedido.get(p.pedidoId) ?? [];
    if (!lista.includes(p.forma)) lista.push(p.forma);
    pagamentosPorPedido.set(p.pedidoId, lista);
  }

  const notas: NotaFiscalRelatorio[] = linhas.map(({ icmsTot, infCpl, tpAmb, valorPedido, ...l }) => {
    const vNF = valorTag(icmsTot, "vNF");
    return {
      ...l,
      valorTotal: vNF > 0 ? vNF : Number(valorPedido ?? 0),
      pagamentos: pagamentosPorPedido.get(l.pedidoId) ?? [],
      tributos: tributosDoXml(icmsTot, infCpl),
      homologacao: tpAmb === "2",
    };
  });

  return { notas, inicio, fim };
}
