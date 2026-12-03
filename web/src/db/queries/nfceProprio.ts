import "server-only";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { certificadosFiscais, clientes, dadosFiscaisLoja, notasFiscais, pedidoPagamentos, pedidos } from "@/db/schema";
import { getConfigs } from "@/db/queries/config";
import { itensFiscaisDoPedido } from "@/db/queries/nfceItens";
import { aliquotasIbpt } from "@/db/queries/ibpt";
import { timestampLoja } from "@/db/queries/tempo";
import { cifrar, decifrar, chaveCertificadoConfigurada } from "@/lib/nfceProprio/cripto";
import { lerCertificadoA1, type CertificadoA1 } from "@/lib/nfceProprio/certificado";
import { chamarSefaz, elemento, tag } from "@/lib/nfceProprio/soap";
import { configUf, UFS_SUPORTADAS, type Ambiente } from "@/lib/nfceProprio/webservices";
import {
  envelopeLote,
  gerarCNF,
  gerarNfce,
  montarNfeProc,
  NS_NFE,
  xmlCancelamento,
  xmlConsultaProtocolo,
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
 * o resultado. Se a SEFAZ nao responder, a nota fica "processando" com a chave; o
 * "Atualizar status" consulta pela chave e recupera o protocolo.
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
  const agora = new Date();

  // Retentativa de nota rejeitada/com erro: reaproveita numero e cNF (mesma chave, se
  // no mesmo mes) — a rejeicao nao consome o numero, e se a tentativa anterior na
  // verdade foi autorizada (timeout), a SEFAZ responde "duplicidade" e recuperamos.
  const reaproveitar =
    notaExistente?.provedor === "proprio" &&
    (notaExistente.status === "rejeitado" || notaExistente.status === "erro") &&
    notaExistente.numero &&
    notaExistente.chave &&
    notaExistente.serie === String(dadosFiscais.serie_nfce) &&
    notaExistente.chave.slice(20, 22) === "65" &&
    notaExistente.chave.slice(34, 35) === "1" &&
    (notaExistente.xml_autorizado ?? "").includes(`<tpAmb>${ambiente}</tpAmb>`);

  let numero = reaproveitar ? Number(notaExistente!.numero) : await reservarNumero(lojaId, ambiente);
  let cNF = reaproveitar ? notaExistente!.chave!.slice(35, 43) : gerarCNF();

  const valoresBase = { loja_id: lojaId, pedido_id: pedidoId, id_integracao: String(pedidoId), provedor: "proprio" as const };

  for (let tentativa = 0; tentativa < 2; tentativa++) {
    let gerada;
    try {
      gerada = gerarNfce(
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
          dataEmissao: agora,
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
          csc: dadosFiscais.id_codigo_seguranca_contribuinte && dadosFiscais.codigo_seguranca_contribuinte ? { id: dadosFiscais.id_codigo_seguranca_contribuinte, codigo: dadosFiscais.codigo_seguranca_contribuinte } : null,
        },
        cert.cert
      );
    } catch (e) {
      return { ok: false, erro: (e as Error).message };
    }

    // Grava ANTES de enviar: se a resposta se perder, a chave e o XML assinado ficam
    // salvos pra consulta posterior.
    const pendente = {
      status: "processando" as const,
      numero: String(numero),
      serie: String(dadosFiscais.serie_nfce),
      chave: gerada.chave,
      protocolo: null,
      mensagem_erro: null,
      xml_autorizado: gerada.xml,
      xml_cancelamento: null,
      pdf_url: null,
      xml_url: null,
      xml_cancelamento_url: null,
      atualizado_em: new Date().toISOString(),
    };
    const existe = await db.select({ id: notasFiscais.id }).from(notasFiscais).where(eq(notasFiscais.pedido_id, pedidoId)).limit(1);
    if (existe.length > 0) await db.update(notasFiscais).set({ ...pendente, provedor: "proprio" }).where(eq(notasFiscais.pedido_id, pedidoId));
    else await db.insert(notasFiscais).values({ ...valoresBase, criado_em: await timestampLoja(lojaId), ...pendente });

    const resp = await chamarSefaz(uf, ambiente, "autorizacao", envelopeLote(gerada.xml, String(Date.now()).slice(-15)), cert.cert);
    if (!resp.ok) {
      const patch = resp.timeout
        ? { mensagem_erro: "A SEFAZ não respondeu. Use \"Atualizar status\" em instantes para confirmar se a nota foi autorizada." }
        : { status: "erro" as const, mensagem_erro: resp.erro };
      const [nota] = await db.update(notasFiscais).set({ ...patch, atualizado_em: new Date().toISOString() }).where(eq(notasFiscais.pedido_id, pedidoId)).returning();
      return resp.timeout ? { ok: true, nota } : { ok: false, erro: resp.erro };
    }

    const resultado = interpretarRetorno(resp.xml, gerada.xml);

    // 539: numero ja usado por outra nota autorizada com chave diferente -> pega outro numero e tenta de novo.
    if (resultado.cStat === "539" && tentativa === 0) {
      numero = await reservarNumero(lojaId, ambiente);
      cNF = gerarCNF();
      continue;
    }
    // 204: esta mesma chave ja foi autorizada (tentativa anterior sem resposta) -> busca o protocolo.
    if (resultado.cStat === "204") {
      const nota = await atualizarNfceProprio(pedidoId);
      if (nota) return { ok: true, nota };
    }

    const [nota] = await db.update(notasFiscais).set({ ...comLinks(resultado.patch, pedidoId), atualizado_em: new Date().toISOString() }).where(eq(notasFiscais.pedido_id, pedidoId)).returning();
    if (nota.status === "rejeitado" || nota.status === "erro") return { ok: false, erro: nota.mensagem_erro ?? "Nota rejeitada pela SEFAZ." };
    return { ok: true, nota };
  }

  return { ok: false, erro: "Não foi possível obter um número livre para a nota." };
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

  const [dados] = await db.select().from(dadosFiscaisLoja).where(eq(dadosFiscaisLoja.loja_id, nota.loja_id)).limit(1);
  const cert = await carregarCertificado(nota.loja_id);
  if (!dados || !cert.ok) return null;

  const cfg = await getConfigs(nota.loja_id, ["loja_estado"]);
  // Ambiente da NOTA (pode ter sido emitida antes de a loja trocar de ambiente).
  const ambiente = Number(nota.xml_autorizado?.match(/<tpAmb>(\d)<\/tpAmb>/)?.[1] ?? ambienteDe(dados)) as Ambiente;
  const resp = await chamarSefaz(cfg.loja_estado, ambiente, "consultaProtocolo", xmlConsultaProtocolo(nota.chave, ambiente), cert.cert);
  if (!resp.ok) return null;

  const cStat = tag(resp.xml, "cStat") ?? "";
  let patch: Partial<NotaFiscal>;
  if (cStat === "217") {
    patch = { status: "erro", mensagem_erro: "A SEFAZ não recebeu esta nota. Emita novamente." };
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
