import "server-only";
import { and, asc, desc, eq, inArray, lt, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { certificadosFiscais, clientes, configuracoes, dadosFiscaisLoja, nfceInutilizacoes, notasFiscais, pedidoPagamentos, pedidos } from "@/db/schema";
import { getConfig, getConfigs } from "@/db/queries/config";
import { itensFiscaisDoPedido } from "@/db/queries/nfceItens";
import { aliquotasIbpt } from "@/db/queries/ibpt";
import { timestampLoja } from "@/db/queries/tempo";
import { cifrar, decifrar, chaveCertificadoConfigurada } from "@/lib/nfceProprio/cripto";
import { lerCertificadoA1, type CertificadoA1 } from "@/lib/nfceProprio/certificado";
import { chamarSefaz, elemento, tag } from "@/lib/nfceProprio/soap";
import { configUf, UFS_SUPORTADAS, type Ambiente } from "@/lib/nfceProprio/webservices";
import {
  dataHoraSefaz,
  envelopeLote,
  gerarCNF,
  gerarNfce,
  JUSTIFICATIVA_CONTINGENCIA,
  montarNfeProc,
  montarProcInut,
  nfceNormalDaContingencia,
  NS_NFE,
  xmlCancelamento,
  xmlConsultaProtocolo,
  xmlInutilizacao,
  xmlStatusServico,
  type EnderecoDestinatario,
  type ItemNfce,
  type PagamentoNfce,
  type ResponsavelTecnico,
} from "@/lib/nfceProprio/xml";

/*
 * Emissor PROPRIO de NFC-e: fala direto com os webservices da SEFAZ (via SVRS no caso
 * do Ceara), sem PlugNotas/Focus NFe. Terceira opcao de provedor, ativada POR LOJA
 * (config "nfce_provedor" da loja = "proprio" — ver getProvedorNfceLoja em nfce.ts),
 * porque so atende as UFs listadas em lib/nfceProprio/webservices.ts.
 *
 * Fluxo da emissao: reserva numero (contador atomico por ambiente) -> monta e assina o
 * XML -> grava a nota como "processando" com o XML assinado -> envia SINCRONO -> grava
 * o resultado. Se a SEFAZ nao responder (ou estiver fora), consulta rapido pela chave e,
 * sem autorizacao, emite em CONTINGENCIA OFF-LINE com o mesmo numero (ver a secao
 * "contingencia" abaixo): o DANFE sai na hora e a transmissao e automatica depois.
 */

type NotaFiscal = typeof notasFiscais.$inferSelect;
type DadosFiscais = typeof dadosFiscaisLoja.$inferSelect;
type Resultado<T = object> = ({ ok: true } & T) | { ok: false; erro: string };

const PAGAMENTO_TPAG: Record<string, string> = {
  dinheiro: "01",
  credito: "03",
  debito: "04",
  fiado: "05",
  pix: "17",
  cashback: "19",
};

const STATUS_AUTORIZADO = new Set(["100", "150"]);
const STATUS_DENEGADO = new Set(["110", "301", "302", "303"]);

function ambienteDe(dados: Pick<DadosFiscais, "ambiente_producao">): Ambiente {
  return dados.ambiente_producao ? 1 : 2;
}

function respTecConfigurado(): ResponsavelTecnico | null {
  const cnpj = (process.env.NFCE_RESP_TEC_CNPJ ?? "").replace(/\D/g, "");
  if (cnpj.length !== 14) return null;
  return {
    cnpj,
    contato: process.env.NFCE_RESP_TEC_CONTATO ?? "Lilly Menu",
    email: process.env.NFCE_RESP_TEC_EMAIL ?? "contato@lillymenu.com",
    fone: process.env.NFCE_RESP_TEC_FONE ?? "",
  };
}

// ---------- certificado ----------

/** Valida, cifra e guarda o certificado A1 da loja (substitui o anterior). */
export async function salvarCertificadoProprio(lojaId: number, pfx: Buffer, senha: string): Promise<Resultado> {
  if (!chaveCertificadoConfigurada()) return { ok: false, erro: "Emissor próprio sem chave de criptografia configurada (NFCE_CERT_KEY). Avise o suporte." };

  let cert: CertificadoA1;
  try {
    cert = lerCertificadoA1(pfx, senha);
  } catch (e) {
    return { ok: false, erro: (e as Error).message };
  }

  if (cert.validoAte.getTime() < Date.now()) {
    return { ok: false, erro: `Este certificado venceu em ${cert.validoAte.toLocaleDateString("pt-BR")}. Renove com a certificadora e envie o novo arquivo.` };
  }

  const cfg = await getConfigs(lojaId, ["loja_cnpj"]);
  const cnpjLoja = cfg.loja_cnpj.replace(/\D/g, "");
  if (cert.cnpj && cnpjLoja && cert.cnpj.slice(0, 8) !== cnpjLoja.slice(0, 8)) {
    return { ok: false, erro: `O certificado é do CNPJ ${cert.cnpj}, diferente do CNPJ da loja (${cnpjLoja}).` };
  }

  const valores = {
    provedor: "proprio" as const,
    plugnotas_certificado_id: null,
    pfx_cifrado: cifrar(pfx),
    senha_cifrada: cifrar(senha),
    cnpj: cert.cnpj,
    titular: cert.titular.slice(0, 200),
    validade: cert.validoAte.toISOString().slice(0, 10),
    status: "ativo" as const,
    atualizado_em: new Date().toISOString(),
  };
  await db
    .insert(certificadosFiscais)
    .values({ loja_id: lojaId, ...valores })
    .onConflictDoUpdate({ target: certificadosFiscais.loja_id, set: valores });
  cacheCertificados.delete(lojaId);
  return { ok: true };
}

const cacheCertificados = new Map<number, { versao: string; cert: CertificadoA1 }>();

async function carregarCertificado(lojaId: number): Promise<Resultado<{ cert: CertificadoA1 }>> {
  const [linha] = await db.select().from(certificadosFiscais).where(eq(certificadosFiscais.loja_id, lojaId)).limit(1);
  if (!linha || linha.provedor !== "proprio" || !linha.pfx_cifrado || !linha.senha_cifrada) {
    return { ok: false, erro: "Envie o certificado digital A1 na tela de NFC-e antes de emitir." };
  }
  const versao = `${linha.atualizado_em ?? linha.criado_em}`;
  const emCache = cacheCertificados.get(lojaId);
  if (emCache && emCache.versao === versao) return { ok: true, cert: emCache.cert };

  try {
    const cert = lerCertificadoA1(decifrar(linha.pfx_cifrado), decifrar(linha.senha_cifrada).toString("utf8"));
    cacheCertificados.set(lojaId, { versao, cert });
    return { ok: true, cert };
  } catch (e) {
    return { ok: false, erro: `Não foi possível abrir o certificado salvo: ${(e as Error).message}` };
  }
}

// ---------- cadastro / status ----------

/** "Cadastro" no emissor proprio = conferir que tudo que a emissao precisa esta preenchido e que a SEFAZ responde com esse certificado. */
export async function ativarEmissorProprio(lojaId: number, dados: DadosFiscais, cfg: Record<string, string>): Promise<Resultado> {
  if (!UFS_SUPORTADAS.includes((cfg.loja_estado ?? "").toUpperCase())) {
    return { ok: false, erro: `O emissor próprio ainda não atende a UF "${cfg.loja_estado || "não informada"}" — por enquanto só ${UFS_SUPORTADAS.join(", ")}.` };
  }
  if (!dados.inscricao_estadual?.replace(/\D/g, "")) return { ok: false, erro: "Informe a inscrição estadual — é obrigatória na NFC-e." };
  for (const [chave, rotulo] of [["loja_rua", "rua"], ["loja_bairro", "bairro"], ["loja_cidade", "cidade"], ["loja_cep", "CEP"]] as const) {
    if (!cfg[chave]) return { ok: false, erro: `Endereço da loja incompleto (${rotulo}) — preencha em Configurações.` };
  }

  const cert = await carregarCertificado(lojaId);
  if (!cert.ok) return cert;
  if (cert.cert.validoAte.getTime() < Date.now()) return { ok: false, erro: "O certificado digital está vencido." };

  const status = await consultarStatusServico(lojaId, dados, cfg.loja_estado, cert.cert);
  if (!status.ok) return status;
  return { ok: true };
}

export async function consultarStatusServico(lojaId: number, dados: DadosFiscais, uf: string, certificado?: CertificadoA1): Promise<Resultado<{ cStat: string; xMotivo: string }>> {
  let cert = certificado;
  if (!cert) {
    const c = await carregarCertificado(lojaId);
    if (!c.ok) return c;
    cert = c.cert;
  }
  const ambiente = ambienteDe(dados);
  const resp = await chamarSefaz(uf, ambiente, "statusServico", xmlStatusServico(configUf(uf).cUF, ambiente), cert);
  if (!resp.ok) return { ok: false, erro: resp.erro };
  const cStat = tag(resp.xml, "cStat") ?? "";
  const xMotivo = tag(resp.xml, "xMotivo") ?? "Resposta inesperada da SEFAZ.";
  if (cStat !== "107") return { ok: false, erro: `SEFAZ fora de operação (${cStat}): ${xMotivo}` };
  return { ok: true, cStat, xMotivo };
}

// ---------- numeracao ----------

async function reservarNumero(lojaId: number, ambiente: Ambiente): Promise<number> {
  const coluna = ambiente === 1 ? dadosFiscaisLoja.proximo_numero_nfce_producao : dadosFiscaisLoja.proximo_numero_nfce_homologacao;
  const campo = ambiente === 1 ? "proximo_numero_nfce_producao" : "proximo_numero_nfce_homologacao";
  const [linha] = await db
    .update(dadosFiscaisLoja)
    .set({ [campo]: sql`COALESCE(${coluna}, ${dadosFiscaisLoja.numero_inicial_nfce}) + 1` })
    .where(eq(dadosFiscaisLoja.loja_id, lojaId))
    .returning({ proximo: coluna });
  return Number(linha.proximo) - 1;
}

/** Proximo numero que sera usado no ambiente atual (pra tela de configuracao). */
export function proximoNumeroAtual(dados: DadosFiscais): number {
  const contador = dados.ambiente_producao ? dados.proximo_numero_nfce_producao : dados.proximo_numero_nfce_homologacao;
  return contador ?? dados.numero_inicial_nfce;
}

// ---------- emissao ----------

type DadosPedidoNfce = {
  itens: ItemNfce[];
  pagamentos: PagamentoNfce[];
  troco: number;
  desconto: number;
  acrescimo: number;
  indPres: 1 | 4;
  destinatario: string | null;
  destinatarioNome: string | null;
  destinatarioEndereco: EnderecoDestinatario | null;
  codigo: string | null;
};

type LojaMunicipio = { cidade: string; uf: string; ibge: string };

const normalizarNome = (v: string | null | undefined) =>
  String(v ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toUpperCase();

/** Codigo IBGE do municipio do cliente: mesma cidade da loja = IBGE da loja; senao, pelo CEP no ViaCEP. */
async function ibgeMunicipio(cidade: string, uf: string, cep: string, loja: LojaMunicipio): Promise<{ ibge: string; cidade: string; uf: string } | null> {
  if (cidade && normalizarNome(cidade) === normalizarNome(loja.cidade) && (!uf || normalizarNome(uf) === normalizarNome(loja.uf)) && loja.ibge) {
    return { ibge: loja.ibge, cidade: loja.cidade, uf: loja.uf };
  }
  if (cep.length !== 8) return null;
  try {
    const res = await fetch(`https://viacep.com.br/ws/${cep}/json/`, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return null;
    const d = await res.json();
    const ibge = String(d?.ibge ?? "");
    return !d?.erro && ibge.length === 7 ? { ibge, cidade: String(d.localidade ?? cidade), uf: String(d.uf ?? uf) } : null;
  } catch {
    return null;
  }
}

/*
 * Entrega em domicilio (indPres 4) exige destinatario com CPF/CNPJ e endereco (rejeicoes
 * 787/788). Sem CPF/CNPJ no pedido ou sem endereco completo do cliente, a nota sai como
 * venda presencial (indPres 1), que nao exige identificacao.
 */
async function destinatarioEntrega(clienteId: number | null, loja: LojaMunicipio): Promise<{ nome: string | null; endereco: EnderecoDestinatario } | null> {
  if (!clienteId) return null;
  const [c] = await db.select().from(clientes).where(eq(clientes.id, clienteId)).limit(1);
  if (!c || !c.rua?.trim() || !c.bairro?.trim()) return null;
  const cep = String(c.cep ?? "").replace(/\D/g, "");
  const municipio = await ibgeMunicipio(c.cidade ?? "", c.estado ?? "", cep, loja);
  if (!municipio) return null;
  return {
    nome: c.nome,
    endereco: {
      logradouro: c.rua,
      numero: c.numero ?? "",
      complemento: c.complemento,
      bairro: c.bairro,
      codigoMunicipio: municipio.ibge,
      municipio: municipio.cidade,
      uf: municipio.uf.length === 2 ? municipio.uf : loja.uf,
      cep,
    },
  };
}

async function montarDadosPedido(pedidoId: number, crt: 1 | 2 | 3, loja: LojaMunicipio): Promise<Resultado<{ dados: DadosPedidoNfce }> & { produtosSemFiscal?: string[] }> {
  const [pedido] = await db.select().from(pedidos).where(eq(pedidos.id, pedidoId)).limit(1);
  if (!pedido) return { ok: false, erro: "Pedido não encontrado." };

  // Combos ja vem abertos nos produtos que os compoem, cada um com o seu fiscal.
  const linhas = await itensFiscaisDoPedido(pedidoId);

  const exigePisCofins = crt === 3;
  const semFiscal = [...new Set(linhas.filter((l) => !l.ncm || !l.cfop || !l.icms || (exigePisCofins && (!l.pisCst || !l.cofinsCst))).map((l) => l.nome))];
  if (semFiscal.length > 0) return { ok: false, erro: "Produtos sem dados fiscais cadastrados.", produtosSemFiscal: semFiscal };

  const itens: ItemNfce[] = linhas
    .filter((l) => l.quantidade > 0 && l.preco > 0)
    .map((l) => ({
      codigo: l.codigo || String(l.produtoId ?? "SEM-CODIGO"),
      descricao: l.nome,
      ncm: l.ncm!,
      cest: l.cest,
      cfop: l.cfop!,
      unidade: "UN",
      quantidade: l.quantidade,
      valorUnitario: l.preco,
      origem: l.origem ?? "0",
      icmsCst: l.icms!,
      icmsAliquota: l.icmsAliquota,
      icmsReducaoBase: l.icmsReducao,
      pisCst: l.pisCst ?? "49",
      pisAliquota: l.pisAliquota,
      cofinsCst: l.cofinsCst ?? "49",
      cofinsAliquota: l.cofinsAliquota,
    }));
  if (itens.length === 0) return { ok: false, erro: "Pedido sem itens com valor para emitir a nota." };

  // Fecha pelo total do pedido: o que faltar/sobrar em relacao a soma dos itens
  // (desconto, cupom, cashback, taxa de entrega/servico, complementos) vira
  // desconto ou acrescimo rateado — o vNF sempre bate com o valor cobrado.
  const vProd = Math.round(itens.reduce((s, i) => s + i.quantidade * i.valorUnitario, 0) * 100) / 100;
  const total = Math.round(Number(pedido.total ?? 0) * 100) / 100;
  if (total <= 0) return { ok: false, erro: "Pedido com valor total zerado." };
  const diferenca = Math.round((total - vProd) * 100) / 100;

  const pagsRaw = await db.select({ forma: pedidoPagamentos.forma, valor: pedidoPagamentos.valor }).from(pedidoPagamentos).where(eq(pedidoPagamentos.pedido_id, pedidoId));
  const pagamentos: PagamentoNfce[] = (pagsRaw.length > 0 ? pagsRaw : [{ forma: pedido.forma_pagamento, valor: total }])
    .filter((p) => Number(p.valor) > 0)
    .map((p) => ({ tPag: PAGAMENTO_TPAG[p.forma] ?? "99", valor: Number(p.valor), descricao: p.forma }));
  if (pagamentos.length === 0) pagamentos.push({ tPag: PAGAMENTO_TPAG[pedido.forma_pagamento] ?? "99", valor: total, descricao: pedido.forma_pagamento });

  // Troco: so existe em dinheiro. Se o pedido registrou troco e os pagamentos somam o
  // total exato, o valor entregue em dinheiro foi total + troco.
  let soma = Math.round(pagamentos.reduce((s, p) => s + p.valor, 0) * 100) / 100;
  if (soma < total) {
    pagamentos[pagamentos.length - 1].valor = Math.round((pagamentos[pagamentos.length - 1].valor + total - soma) * 100) / 100;
    soma = total;
  }
  const dinheiro = pagamentos.find((p) => p.tPag === "01");
  const trocoPedido = Number(pedido.troco ?? 0);
  if (dinheiro && trocoPedido > 0 && soma === total) {
    dinheiro.valor = Math.round((dinheiro.valor + trocoPedido) * 100) / 100;
    soma = Math.round((soma + trocoPedido) * 100) / 100;
  }
  let troco = Math.round((soma - total) * 100) / 100;
  if (troco > 0 && (!dinheiro || troco > dinheiro.valor)) {
    // Sobra sem pagamento em dinheiro nao pode virar troco — ajusta o ultimo pagamento.
    const ultimo = pagamentos[pagamentos.length - 1];
    ultimo.valor = Math.round((ultimo.valor - troco) * 100) / 100;
    troco = 0;
  }

  const docDest = String(pedido.cpf_cnpj_nota ?? "").replace(/\D/g, "");
  const entrega = pedido.tipo === "entrega" && (docDest.length === 11 || docDest.length === 14) ? await destinatarioEntrega(pedido.cliente_id, loja) : null;

  return {
    ok: true,
    dados: {
      itens,
      pagamentos: pagamentos.filter((p) => p.valor > 0),
      troco,
      desconto: diferenca < 0 ? -diferenca : 0,
      acrescimo: diferenca > 0 ? diferenca : 0,
      indPres: entrega ? 4 : 1,
      destinatario: pedido.cpf_cnpj_nota,
      destinatarioNome: entrega?.nome ?? null,
      destinatarioEndereco: entrega?.endereco ?? null,
      codigo: pedido.codigo,
    },
  };
}

type ResultadoEmissaoProprio = { ok: true; nota: NotaFiscal } | { ok: false; erro: string; produtosSemFiscal?: string[] };

export async function emitirNfceProprio(lojaId: number, pedidoId: number, dadosFiscais: DadosFiscais, notaExistente: NotaFiscal | null): Promise<ResultadoEmissaoProprio> {
  const cfg = await getConfigs(lojaId, ["loja_cnpj", "nome_loja", "loja_rua", "loja_numero", "loja_complemento", "loja_bairro", "loja_cidade", "loja_estado", "loja_cep", "loja_codigo_ibge", "loja_contato"]);
  const uf = (cfg.loja_estado ?? "").toUpperCase();
  const crt = (dadosFiscais.regime_tributario === 2 || dadosFiscais.regime_tributario === 3 ? dadosFiscais.regime_tributario : 1) as 1 | 2 | 3;

  const pedidoDados = await montarDadosPedido(pedidoId, crt, { cidade: cfg.loja_cidade ?? "", uf, ibge: cfg.loja_codigo_ibge ?? "" });
  if (!pedidoDados.ok) return pedidoDados;

  // Lei 12.741/2012: aliquotas aproximadas da tabela IBPT da UF da loja (NCM fora da tabela = sem tributo no item).
  const ibpt = await aliquotasIbpt(uf, pedidoDados.dados.itens.map((i) => i.ncm));
  let fonteTributos: string | null = null;
  for (const item of pedidoDados.dados.itens) {
    const a = ibpt.get(item.ncm.replace(/\D/g, ""));
    if (!a) continue;
    const importado = ["1", "2", "6", "7"].includes(item.origem);
    item.tributos = { federal: importado ? a.importados : a.nacional, estadual: a.estadual, municipal: a.municipal };
    fonteTributos ??= [a.fonte || "IBPT", a.versao, a.chave].filter(Boolean).join(" ");
  }

  const cert = await carregarCertificado(lojaId);
  if (!cert.ok) return cert;

  const ambiente = ambienteDe(dadosFiscais);
  const csc = dadosFiscais.id_codigo_seguranca_contribuinte && dadosFiscais.codigo_seguranca_contribuinte ? { id: dadosFiscais.id_codigo_seguranca_contribuinte, codigo: dadosFiscais.codigo_seguranca_contribuinte } : null;

  // Retentativa de nota rejeitada/com erro: reaproveita numero e cNF (mesma chave, se
  // no mesmo mes) — a rejeicao nao consome o numero, e se a tentativa anterior na
  // verdade foi autorizada (timeout), a SEFAZ responde "duplicidade" e recuperamos.
  const tpEmisAnterior = notaExistente?.chave?.slice(34, 35);
  const reaproveitar =
    notaExistente?.provedor === "proprio" &&
    (notaExistente.status === "rejeitado" || notaExistente.status === "erro") &&
    notaExistente.numero &&
    notaExistente.chave &&
    notaExistente.serie === String(dadosFiscais.serie_nfce) &&
    notaExistente.chave.slice(20, 22) === "65" &&
    (tpEmisAnterior === "1" || tpEmisAnterior === "9") &&
    (notaExistente.xml_autorizado ?? "").includes(`<tpAmb>${ambiente}</tpAmb>`);

  // Contingencia rejeitada depois de transmitida: o cliente ja levou o DANFE com esta chave, entao a
  // correcao sai de novo em contingencia, com o mesmo numero, a mesma data de emissao e de entrada.
  const contAnterior = reaproveitar && tpEmisAnterior === "9" ? contingenciaDoXml(notaExistente!.xml_autorizado!) : null;

  let numero = reaproveitar ? Number(notaExistente!.numero) : await reservarNumero(lojaId, ambiente);
  let cNF = reaproveitar ? notaExistente!.chave!.slice(35, 43) : gerarCNF();
  let dataEmissao = contAnterior?.dhEmi ?? new Date();
  let contingencia: ContingenciaNfce | null = contAnterior ? { inicio: contAnterior.dhCont, justificativa: contAnterior.xJust } : null;
  const emContingenciaDesde = await contingenciaDesde(lojaId);

  const gerar = () =>
    gerarNfce(
      {
        ambiente,
        emitente: {
          cnpj: cfg.loja_cnpj,
          ie: dadosFiscais.inscricao_estadual ?? "",
          razaoSocial: dadosFiscais.razao_social || cfg.nome_loja,
          nomeFantasia: cfg.nome_loja,
          crt,
          logradouro: cfg.loja_rua,
          numero: cfg.loja_numero,
          complemento: cfg.loja_complemento,
          bairro: cfg.loja_bairro,
          codigoMunicipio: cfg.loja_codigo_ibge,
          municipio: cfg.loja_cidade,
          uf,
          cep: cfg.loja_cep,
          fone: cfg.loja_contato,
        },
        serie: dadosFiscais.serie_nfce,
        numero,
        cNF,
        dataEmissao,
        indPres: pedidoDados.dados.indPres,
        destinatarioCpfCnpj: pedidoDados.dados.destinatario,
        destinatarioNome: pedidoDados.dados.destinatarioNome,
        destinatarioEndereco: pedidoDados.dados.destinatarioEndereco,
        itens: pedidoDados.dados.itens,
        desconto: pedidoDados.dados.desconto,
        acrescimo: pedidoDados.dados.acrescimo,
        pagamentos: pedidoDados.dados.pagamentos,
        troco: pedidoDados.dados.troco,
        informacoesComplementares: pedidoDados.dados.codigo ? `Pedido ${pedidoDados.dados.codigo}` : undefined,
        fonteTributos,
        respTec: respTecConfigurado(),
        csc,
        contingencia,
      },
      cert.cert
    );

  const valoresBase = { loja_id: lojaId, pedido_id: pedidoId, id_integracao: String(pedidoId), provedor: "proprio" as const };
  const gravar = async (patch: Partial<NotaFiscal>) => {
    const [nota] = await db.update(notasFiscais).set({ ...patch, atualizado_em: new Date().toISOString() }).where(eq(notasFiscais.pedido_id, pedidoId)).returning();
    return nota;
  };

  for (let tentativa = 0; tentativa < 2; tentativa++) {
    let gerada;
    try {
      gerada = gerar();
    } catch (e) {
      return { ok: false, erro: (e as Error).message };
    }

    // Grava ANTES de enviar: se a resposta se perder, a chave e o XML assinado ficam
    // salvos pra consulta posterior. A de contingencia ja vale (com o DANFE) mesmo sem envio.
    const pendente = {
      status: contingencia ? ("contingencia" as const) : ("processando" as const),
      numero: String(numero),
      serie: String(dadosFiscais.serie_nfce),
      chave: gerada.chave,
      protocolo: null,
      mensagem_erro: contingencia ? MENSAGEM_CONTINGENCIA : null,
      xml_autorizado: gerada.xml,
      xml_cancelamento: null,
      pdf_url: contingencia ? `/api/nfce/danfe?pedidoId=${pedidoId}` : null,
      xml_url: null,
      xml_cancelamento_url: null,
      atualizado_em: new Date().toISOString(),
    };
    const existe = await db.select({ id: notasFiscais.id }).from(notasFiscais).where(eq(notasFiscais.pedido_id, pedidoId)).limit(1);
    if (existe.length > 0) await db.update(notasFiscais).set({ ...pendente, provedor: "proprio" }).where(eq(notasFiscais.pedido_id, pedidoId));
    else await db.insert(notasFiscais).values({ ...valoresBase, criado_em: await timestampLoja(lojaId), ...pendente });

    // Com a loja em contingencia, a tentativa normal espera pouco: se a SEFAZ continua fora, o caixa nao fica travado.
    const timeout = emContingenciaDesde || contingencia ? TIMEOUT_EM_CONTINGENCIA_MS : undefined;
    const resp = (await simulandoSefazFora(lojaId, ambiente)) ? RESPOSTA_SIMULADA : await chamarSefaz(uf, ambiente, "autorizacao", envelopeLote(gerada.xml, idLote()), cert.cert, timeout);

    if (sefazIndisponivel(resp)) {
      // Ja e de contingencia (correcao de uma rejeitada): fica aguardando a transmissao automatica.
      if (contingencia) return { ok: true, nota: await gravar({ status: "contingencia", mensagem_erro: MENSAGEM_CONTINGENCIA }) };

      // Sem resposta: a nota normal pode ter sido autorizada — consulta rapida antes de emitir em contingencia.
      if (!resp.ok && resp.timeout) {
        const consulta = await chamarSefaz(uf, ambiente, "consultaProtocolo", xmlConsultaProtocolo(gerada.chave, ambiente), cert.cert, TIMEOUT_EM_CONTINGENCIA_MS);
        if (consulta.ok && elemento(consulta.xml, "protNFe")) {
          const nota = await gravar(comLinks(interpretarRetorno(consulta.xml, gerada.xml).patch, pedidoId));
          if (nota.status === "rejeitado" || nota.status === "erro") return { ok: false, erro: nota.mensagem_erro ?? "Nota rejeitada pela SEFAZ." };
          return { ok: true, nota };
        }
      }

      // Contingencia off-line: mesmo numero, cNF e data (se a normal tiver sido autorizada, a
      // transmissao desta volta 539 e a normal e adotada — ver adotarNormalAutorizada).
      const inicio = emContingenciaDesde && emContingenciaDesde.getTime() <= dataEmissao.getTime() ? emContingenciaDesde : dataEmissao;
      if (!emContingenciaDesde) await marcarContingencia(lojaId, inicio);
      contingencia = { inicio, justificativa: JUSTIFICATIVA_CONTINGENCIA };
      let offline;
      try {
        offline = gerar();
      } catch (e) {
        return { ok: false, erro: (e as Error).message };
      }
      const nota = await gravar({
        status: "contingencia",
        chave: offline.chave,
        xml_autorizado: offline.xml,
        mensagem_erro: MENSAGEM_CONTINGENCIA,
        pdf_url: `/api/nfce/danfe?pedidoId=${pedidoId}`,
      });
      return { ok: true, nota };
    }

    if (!resp.ok) {
      const nota = await gravar(contingencia ? { status: "contingencia", mensagem_erro: `${MENSAGEM_CONTINGENCIA} Última tentativa: ${resp.erro}` } : { status: "erro", mensagem_erro: resp.erro });
      return contingencia ? { ok: true, nota } : { ok: false, erro: resp.erro };
    }

    const resultado = interpretarRetorno(resp.xml, gerada.xml);

    // 539: numero ja usado por outra nota autorizada com chave diferente.
    if (resultado.cStat === "539" && tentativa === 0) {
      // Contingencia: pode ser a tentativa normal deste mesmo pedido, autorizada sem resposta.
      if (contingencia) {
        const adotada = await adotarNormalAutorizada(pedidoId, gerada.xml, cert.cert, ambiente, uf, csc);
        if (adotada) return { ok: true, nota: adotada };
      }
      // Outro numero, emitido normalmente agora (o DANFE de contingencia anterior, se houve, perde o valor).
      numero = await reservarNumero(lojaId, ambiente);
      cNF = gerarCNF();
      dataEmissao = new Date();
      contingencia = null;
      continue;
    }
    // 204: esta mesma chave ja foi autorizada (tentativa anterior sem resposta) -> busca o protocolo.
    if (resultado.cStat === "204") {
      const nota = await atualizarNfceProprio(pedidoId);
      if (nota) return { ok: true, nota };
    }

    const patch = contingencia && resultado.patch.status === "rejeitado" ? { ...resultado.patch, mensagem_erro: mensagemRejeicaoContingencia(resultado.patch.mensagem_erro) } : resultado.patch;
    const nota = await gravar(comLinks(patch, pedidoId));
    // A SEFAZ respondeu: a loja saiu da contingencia (as pendentes sao transmitidas logo depois — ver a rota de emissao).
    if (emContingenciaDesde) await marcarContingencia(lojaId, null);
    if (nota.status === "rejeitado" || nota.status === "erro") return { ok: false, erro: nota.mensagem_erro ?? "Nota rejeitada pela SEFAZ." };
    return { ok: true, nota };
  }

  return { ok: false, erro: "Não foi possível obter um número livre para a nota." };
}

// ---------- contingencia off-line (tpEmis 9) ----------
/*
 * SEFAZ sem resposta/fora do ar na emissao: a nota sai em contingencia off-line (assinada, com o DANFE
 * "EMITIDA EM CONTINGENCIA" impresso pro cliente) e fica com status "contingencia". A transmissao e
 * automatica (transmitirContingenciasLoja): logo depois de uma emissao normal que deu certo, pelo
 * monitor do painel (a cada poucos minutos enquanto houver pendente) e pelo cron (a cada 30 min das 8h a meia-noite e as 6h/6h30 de Brasilia). Prazo legal
 * pra transmitir: 24 h. Rejeitada depois do envio: corrige o cadastro e "Reemitir" refaz em
 * contingencia com o MESMO numero (o numero nunca se perde).
 */

type ContingenciaNfce = { inicio: Date; justificativa: string };

const CHAVE_CONTINGENCIA = "nfce_contingencia_desde";
const CHAVE_ULTIMA_TRANSMISSAO = "nfce_contingencia_tentativa";
const TIMEOUT_EM_CONTINGENCIA_MS = 6_000;
const TIMEOUT_TRANSMISSAO_MS = 15_000;
/** 108/109: servico de autorizacao paralisado (momentaneamente / sem previsao). */
const STATUS_PARALISADO = new Set(["108", "109"]);
const MENSAGEM_CONTINGENCIA = "Emitida em contingência porque a SEFAZ não respondeu. O DANFE impresso já vale para o cliente; a nota é transmitida automaticamente quando a SEFAZ voltar (prazo de 24 h).";

function mensagemRejeicaoContingencia(motivo: string | null | undefined): string {
  return `Contingência rejeitada pela SEFAZ: ${motivo ?? "sem motivo"}. Corrija e use "Reemitir NFCe" — sai com o mesmo número.`;
}

const idLote = () => String(Date.now()).slice(-15);

/*
 * Teste da contingencia (superadmin > Integracao NFC-e): com a config ligada, a loja trata a SEFAZ
 * como fora do ar — a emissao vai direto pra contingencia e a transmissao das pendentes nao acontece.
 * So vale em HOMOLOGACAO (ambiente 2); em producao a config e ignorada.
 */
export const CHAVE_SIMULAR_FORA = "nfce_simular_sefaz_fora";
const RESPOSTA_SIMULADA = { ok: false as const, erro: "SEFAZ fora do ar (simulação de teste).", timeout: false };

async function simulandoSefazFora(lojaId: number, ambiente: Ambiente): Promise<boolean> {
  return ambiente === 2 && (await getConfig(lojaId, CHAVE_SIMULAR_FORA, "")) === "1";
}

export async function salvarSimulacaoSefazFora(lojaId: number, ligado: boolean): Promise<void> {
  await salvarConfig(lojaId, CHAVE_SIMULAR_FORA, ligado ? "1" : "");
}

/** SEFAZ fora: sem resposta, sem conexao, erro 5xx ou servico paralisado. Erro 4xx nao conta (e problema do envio/certificado). */
function sefazIndisponivel(resp: Awaited<ReturnType<typeof chamarSefaz>>): boolean {
  if (!resp.ok) return Boolean(resp.timeout) || resp.http === undefined || resp.http >= 500;
  return !elemento(resp.xml, "protNFe") && STATUS_PARALISADO.has(tag(resp.xml, "cStat") ?? "");
}

async function salvarConfig(lojaId: number, chave: string, valor: string): Promise<void> {
  await db.insert(configuracoes).values({ loja_id: lojaId, chave, valor }).onConflictDoUpdate({ target: [configuracoes.loja_id, configuracoes.chave], set: { valor } });
}

/** Desde quando a loja esta emitindo em contingencia (null = normal). */
async function contingenciaDesde(lojaId: number): Promise<Date | null> {
  const valor = await getConfig(lojaId, CHAVE_CONTINGENCIA, "");
  const data = valor ? new Date(valor) : null;
  return data && !Number.isNaN(data.getTime()) ? data : null;
}

async function marcarContingencia(lojaId: number, desde: Date | null): Promise<void> {
  await salvarConfig(lojaId, CHAVE_CONTINGENCIA, desde ? desde.toISOString() : "");
}

/** dhEmi, dhCont e xJust de uma NFC-e de contingencia guardada. */
function contingenciaDoXml(xml: string): { dhEmi: Date; dhCont: Date; xJust: string } | null {
  const dhEmi = tag(xml, "dhEmi");
  const dhCont = tag(xml, "dhCont");
  if (!dhEmi || !dhCont) return null;
  return { dhEmi: new Date(dhEmi), dhCont: new Date(dhCont), xJust: tag(xml, "xJust") ?? JUSTIFICATIVA_CONTINGENCIA };
}

function ambienteDaNota(nota: NotaFiscal, dados: DadosFiscais): Ambiente {
  return Number(nota.xml_autorizado?.match(/<tpAmb>(\d)<\/tpAmb>/)?.[1] ?? ambienteDe(dados)) as Ambiente;
}

/**
 * Transmissao da contingencia voltou 539 (numero ja autorizado com outra chave): se a outra e a
 * tentativa NORMAL deste mesmo pedido (sem resposta na hora, mas autorizada), adota ela — o XML e
 * refeito a partir do de contingencia e so e aceito se o digest bater com o digVal do protocolo.
 */
async function adotarNormalAutorizada(pedidoId: number, xmlContingencia: string, cert: CertificadoA1, ambiente: Ambiente, uf: string, csc: { id: string; codigo: string } | null): Promise<NotaFiscal | null> {
  const normal = nfceNormalDaContingencia(xmlContingencia, cert, ambiente, uf, csc);
  if (!normal) return null;
  const resp = await chamarSefaz(uf, ambiente, "consultaProtocolo", xmlConsultaProtocolo(normal.chave, ambiente), cert);
  if (!resp.ok) return null;
  const prot = elemento(resp.xml, "protNFe");
  if (!prot || !STATUS_AUTORIZADO.has(tag(prot, "cStat") ?? "") || tag(prot, "digVal") !== normal.digest) return null;
  const r = interpretarRetorno(resp.xml, normal.xml);
  const [nota] = await db
    .update(notasFiscais)
    .set({ ...comLinks(r.patch, pedidoId), chave: normal.chave, atualizado_em: new Date().toISOString() })
    .where(eq(notasFiscais.pedido_id, pedidoId))
    .returning();
  return nota;
}

type ContextoLoja = { dados: DadosFiscais; cert: CertificadoA1; uf: string; csc: { id: string; codigo: string } | null; simularFora: boolean };

async function contextoLoja(lojaId: number): Promise<ContextoLoja | null> {
  const [dados] = await db.select().from(dadosFiscaisLoja).where(eq(dadosFiscaisLoja.loja_id, lojaId)).limit(1);
  const cert = await carregarCertificado(lojaId);
  if (!dados || !cert.ok) return null;
  const uf = (await getConfig(lojaId, "loja_estado", "")).toUpperCase();
  const csc = dados.id_codigo_seguranca_contribuinte && dados.codigo_seguranca_contribuinte ? { id: dados.id_codigo_seguranca_contribuinte, codigo: dados.codigo_seguranca_contribuinte } : null;
  return { dados, cert: cert.cert, uf, csc, simularFora: (await getConfig(lojaId, CHAVE_SIMULAR_FORA, "")) === "1" };
}

type ResultadoTransmissaoNota = "autorizada" | "rejeitada" | "pendente" | "sefaz_fora";

/** Transmite UMA nota de contingencia (o XML assinado guardado) e grava o resultado. */
async function transmitirNotaContingencia(nota: NotaFiscal, ctx: ContextoLoja): Promise<ResultadoTransmissaoNota> {
  if (nota.status !== "contingencia" || !nota.xml_autorizado) return "pendente";
  const ambiente = ambienteDaNota(nota, ctx.dados);
  const gravar = async (patch: Partial<NotaFiscal>) => {
    await db.update(notasFiscais).set({ ...patch, atualizado_em: new Date().toISOString() }).where(eq(notasFiscais.pedido_id, nota.pedido_id));
  };

  if (ctx.simularFora && ambiente === 2) return "sefaz_fora";
  const resp = await chamarSefaz(ctx.uf, ambiente, "autorizacao", envelopeLote(nota.xml_autorizado, idLote()), ctx.cert, TIMEOUT_TRANSMISSAO_MS);
  if (sefazIndisponivel(resp)) return "sefaz_fora";
  if (!resp.ok) {
    await gravar({ mensagem_erro: `${MENSAGEM_CONTINGENCIA} Última tentativa: ${resp.erro}` });
    return "pendente";
  }

  const r = interpretarRetorno(resp.xml, nota.xml_autorizado);
  if (r.cStat === "204") {
    // Ja transmitida antes (resposta perdida): a consulta traz o protocolo.
    const atualizada = await consultarNfceProprio(nota, ctx);
    return atualizada?.status === "concluido" ? "autorizada" : "pendente";
  }
  if (r.cStat === "539") {
    const adotada = await adotarNormalAutorizada(nota.pedido_id, nota.xml_autorizado, ctx.cert, ambiente, ctx.uf, ctx.csc);
    if (adotada) return "autorizada";
  }
  if (r.patch.status === "concluido") {
    await gravar(comLinks(r.patch, nota.pedido_id));
    return "autorizada";
  }
  if (r.patch.status === "processando") {
    await gravar({ status: "processando", mensagem_erro: "Contingência recebida pela SEFAZ, em processamento." });
    return "pendente";
  }
  await gravar({ ...r.patch, mensagem_erro: mensagemRejeicaoContingencia(r.patch.mensagem_erro) });
  return "rejeitada";
}

export type ResultadoTransmissao = { autorizadas: number; rejeitadas: number; pendentes: number; sefazFora: boolean };

/**
 * Transmite as notas de contingencia da loja (mais antigas primeiro) e reconsulta as que ficaram
 * "processando" ha mais de 2 min. Para na primeira resposta de SEFAZ fora.
 */
export async function transmitirContingenciasLoja(lojaId: number, limite = 20): Promise<ResultadoTransmissao> {
  const resultado: ResultadoTransmissao = { autorizadas: 0, rejeitadas: 0, pendentes: 0, sefazFora: false };
  const doisMinutos = new Date(Date.now() - 120_000).toISOString();
  const notas = await db
    .select()
    .from(notasFiscais)
    .where(
      and(
        eq(notasFiscais.loja_id, lojaId),
        eq(notasFiscais.provedor, "proprio"),
        or(eq(notasFiscais.status, "contingencia"), and(eq(notasFiscais.status, "processando"), lt(notasFiscais.atualizado_em, doisMinutos)))
      )
    )
    .orderBy(asc(notasFiscais.criado_em))
    .limit(limite);
  if (notas.length === 0) return resultado;

  const ctx = await contextoLoja(lojaId);
  if (!ctx) return { ...resultado, pendentes: notas.length };
  await salvarConfig(lojaId, CHAVE_ULTIMA_TRANSMISSAO, new Date().toISOString());

  for (const nota of notas) {
    if (nota.status === "processando") {
      const atualizada = await consultarNfceProprio(nota, ctx);
      if (atualizada?.status === "concluido") resultado.autorizadas++;
      else if (atualizada?.status === "rejeitado" || atualizada?.status === "denegado") resultado.rejeitadas++;
      continue;
    }
    const r = await transmitirNotaContingencia(nota, ctx);
    if (r === "sefaz_fora") {
      resultado.sefazFora = true;
      break;
    }
    if (r === "autorizada") resultado.autorizadas++;
    if (r === "rejeitada") resultado.rejeitadas++;
  }

  if (!resultado.sefazFora && (await contingenciaDesde(lojaId))) await marcarContingencia(lojaId, null);
  resultado.pendentes = await contarPendentes(lojaId);
  return resultado;
}

async function contarPendentes(lojaId: number): Promise<number> {
  const [linha] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(notasFiscais)
    .where(and(eq(notasFiscais.loja_id, lojaId), eq(notasFiscais.provedor, "proprio"), eq(notasFiscais.status, "contingencia")));
  return linha?.n ?? 0;
}

/** Cron: transmite as pendentes de todas as lojas do emissor proprio. */
export async function transmitirContingenciasTodas(): Promise<{ lojas: number } & Omit<ResultadoTransmissao, "sefazFora">> {
  const lojas = await db
    .selectDistinct({ lojaId: notasFiscais.loja_id })
    .from(notasFiscais)
    .where(and(eq(notasFiscais.provedor, "proprio"), inArray(notasFiscais.status, ["contingencia", "processando"])));
  const total = { lojas: lojas.length, autorizadas: 0, rejeitadas: 0, pendentes: 0 };
  for (const { lojaId } of lojas) {
    try {
      const r = await transmitirContingenciasLoja(lojaId, 50);
      total.autorizadas += r.autorizadas;
      total.rejeitadas += r.rejeitadas;
      total.pendentes += r.pendentes;
    } catch (e) {
      console.error(`[nfce-contingencia] loja ${lojaId}:`, e);
    }
  }
  return total;
}

/**
 * Monitor do painel: transmite se houver pendente e a ultima tentativa da loja foi ha mais de 90 s
 * (varias abas abertas nao multiplicam as chamadas a SEFAZ).
 */
export async function sincronizarContingenciasLoja(lojaId: number): Promise<ResultadoTransmissao | null> {
  const [pendentes, processando] = await Promise.all([
    contarPendentes(lojaId),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(notasFiscais)
      .where(and(eq(notasFiscais.loja_id, lojaId), eq(notasFiscais.provedor, "proprio"), eq(notasFiscais.status, "processando")))
      .then((l) => l[0]?.n ?? 0),
  ]);
  if (pendentes + processando === 0) return null;
  const ultima = new Date(await getConfig(lojaId, CHAVE_ULTIMA_TRANSMISSAO, "")).getTime();
  if (!Number.isNaN(ultima) && Date.now() - ultima < 90_000) return { autorizadas: 0, rejeitadas: 0, pendentes, sefazFora: false };
  return transmitirContingenciasLoja(lojaId);
}

export type ResumoContingencia = {
  emContingenciaDesde: string | null;
  /** Teste ligado no superadmin: a SEFAZ e tratada como fora do ar (so em homologacao). */
  simulacao: boolean;
  pendentes: number;
  /** criado_em (hora da loja) da pendente mais antiga — prazo de 24 h pra transmitir. */
  maisAntiga: string | null;
  rejeitadas: { pedidoId: number; pedidoCodigo: string | null; numero: string | null; mensagem: string | null }[];
};

/** Painel da tela de NFC-e: contingencia ativa, pendentes de envio e contingencias rejeitadas a corrigir. */
export async function resumoContingencia(lojaId: number): Promise<ResumoContingencia> {
  const [desde, simulacao, pend, rejeitadas] = await Promise.all([
    contingenciaDesde(lojaId),
    getConfig(lojaId, CHAVE_SIMULAR_FORA, "").then((v) => v === "1"),
    db
      .select({ n: sql<number>`count(*)::int`, maisAntiga: sql<string | null>`min(${notasFiscais.criado_em})::text` })
      .from(notasFiscais)
      .where(and(eq(notasFiscais.loja_id, lojaId), eq(notasFiscais.provedor, "proprio"), eq(notasFiscais.status, "contingencia"))),
    db
      .select({ pedidoId: notasFiscais.pedido_id, pedidoCodigo: pedidos.codigo, numero: notasFiscais.numero, mensagem: notasFiscais.mensagem_erro })
      .from(notasFiscais)
      .leftJoin(pedidos, eq(pedidos.id, notasFiscais.pedido_id))
      .where(
        and(
          eq(notasFiscais.loja_id, lojaId),
          eq(notasFiscais.provedor, "proprio"),
          inArray(notasFiscais.status, ["rejeitado", "erro"]),
          sql`substring(${notasFiscais.chave} from 35 for 1) = '9'`
        )
      )
      .orderBy(asc(notasFiscais.criado_em))
      .limit(30),
  ]);
  return { emContingenciaDesde: desde?.toISOString() ?? null, simulacao, pendentes: pend[0]?.n ?? 0, maisAntiga: pend[0]?.maisAntiga ?? null, rejeitadas };
}

/** Nota autorizada ganha os links de DANFE/XML (gerados na hora a partir do XML guardado). */
function comLinks(patch: Partial<NotaFiscal>, pedidoId: number): Partial<NotaFiscal> {
  if (patch.status !== "concluido") return patch;
  return { ...patch, pdf_url: `/api/nfce/danfe?pedidoId=${pedidoId}`, xml_url: `/api/nfce/xml?pedidoId=${pedidoId}` };
}

type Interpretado = { cStat: string; patch: Partial<NotaFiscal> };

/** Le o retEnviNFe (ou retConsSitNFe) e devolve o patch da nota. `nfeXml` e o XML assinado enviado, pra montar o nfeProc. */
function interpretarRetorno(xmlResposta: string, nfeXml: string | null): Interpretado {
  const prot = elemento(xmlResposta, "protNFe");
  if (!prot) {
    const cStat = tag(xmlResposta, "cStat") ?? "";
    const xMotivo = tag(xmlResposta, "xMotivo") ?? "Resposta inesperada da SEFAZ.";
    // 103/105: lote recebido/em processamento (assincrono) — consultar depois pela chave.
    if (cStat === "103" || cStat === "105") return { cStat, patch: { status: "processando", mensagem_erro: null } };
    return { cStat, patch: { status: "rejeitado", mensagem_erro: `${cStat} - ${xMotivo}` } };
  }

  const cStat = tag(prot, "cStat") ?? "";
  const xMotivo = tag(prot, "xMotivo") ?? "";
  const nProt = tag(prot, "nProt");

  if (STATUS_AUTORIZADO.has(cStat)) {
    const protNormalizado = prot.replace(/^<protNFe(?![^>]*xmlns)/, `<protNFe xmlns="${NS_NFE}"`);
    return {
      cStat,
      patch: { status: "concluido", protocolo: nProt, mensagem_erro: null, ...(nfeXml ? { xml_autorizado: montarNfeProc(nfeXml, protNormalizado) } : {}) },
    };
  }
  if (STATUS_DENEGADO.has(cStat)) return { cStat, patch: { status: "denegado", protocolo: nProt, mensagem_erro: `${cStat} - ${xMotivo}` } };
  return { cStat, patch: { status: "rejeitado", mensagem_erro: `${cStat} - ${xMotivo}` } };
}

/** Extrai o <NFe> assinado do que esta guardado (XML enviado ou nfeProc). */
function nfeDoXmlGuardado(xml: string | null): string | null {
  return xml ? elemento(xml, "NFe") : null;
}

/** Consulta a situacao da nota pela chave e grava. Devolve a nota atualizada (ou null se nao der pra consultar). */
export async function atualizarNfceProprio(pedidoId: number): Promise<NotaFiscal | null> {
  const [nota] = await db.select().from(notasFiscais).where(eq(notasFiscais.pedido_id, pedidoId)).limit(1);
  if (!nota?.chave) return null;
  const ctx = await contextoLoja(nota.loja_id);
  if (!ctx) return null;

  // Contingencia aguardando envio: "Atualizar status" = transmitir agora.
  if (nota.status === "contingencia") {
    await transmitirNotaContingencia(nota, ctx);
    const [atualizada] = await db.select().from(notasFiscais).where(eq(notasFiscais.pedido_id, pedidoId)).limit(1);
    return atualizada ?? nota;
  }
  return consultarNfceProprio(nota, ctx);
}

async function consultarNfceProprio(nota: NotaFiscal, ctx: ContextoLoja): Promise<NotaFiscal | null> {
  if (!nota.chave) return null;
  const pedidoId = nota.pedido_id;
  // Ambiente da NOTA (pode ter sido emitida antes de a loja trocar de ambiente).
  const ambiente = ambienteDaNota(nota, ctx.dados);
  const resp = await chamarSefaz(ctx.uf, ambiente, "consultaProtocolo", xmlConsultaProtocolo(nota.chave, ambiente), ctx.cert);
  if (!resp.ok) return null;

  const cStat = tag(resp.xml, "cStat") ?? "";
  let patch: Partial<NotaFiscal>;
  if (cStat === "217") {
    // Contingencia que a SEFAZ ainda nao tem: volta pra fila de transmissao (o DANFE ja foi entregue).
    patch =
      nota.chave.slice(34, 35) === "9"
        ? { status: "contingencia", mensagem_erro: MENSAGEM_CONTINGENCIA, pdf_url: `/api/nfce/danfe?pedidoId=${pedidoId}` }
        : { status: "erro", mensagem_erro: "A SEFAZ não recebeu esta nota. Emita novamente." };
  } else if (cStat === "101" || cStat === "135" || cStat === "155") {
    const procEvento = elemento(resp.xml, "procEventoNFe");
    patch = { status: "cancelado", ...(procEvento ? { xml_cancelamento: procEvento } : {}) };
    if (nota.status !== "concluido" && nota.status !== "cancelado") {
      const r = interpretarRetorno(resp.xml, nfeDoXmlGuardado(nota.xml_autorizado));
      patch = { ...r.patch, ...patch };
    }
  } else {
    // Nota ja concluida nao tem o nfeProc remontado (ja esta guardado).
    patch = nota.status === "concluido" ? {} : interpretarRetorno(resp.xml, nfeDoXmlGuardado(nota.xml_autorizado)).patch;
  }

  if (Object.keys(patch).length === 0) return nota;
  const [atualizada] = await db.update(notasFiscais).set({ ...comLinks(patch, pedidoId), atualizado_em: new Date().toISOString() }).where(eq(notasFiscais.pedido_id, pedidoId)).returning();
  return atualizada;
}

export async function cancelarNfceProprio(nota: NotaFiscal, justificativa: string): Promise<Resultado> {
  const just = justificativa.trim();
  if (just.length < 15) return { ok: false, erro: "A justificativa do cancelamento precisa ter pelo menos 15 caracteres." };
  if (!nota.chave || !nota.protocolo) return { ok: false, erro: "Nota sem chave/protocolo de autorização." };

  const cert = await carregarCertificado(nota.loja_id);
  if (!cert.ok) return cert;
  const cfg = await getConfigs(nota.loja_id, ["loja_estado", "loja_cnpj"]);
  const ambiente = Number(nota.xml_autorizado?.match(/<tpAmb>(\d)<\/tpAmb>/)?.[1] ?? 2) as Ambiente;

  const { envio, evento } = xmlCancelamento(
    { chave: nota.chave, protocolo: nota.protocolo, justificativa: just, cnpj: cfg.loja_cnpj, ambiente, uf: cfg.loja_estado, data: new Date() },
    cert.cert
  );
  const resp = await chamarSefaz(cfg.loja_estado, ambiente, "recepcaoEvento", envio, cert.cert);
  if (!resp.ok) return { ok: false, erro: resp.erro };

  const retEvento = elemento(resp.xml, "retEvento");
  const cStat = (retEvento && tag(retEvento, "cStat")) ?? tag(resp.xml, "cStat") ?? "";
  const xMotivo = (retEvento && tag(retEvento, "xMotivo")) ?? tag(resp.xml, "xMotivo") ?? "";
  if (cStat !== "135" && cStat !== "155") return { ok: false, erro: `${cStat} - ${xMotivo}` };

  const retNormalizado = retEvento!.replace(/^<retEvento(?![^>]*xmlns)/, `<retEvento xmlns="${NS_NFE}"`);
  const procEvento = `<?xml version="1.0" encoding="UTF-8"?><procEventoNFe xmlns="${NS_NFE}" versao="1.00">${evento}${retNormalizado}</procEventoNFe>`;
  await db.update(notasFiscais).set({ status: "cancelado", xml_cancelamento: procEvento, xml_cancelamento_url: `/api/nfce/xml?pedidoId=${nota.pedido_id}&tipo=cancelamento`, atualizado_em: new Date().toISOString() }).where(eq(notasFiscais.pedido_id, nota.pedido_id));
  return { ok: true };
}

// ---------- inutilizacao de numeracao ----------
/*
 * Numero reservado que nunca vai ter nota autorizada (pulado por falha, rejeitada abandonada,
 * contingencia trocada por outro numero) precisa ser inutilizado na SEFAZ. A tela de NFC-e lista
 * as lacunas da serie/ambiente atuais (do numero inicial ate o ultimo reservado) e envia o pedido.
 * Numero com nota autorizada, cancelada, denegada, em contingencia ou processando nunca entra.
 */

const STATUS_NUMERO_USADO = new Set<string>(["concluido", "cancelado", "denegado", "contingencia", "processando"]);
const MAX_FAIXA_INUTILIZAR = 10_000;
/** Lacunas olhadas no maximo nos ultimos N numeros reservados (a lista fica leve). */
const JANELA_LACUNAS = 20_000;

export type FaixaNumeracao = { inicial: number; final: number };
export type NumeroRejeitado = { numero: number; pedidoId: number; pedidoCodigo: string | null; pedidoCancelado: boolean; mensagem: string | null };
export type InutilizacaoFeita = { id: number; serie: number; inicial: number; final: number; justificativa: string; protocolo: string; criadoEm: string };
export type ResumoInutilizacao = {
  ambiente: Ambiente;
  serie: number;
  /** Numeros sem nota nenhuma, agrupados em faixas. */
  semNota: FaixaNumeracao[];
  /** Notas rejeitadas/com erro ainda com numero (podem ser reemitidas ou inutilizadas). */
  rejeitadas: NumeroRejeitado[];
  historico: InutilizacaoFeita[];
};

function faixas(numeros: number[]): FaixaNumeracao[] {
  const out: FaixaNumeracao[] = [];
  for (const n of numeros) {
    const ultima = out[out.length - 1];
    if (ultima && ultima.final === n - 1) ultima.final = n;
    else out.push({ inicial: n, final: n });
  }
  return out;
}

async function notasDaSerie(lojaId: number, ambiente: Ambiente, serie: number, ate?: { inicial: number; final: number }) {
  const linhas = await db
    .select({ numero: notasFiscais.numero, status: notasFiscais.status, pedidoId: notasFiscais.pedido_id, pedidoCodigo: pedidos.codigo, pedidoStatus: pedidos.status, mensagem: notasFiscais.mensagem_erro })
    .from(notasFiscais)
    .leftJoin(pedidos, eq(pedidos.id, notasFiscais.pedido_id))
    .where(
      and(
        eq(notasFiscais.loja_id, lojaId),
        eq(notasFiscais.provedor, "proprio"),
        eq(notasFiscais.serie, String(serie)),
        sql`${notasFiscais.numero} is not null`,
        sql`${notasFiscais.xml_autorizado} like ${`%<tpAmb>${ambiente}</tpAmb>%`}`,
        ...(ate ? [sql`${notasFiscais.numero}::int between ${ate.inicial} and ${ate.final}`] : [])
      )
    );
  return linhas.map((l) => ({ ...l, numero: Number(l.numero) })).filter((l) => Number.isInteger(l.numero) && l.numero > 0);
}

async function inutilizacoesDaSerie(lojaId: number, ambiente: Ambiente, serie: number) {
  return db
    .select()
    .from(nfceInutilizacoes)
    .where(and(eq(nfceInutilizacoes.loja_id, lojaId), eq(nfceInutilizacoes.ambiente, ambiente), eq(nfceInutilizacoes.serie, serie)))
    .orderBy(desc(nfceInutilizacoes.criado_em));
}

export async function resumoInutilizacao(lojaId: number): Promise<ResumoInutilizacao | null> {
  const [dados] = await db.select().from(dadosFiscaisLoja).where(eq(dadosFiscaisLoja.loja_id, lojaId)).limit(1);
  if (!dados) return null;
  const ambiente = ambienteDe(dados);
  const serie = dados.serie_nfce;
  const proximo = proximoNumeroAtual(dados);
  const inicio = Math.max(dados.numero_inicial_nfce, proximo - JANELA_LACUNAS);

  const [notas, inutilizadas] = await Promise.all([notasDaSerie(lojaId, ambiente, serie), inutilizacoesDaSerie(lojaId, ambiente, serie)]);
  const porNumero = new Map(notas.map((n) => [n.numero, n]));
  const inutilizado = (n: number) => inutilizadas.some((i) => n >= i.numero_inicial && n <= i.numero_final);

  const semNota: number[] = [];
  const rejeitadas: NumeroRejeitado[] = [];
  for (let n = inicio; n < proximo; n++) {
    if (inutilizado(n)) continue;
    const nota = porNumero.get(n);
    if (!nota) semNota.push(n);
    else if (!STATUS_NUMERO_USADO.has(nota.status)) {
      rejeitadas.push({ numero: n, pedidoId: nota.pedidoId, pedidoCodigo: nota.pedidoCodigo ?? null, pedidoCancelado: nota.pedidoStatus === "cancelado", mensagem: nota.mensagem });
    }
  }

  return {
    ambiente,
    serie,
    semNota: faixas(semNota),
    rejeitadas,
    historico: inutilizadas.slice(0, 50).map((i) => ({ id: i.id, serie: i.serie, inicial: i.numero_inicial, final: i.numero_final, justificativa: i.justificativa, protocolo: i.protocolo, criadoEm: i.criado_em })),
  };
}

/** Pede a inutilizacao da faixa na SEFAZ (serie e ambiente atuais da loja) e guarda o procInutNFe. */
export async function inutilizarNumeracao(lojaId: number, p: { inicial: number; final: number; justificativa: string }): Promise<Resultado<{ protocolo: string }>> {
  const just = p.justificativa.trim().replace(/\s+/g, " ");
  if (!Number.isInteger(p.inicial) || !Number.isInteger(p.final) || p.inicial < 1 || p.final > 999_999_999) return { ok: false, erro: "Informe números válidos." };
  if (p.final < p.inicial) return { ok: false, erro: "O número final não pode ser menor que o inicial." };
  if (p.final - p.inicial + 1 > MAX_FAIXA_INUTILIZAR) return { ok: false, erro: `Inutilize no máximo ${MAX_FAIXA_INUTILIZAR.toLocaleString("pt-BR")} números por vez.` };
  if (just.length < 15 || just.length > 255) return { ok: false, erro: "A justificativa precisa ter entre 15 e 255 caracteres." };

  const ctx = await contextoLoja(lojaId);
  if (!ctx) return { ok: false, erro: "Cadastro fiscal ou certificado da loja não encontrado." };
  const ambiente = ambienteDe(ctx.dados);
  const serie = ctx.dados.serie_nfce;
  if (ctx.simularFora && ambiente === 2) return { ok: false, erro: "SEFAZ fora do ar (simulação de teste ligada). Desligue o teste para inutilizar." };

  // Nenhum numero da faixa pode ter nota que vale (ou que ainda vai valer).
  const faixa = { inicial: p.inicial, final: p.final };
  const notas = await notasDaSerie(lojaId, ambiente, serie, faixa);
  const usados = notas.filter((n) => STATUS_NUMERO_USADO.has(n.status)).map((n) => n.numero);
  if (usados.length > 0) {
    return { ok: false, erro: `A faixa tem número com nota emitida, em contingência ou em processamento: ${usados.slice(0, 10).join(", ")}${usados.length > 10 ? "…" : ""}.` };
  }
  const jaFeitas = (await inutilizacoesDaSerie(lojaId, ambiente, serie)).filter((i) => i.numero_inicial <= p.final && i.numero_final >= p.inicial);
  if (jaFeitas.length > 0) return { ok: false, erro: `Parte da faixa já foi inutilizada (${jaFeitas[0].numero_inicial} a ${jaFeitas[0].numero_final}).` };

  const cnpj = (await getConfig(lojaId, "loja_cnpj", "")).replace(/\D/g, "");
  const agora = new Date();
  const ano = Number(dataHoraSefaz(agora, configUf(ctx.uf).offset).slice(0, 4));
  let envio: string;
  try {
    envio = xmlInutilizacao({ cnpj, ambiente, uf: ctx.uf, ano, serie, inicial: p.inicial, final: p.final, justificativa: just }, ctx.cert);
  } catch (e) {
    return { ok: false, erro: (e as Error).message };
  }

  const resp = await chamarSefaz(ctx.uf, ambiente, "inutilizacao", envio, ctx.cert);
  if (!resp.ok) return { ok: false, erro: resp.timeout ? "A SEFAZ não respondeu. Tente de novo em instantes." : resp.erro };
  const ret = elemento(resp.xml, "retInutNFe");
  const inf = ret ? elemento(ret, "infInut") : null;
  const cStat = (inf && tag(inf, "cStat")) ?? tag(resp.xml, "cStat") ?? "";
  const xMotivo = (inf && tag(inf, "xMotivo")) ?? tag(resp.xml, "xMotivo") ?? "Resposta inesperada da SEFAZ.";
  const protocolo = inf ? tag(inf, "nProt") : null;
  if (cStat !== "102" || !ret || !protocolo) return { ok: false, erro: `${cStat} - ${xMotivo}` };

  const retNormalizado = ret.replace(/^<retInutNFe(?![^>]*xmlns)/, `<retInutNFe xmlns="${NS_NFE}"`);
  await db.insert(nfceInutilizacoes).values({
    loja_id: lojaId,
    ambiente,
    serie,
    numero_inicial: p.inicial,
    numero_final: p.final,
    justificativa: just,
    protocolo,
    xml: montarProcInut(envio, retNormalizado),
    criado_em: await timestampLoja(lojaId),
  });

  // Notas rejeitadas da faixa perdem o numero: "Reemitir" passa a usar um numero novo.
  for (const n of notas) {
    await db
      .update(notasFiscais)
      .set({ numero: null, chave: null, mensagem_erro: `Número ${n.numero} inutilizado na SEFAZ. ${n.mensagem ?? ""}`.trim(), atualizado_em: new Date().toISOString() })
      .where(eq(notasFiscais.pedido_id, n.pedidoId));
  }

  // Faixa a frente do contador: pula, pra nunca reservar numero inutilizado.
  const coluna = ambiente === 1 ? dadosFiscaisLoja.proximo_numero_nfce_producao : dadosFiscaisLoja.proximo_numero_nfce_homologacao;
  const campo = ambiente === 1 ? "proximo_numero_nfce_producao" : "proximo_numero_nfce_homologacao";
  await db
    .update(dadosFiscaisLoja)
    .set({ [campo]: sql`GREATEST(COALESCE(${coluna}, ${dadosFiscaisLoja.numero_inicial_nfce}), ${p.final + 1})` })
    .where(eq(dadosFiscaisLoja.loja_id, lojaId));

  return { ok: true, protocolo };
}

/** procInutNFe guardado (download do XML). */
export async function xmlInutilizacaoGuardado(lojaId: number, id: number): Promise<{ xml: string; nome: string } | null> {
  const [i] = await db
    .select()
    .from(nfceInutilizacoes)
    .where(and(eq(nfceInutilizacoes.id, id), eq(nfceInutilizacoes.loja_id, lojaId)))
    .limit(1);
  return i ? { xml: i.xml, nome: `inutilizacao-serie${i.serie}-${i.numero_inicial}-${i.numero_final}.xml` } : null;
}
