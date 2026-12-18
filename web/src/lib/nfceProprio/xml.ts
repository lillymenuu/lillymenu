import "server-only";
import { createHash, createSign, randomInt } from "crypto";
import { assinar } from "@/lib/nfceProprio/assinatura";
import { configUf, type Ambiente } from "@/lib/nfceProprio/webservices";
import type { CertificadoA1 } from "@/lib/nfceProprio/certificado";

/*
 * Montagem do XML da NFC-e (modelo 65, leiaute 4.00) e dos XMLs auxiliares (status,
 * consulta, cancelamento). Funcoes puras — nada de banco aqui; quem junta os dados do
 * pedido e emissor.ts. A ORDEM das tags segue o schema (nfe_v4.00.xsd): trocar a ordem
 * gera rejeicao 225 (falha no schema).
 */

export const NS_NFE = "http://www.portalfiscal.inf.br/nfe";
export const VERSAO_APLICATIVO = "LillyMenu 1.0";
const TEXTO_HOMOLOGACAO = "NOTA FISCAL EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL";
const TEXTO_HOMOLOGACAO_DEST = "NF-E EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL";

// ---------- helpers de formatacao ----------

/** Escape no formato que o C14N produz pra texto (aspas NAO sao escapadas). */
export function esc(texto: string): string {
  return texto.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Texto livre limpo: sem controle/quebra de linha, espacos colapsados, cortado no limite do schema. */
function txt(texto: string | null | undefined, max: number): string {
  const limpo = String(texto ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return esc(limpo.slice(0, max).trim());
}

const so = (v: string | null | undefined) => String(v ?? "").replace(/\D/g, "");
const arred = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const d2 = (n: number) => arred(n).toFixed(2);
const d4 = (n: number) => (Math.round((n + Number.EPSILON) * 10000) / 10000).toFixed(4);
const t = (nome: string, valor: string) => `<${nome}>${valor}</${nome}>`;

export function dataHoraSefaz(data: Date, offset: string): string {
  const [, sinal, hh, mm] = offset.match(/([+-])(\d{2}):(\d{2})/) ?? ["", "-", "03", "00"];
  const minutos = (sinal === "-" ? -1 : 1) * (Number(hh) * 60 + Number(mm));
  return new Date(data.getTime() + minutos * 60_000).toISOString().slice(0, 19) + offset;
}

// ---------- chave de acesso ----------

function digitoVerificador(base43: string): string {
  let soma = 0;
  let peso = 2;
  for (let i = base43.length - 1; i >= 0; i--) {
    soma += Number(base43[i]) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  const resto = soma % 11;
  return String(resto < 2 ? 0 : 11 - resto);
}

export function gerarCNF(): string {
  return String(randomInt(10_000_000, 99_999_999));
}

/** Mesma chave com outro tipo de emissao (posicao 35) e o digito verificador recalculado. */
export function chaveComTpEmis(chave: string, tpEmis: number): string {
  const base = chave.slice(0, 34) + String(tpEmis) + chave.slice(35, 43);
  return base + digitoVerificador(base);
}

export function montarChave(p: { cUF: string; data: Date; offset: string; cnpj: string; serie: number; numero: number; tpEmis: number; cNF: string }): string {
  const aamm = dataHoraSefaz(p.data, p.offset).slice(2, 7).replace("-", "");
  const base = p.cUF + aamm + p.cnpj.padStart(14, "0") + "65" + String(p.serie).padStart(3, "0") + String(p.numero).padStart(9, "0") + String(p.tpEmis) + p.cNF.padStart(8, "0");
  return base + digitoVerificador(base);
}

// ---------- tipos de entrada ----------

export type EmitenteNfce = {
  cnpj: string;
  ie: string;
  razaoSocial: string;
  nomeFantasia?: string;
  /** 1 = Simples Nacional, 2 = Simples excesso de sublimite, 3 = Regime Normal. */
  crt: 1 | 2 | 3;
  logradouro: string;
  numero: string;
  complemento?: string;
  bairro: string;
  codigoMunicipio: string;
  municipio: string;
  uf: string;
  cep: string;
  fone?: string;
};

export type ItemNfce = {
  codigo: string;
  descricao: string;
  ncm: string;
  cest?: string | null;
  cfop: string;
  unidade: string;
  quantidade: number;
  valorUnitario: number;
  /** Origem da mercadoria (0 = nacional). */
  origem: string;
  /** CSOSN (CRT 1) ou CST do ICMS (CRT 2/3). */
  icmsCst: string;
  icmsAliquota?: number | null;
  icmsReducaoBase?: number | null;
  pisCst: string;
  pisAliquota?: number | null;
  cofinsCst: string;
  cofinsAliquota?: number | null;
  /** Aliquotas aproximadas (%) da tabela IBPT pro valor de tributos da Lei 12.741/2012; null = NCM fora da tabela. */
  tributos?: { federal: number; estadual: number; municipal: number } | null;
};

/** tPag da NF-e: 01 dinheiro, 03 credito, 04 debito, 05 credito loja, 17 PIX, 19 cashback/fidelidade, 99 outros. */
export type PagamentoNfce = { tPag: string; valor: number; descricao?: string };

export type ResponsavelTecnico = { cnpj: string; contato: string; email: string; fone: string };

export type EnderecoDestinatario = {
  logradouro: string;
  numero: string;
  complemento?: string | null;
  bairro: string;
  codigoMunicipio: string;
  municipio: string;
  uf: string;
  cep?: string | null;
};

export type DadosNfce = {
  ambiente: Ambiente;
  emitente: EmitenteNfce;
  serie: number;
  numero: number;
  cNF: string;
  dataEmissao: Date;
  /** 1 = presencial, 4 = entrega em domicilio. */
  indPres: 1 | 4;
  destinatarioCpfCnpj?: string | null;
  destinatarioNome?: string | null;
  /** Endereco de entrega — obrigatorio (com CPF/CNPJ) quando indPres = 4 (rejeicoes 787/788). */
  destinatarioEndereco?: EnderecoDestinatario | null;
  itens: ItemNfce[];
  /** Desconto total da nota (rateado entre os itens). */
  desconto: number;
  /** Acrescimos (taxa de entrega/servico) — vai como vOutro, rateado entre os itens. */
  acrescimo: number;
  pagamentos: PagamentoNfce[];
  troco: number;
  informacoesComplementares?: string;
  /** Fonte das aliquotas de tributos aproximados, ex. "IBPT 26.1.A" (vai no texto da Lei 12.741). */
  fonteTributos?: string | null;
  respTec?: ResponsavelTecnico | null;
  csc?: { id: string; codigo: string } | null;
  /** Contingencia off-line (tpEmis 9): emitida sem a SEFAZ, transmitida depois. `inicio` = dhCont (nao pode ser depois do dhEmi). */
  contingencia?: { inicio: Date; justificativa: string } | null;
};

export const JUSTIFICATIVA_CONTINGENCIA = "SEFAZ indisponivel - sem resposta do servidor de autorizacao da NFC-e";

export type NfceGerada = { xml: string; chave: string; qrCode: string; urlChave: string; valorTotal: number };

// ---------- impostos ----------

function grupoIcms(item: ItemNfce, crt: 1 | 2 | 3, vBC: number): { xml: string; vBC: number; vICMS: number } {
  const orig = t("orig", item.origem || "0");
  const cst = item.icmsCst;

  if (crt === 1) {
    if (["102", "103", "300", "400"].includes(cst)) return { xml: `<ICMSSN102>${orig}${t("CSOSN", cst)}</ICMSSN102>`, vBC: 0, vICMS: 0 };
    if (cst === "500") return { xml: `<ICMSSN500>${orig}${t("CSOSN", cst)}</ICMSSN500>`, vBC: 0, vICMS: 0 };
    if (cst === "900") return { xml: `<ICMSSN900>${orig}${t("CSOSN", cst)}</ICMSSN900>`, vBC: 0, vICMS: 0 };
    throw new Error(`CSOSN ${cst} (produto "${item.descricao}") não é suportado pelo emissor próprio — use 102, 103, 300, 400, 500 ou 900.`);
  }

  if (cst === "00" || cst === "20") {
    if (item.icmsAliquota == null) throw new Error(`Produto "${item.descricao}" com CST ${cst} precisa da alíquota de ICMS cadastrada.`);
    const reducao = cst === "20" ? (item.icmsReducaoBase ?? 0) : 0;
    const base = arred(vBC * (1 - reducao / 100));
    const vICMS = arred((base * item.icmsAliquota) / 100);
    const corpo = orig + t("CST", cst) + t("modBC", "3") + (cst === "20" ? t("pRedBC", d4(reducao)) : "") + t("vBC", d2(base)) + t("pICMS", d4(item.icmsAliquota)) + t("vICMS", d2(vICMS));
    return { xml: `<ICMS${cst}>${corpo}</ICMS${cst}>`, vBC: base, vICMS };
  }
  if (["40", "41", "50"].includes(cst)) return { xml: `<ICMS40>${orig}${t("CST", cst)}</ICMS40>`, vBC: 0, vICMS: 0 };
  if (cst === "60") return { xml: `<ICMS60>${orig}${t("CST", cst)}</ICMS60>`, vBC: 0, vICMS: 0 };
  if (cst === "90") return { xml: `<ICMS90>${orig}${t("CST", cst)}</ICMS90>`, vBC: 0, vICMS: 0 };
  throw new Error(`CST de ICMS ${cst} (produto "${item.descricao}") não é suportado pelo emissor próprio — use 00, 20, 40, 41, 50, 60 ou 90.`);
}

function grupoPisCofins(tipo: "PIS" | "COFINS", cst: string, aliquota: number | null | undefined, vBC: number, descricao: string): { xml: string; valor: number } {
  const p = tipo === "PIS" ? "pPIS" : "pCOFINS";
  const v = tipo === "PIS" ? "vPIS" : "vCOFINS";
  if (cst === "01" || cst === "02") {
    if (aliquota == null) throw new Error(`Produto "${descricao}" com CST ${cst} de ${tipo} precisa da alíquota cadastrada.`);
    const valor = arred((vBC * aliquota) / 100);
    return { xml: `<${tipo}><${tipo}Aliq>${t("CST", cst)}${t("vBC", d2(vBC))}${t(p, d4(aliquota))}${t(v, d2(valor))}</${tipo}Aliq></${tipo}>`, valor };
  }
  if (["04", "05", "06", "07", "08", "09"].includes(cst)) return { xml: `<${tipo}><${tipo}NT>${t("CST", cst)}</${tipo}NT></${tipo}>`, valor: 0 };
  if (Number(cst) >= 49 && Number(cst) <= 99) {
    const aliq = aliquota ?? 0;
    const base = aliq > 0 ? vBC : 0;
    const valor = arred((base * aliq) / 100);
    return { xml: `<${tipo}><${tipo}Outr>${t("CST", cst)}${t("vBC", d2(base))}${t(p, d4(aliq))}${t(v, d2(valor))}</${tipo}Outr></${tipo}>`, valor };
  }
  throw new Error(`CST de ${tipo} ${cst} (produto "${descricao}") não é suportado pelo emissor próprio.`);
}

/** Rateia `total` proporcionalmente a `pesos`, ajustando o centavo de arredondamento no ultimo. */
function ratear(total: number, pesos: number[]): number[] {
  const soma = pesos.reduce((a, b) => a + b, 0);
  if (total <= 0 || soma <= 0) return pesos.map(() => 0);
  const partes = pesos.map((p) => arred((total * p) / soma));
  const diferenca = arred(total - partes.reduce((a, b) => a + b, 0));
  partes[partes.length - 1] = arred(partes[partes.length - 1] + diferenca);
  return partes;
}

// ---------- NFC-e ----------

export function gerarNfce(d: DadosNfce, cert: CertificadoA1): NfceGerada {
  const uf = configUf(d.emitente.uf);
  const e = d.emitente;
  const homologacao = d.ambiente === 2;
  const cont = d.contingencia ?? null;
  const tpEmis = cont ? 9 : 1;
  const chave = montarChave({ cUF: uf.cUF, data: d.dataEmissao, offset: uf.offset, cnpj: so(e.cnpj), serie: d.serie, numero: d.numero, tpEmis, cNF: d.cNF });
  const id = `NFe${chave}`;

  if (d.itens.length === 0) throw new Error("Pedido sem itens.");

  const valoresProd = d.itens.map((i) => arred(i.quantidade * i.valorUnitario));
  const vProdTotal = arred(valoresProd.reduce((a, b) => a + b, 0));
  const descontos = ratear(arred(d.desconto), valoresProd);
  const outros = ratear(arred(d.acrescimo), valoresProd);

  let vBCTot = 0;
  let vICMSTot = 0;
  let vPISTot = 0;
  let vCOFINSTot = 0;
  let tribFederal = 0;
  let tribEstadual = 0;
  let tribMunicipal = 0;

  const dets = d.itens
    .map((item, idx) => {
      const vProd = valoresProd[idx];
      const vDesc = descontos[idx];
      const vOutro = outros[idx];
      const base = arred(vProd - vDesc + vOutro);
      const icms = grupoIcms(item, e.crt, base);
      const pis = grupoPisCofins("PIS", item.pisCst, item.pisAliquota, base, item.descricao);
      const cofins = grupoPisCofins("COFINS", item.cofinsCst, item.cofinsAliquota, base, item.descricao);
      vBCTot += icms.vBC;
      vICMSTot += icms.vICMS;
      vPISTot += pis.valor;
      vCOFINSTot += cofins.valor;

      // Lei 12.741/2012: valor aproximado dos tributos sobre o valor liquido do item.
      const trib = item.tributos;
      const tFed = trib ? arred((base * trib.federal) / 100) : 0;
      const tEst = trib ? arred((base * trib.estadual) / 100) : 0;
      const tMun = trib ? arred((base * trib.municipal) / 100) : 0;
      tribFederal += tFed;
      tribEstadual += tEst;
      tribMunicipal += tMun;
      const vTotTrib = arred(tFed + tEst + tMun);

      const unidade = txt(item.unidade || "UN", 6);
      const prod =
        t("cProd", txt(item.codigo || "SEM-CODIGO", 60)) +
        t("cEAN", "SEM GTIN") +
        t("xProd", homologacao && idx === 0 ? TEXTO_HOMOLOGACAO : txt(item.descricao, 120)) +
        t("NCM", so(item.ncm)) +
        (item.cest ? t("CEST", so(item.cest)) : "") +
        t("CFOP", so(item.cfop)) +
        t("uCom", unidade) +
        t("qCom", d4(item.quantidade)) +
        t("vUnCom", item.valorUnitario.toFixed(2)) +
        t("vProd", d2(vProd)) +
        t("cEANTrib", "SEM GTIN") +
        t("uTrib", unidade) +
        t("qTrib", d4(item.quantidade)) +
        t("vUnTrib", item.valorUnitario.toFixed(2)) +
        (vDesc > 0 ? t("vDesc", d2(vDesc)) : "") +
        (vOutro > 0 ? t("vOutro", d2(vOutro)) : "") +
        t("indTot", "1");

      // Em homologacao o xProd do item 1 e obrigatoriamente o texto padrao; o nome real vai em infAdProd.
      const infAdProd = homologacao && idx === 0 ? t("infAdProd", txt(item.descricao, 500)) : "";
      return `<det nItem="${idx + 1}"><prod>${prod}</prod><imposto>${vTotTrib > 0 ? t("vTotTrib", d2(vTotTrib)) : ""}<ICMS>${icms.xml}</ICMS>${pis.xml}${cofins.xml}</imposto>${infAdProd}</det>`;
    })
    .join("");

  const vDescTotal = arred(descontos.reduce((a, b) => a + b, 0));
  const vOutroTotal = arred(outros.reduce((a, b) => a + b, 0));
  const vNF = arred(vProdTotal - vDescTotal + vOutroTotal);
  tribFederal = arred(tribFederal);
  tribEstadual = arred(tribEstadual);
  tribMunicipal = arred(tribMunicipal);
  const vTotTribNota = arred(tribFederal + tribEstadual + tribMunicipal);

  const ide =
    t("cUF", uf.cUF) +
    t("cNF", d.cNF.padStart(8, "0")) +
    t("natOp", "VENDA AO CONSUMIDOR") +
    t("mod", "65") +
    t("serie", String(d.serie)) +
    t("nNF", String(d.numero)) +
    t("dhEmi", dataHoraSefaz(d.dataEmissao, uf.offset)) +
    t("tpNF", "1") +
    t("idDest", "1") +
    t("cMunFG", so(e.codigoMunicipio)) +
    t("tpImp", "4") +
    t("tpEmis", String(tpEmis)) +
    t("cDV", chave.slice(-1)) +
    t("tpAmb", String(d.ambiente)) +
    t("finNFe", "1") +
    t("indFinal", "1") +
    t("indPres", String(d.indPres)) +
    (d.indPres === 4 ? t("indIntermed", "0") : "") +
    t("procEmi", "0") +
    t("verProc", VERSAO_APLICATIVO) +
    (cont ? t("dhCont", dataHoraSefaz(cont.inicio, uf.offset)) + t("xJust", txt(cont.justificativa, 256)) : "");

  const fone = so(e.fone);
  const emit =
    t("CNPJ", so(e.cnpj)) +
    t("xNome", txt(e.razaoSocial, 60)) +
    (e.nomeFantasia ? t("xFant", txt(e.nomeFantasia, 60)) : "") +
    "<enderEmit>" +
    t("xLgr", txt(e.logradouro, 60)) +
    t("nro", txt(e.numero || "S/N", 60)) +
    (e.complemento ? t("xCpl", txt(e.complemento, 60)) : "") +
    t("xBairro", txt(e.bairro, 60)) +
    t("cMun", so(e.codigoMunicipio)) +
    t("xMun", txt(e.municipio, 60)) +
    t("UF", e.uf.toUpperCase()) +
    t("CEP", so(e.cep)) +
    t("cPais", "1058") +
    t("xPais", "BRASIL") +
    (fone.length >= 6 && fone.length <= 14 ? t("fone", fone) : "") +
    "</enderEmit>" +
    t("IE", so(e.ie)) +
    t("CRT", String(e.crt));

  const doc = so(d.destinatarioCpfCnpj);
  let dest = "";
  if (doc.length === 11 || doc.length === 14) {
    // Em homologacao o xNome do destinatario, quando informado, e obrigatoriamente o texto padrao.
    const nome = homologacao ? TEXTO_HOMOLOGACAO_DEST : txt(d.destinatarioNome, 60);
    const en = d.destinatarioEndereco;
    const cepDest = so(en?.cep);
    const enderDest = en
      ? "<enderDest>" +
        t("xLgr", txt(en.logradouro, 60)) +
        t("nro", txt(en.numero || "S/N", 60)) +
        (en.complemento ? t("xCpl", txt(en.complemento, 60)) : "") +
        t("xBairro", txt(en.bairro, 60)) +
        t("cMun", so(en.codigoMunicipio)) +
        t("xMun", txt(en.municipio, 60)) +
        t("UF", en.uf.toUpperCase()) +
        (cepDest.length === 8 ? t("CEP", cepDest) : "") +
        t("cPais", "1058") +
        t("xPais", "BRASIL") +
        "</enderDest>"
      : "";
    dest = `<dest>${t(doc.length === 11 ? "CPF" : "CNPJ", doc)}${nome.length >= 2 ? t("xNome", nome) : ""}${enderDest}${t("indIEDest", "9")}</dest>`;
  }

  // Troco = soma dos pagamentos - total da nota (regra 869), calculado aqui com os mesmos
  // valores que vao no XML, pra nunca divergir por arredondamento.
  const somaPag = arred(d.pagamentos.reduce((s, p) => s + arred(p.valor), 0));
  const vTroco = d.troco > 0 ? Math.max(0, arred(somaPag - vNF)) : 0;

  const total =
    "<total><ICMSTot>" +
    t("vBC", d2(vBCTot)) +
    t("vICMS", d2(vICMSTot)) +
    t("vICMSDeson", "0.00") +
    t("vFCP", "0.00") +
    t("vBCST", "0.00") +
    t("vST", "0.00") +
    t("vFCPST", "0.00") +
    t("vFCPSTRet", "0.00") +
    t("vProd", d2(vProdTotal)) +
    t("vFrete", "0.00") +
    t("vSeg", "0.00") +
    t("vDesc", d2(vDescTotal)) +
    t("vII", "0.00") +
    t("vIPI", "0.00") +
    t("vIPIDevol", "0.00") +
    t("vPIS", d2(vPISTot)) +
    t("vCOFINS", d2(vCOFINSTot)) +
    t("vOutro", d2(vOutroTotal)) +
    t("vNF", d2(vNF)) +
    (vTotTribNota > 0 ? t("vTotTrib", d2(vTotTribNota)) : "") +
    "</ICMSTot>" +
    // NT 2025.002-RTC: total geral da nota (W60), ultimo campo do grupo total. Sem IBS/CBS/IS
    // destacados e igual ao vNF. A SEFAZ passou a validar o troco contra ele (rejeicao 869 a
    // partir de dez/2026 quando ausente), entao vai nas notas com troco.
    (vTroco > 0 ? t("vNFTot", d2(vNF)) : "") +
    "</total>";

  const pag =
    "<pag>" +
    d.pagamentos
      .map(
        (p) =>
          "<detPag>" +
          t("tPag", p.tPag) +
          (p.tPag === "99" ? t("xPag", txt(p.descricao || "Outros", 60)) : "") +
          t("vPag", d2(p.valor)) +
          (["03", "04", "17"].includes(p.tPag) ? `<card>${t("tpIntegra", "2")}</card>` : "") +
          "</detPag>"
      )
      .join("") +
    (vTroco > 0 ? t("vTroco", d2(vTroco)) : "") +
    "</pag>";

  const brl = (v: number) => v.toFixed(2).replace(".", ",");
  const textoTributos =
    vTotTribNota > 0
      ? `Trib aprox R$ ${brl(tribFederal)} Federal, R$ ${brl(tribEstadual)} Estadual` +
        (tribMunicipal > 0 ? `, R$ ${brl(tribMunicipal)} Municipal` : "") +
        ` Fonte: ${d.fonteTributos || "IBPT"} (Lei 12.741/2012)`
      : "";
  const infCpl = [textoTributos, d.informacoesComplementares].filter(Boolean).join(" | ");
  const infAdic = infCpl ? `<infAdic>${t("infCpl", txt(infCpl, 2000))}</infAdic>` : "";
  const r = d.respTec;
  const respTec = r ? `<infRespTec>${t("CNPJ", so(r.cnpj))}${t("xContato", txt(r.contato, 60))}${t("email", txt(r.email, 60))}${t("fone", so(r.fone))}</infRespTec>` : "";

  const infNFe =
    `<infNFe xmlns="${NS_NFE}" Id="${id}" versao="4.00">` +
    `<ide>${ide}</ide><emit>${emit}</emit>${dest}${dets}${total}<transp>${t("modFrete", "9")}</transp>${pag}${infAdic}${respTec}` +
    "</infNFe>";

  const assinatura = assinar(infNFe, id, cert);
  const qrCode = cont
    ? montarQrCodeOffline({ chave, ambiente: d.ambiente, uf, csc: d.csc ?? null, dhEmi: dataHoraSefaz(d.dataEmissao, uf.offset), vNF, assinatura, destinatario: doc, cert })
    : montarQrCode(chave, d.ambiente, uf, d.csc ?? null);
  const urlChave = homologacao ? uf.urlChaveHomologacao : uf.urlChaveProducao;

  const xml = `<NFe xmlns="${NS_NFE}">${semXmlnsRedundante(infNFe)}<infNFeSupl>${t("qrCode", `<![CDATA[${qrCode}]]>`)}${t("urlChave", urlChave)}</infNFeSupl>${assinatura}</NFe>`;

  return { xml, chave, qrCode, urlChave, valorTotal: vNF };
}

/**
 * O elemento e assinado na forma canonica (com o xmlns herdado do pai declarado nele),
 * mas no documento o xmlns fica so no pai (<NFe>/<evento>) — o C14N reconstroi a mesma
 * forma na validacao, entao o digest continua batendo.
 */
function semXmlnsRedundante(elemento: string): string {
  return elemento.replace(` xmlns="${NS_NFE}"`, "");
}

/*
 * QR Code: versao 2 (com hash do CSC) quando a loja tem CSC cadastrado; senao versao 3
 * (NT 2025.001 — emissao online sem CSC). Ambas sao aceitas desde set/2025.
 */
function montarQrCode(chave: string, ambiente: Ambiente, uf: ReturnType<typeof configUf>, csc: { id: string; codigo: string } | null): string {
  const base = ambiente === 1 ? uf.qrCodeProducao : uf.qrCodeHomologacao;
  if (csc && csc.id && csc.codigo) {
    const idToken = String(Number(so(csc.id)));
    const parametros = `${chave}|2|${ambiente}|${idToken}`;
    const hash = createHash("sha1").update(parametros + csc.codigo.trim(), "utf8").digest("hex").toUpperCase();
    return `${base}?p=${parametros}|${hash}`;
  }
  return `${base}?p=${chave}|3|${ambiente}`;
}

/*
 * QR Code da contingencia off-line (tpEmis 9) — NT 2025.001 / Manual do DANFE NFC-e:
 *  - v2 (com CSC): chave|2|tpAmb|dia|vNF|digVal|idCSC|hash, digVal = DigestValue da assinatura em
 *    hexadecimal (do texto base64) e hash = SHA-1 dos parametros + CSC.
 *  - v3 (sem CSC): chave|3|tpAmb|dia|vNF[|tpIdDest|idDest]|assinatura, assinatura = RSA-SHA1 com o
 *    certificado da loja sobre os parametros anteriores, em base64. tpIdDest 1 = CNPJ, 2 = CPF; sem
 *    destinatario na nota os dois campos nao vao (regra 397 da NT).
 */
function montarQrCodeOffline(p: {
  chave: string;
  ambiente: Ambiente;
  uf: ReturnType<typeof configUf>;
  csc: { id: string; codigo: string } | null;
  dhEmi: string;
  vNF: number;
  assinatura: string;
  destinatario: string;
  cert: CertificadoA1;
}): string {
  const base = p.ambiente === 1 ? p.uf.qrCodeProducao : p.uf.qrCodeHomologacao;
  const dia = p.dhEmi.slice(8, 10);
  const valor = d2(p.vNF);
  if (p.csc && p.csc.id && p.csc.codigo) {
    const digest = p.assinatura.match(/<DigestValue>([^<]+)<\/DigestValue>/)?.[1] ?? "";
    const digVal = Buffer.from(digest, "utf8").toString("hex").toUpperCase();
    const idToken = String(Number(so(p.csc.id)));
    const parametros = `${p.chave}|2|${p.ambiente}|${dia}|${valor}|${digVal}|${idToken}`;
    const hash = createHash("sha1").update(parametros + p.csc.codigo.trim(), "utf8").digest("hex").toUpperCase();
    return `${base}?p=${parametros}|${hash}`;
  }
  const dest = p.destinatario.length === 14 ? `|1|${p.destinatario}` : p.destinatario.length === 11 ? `|2|${p.destinatario}` : "";
  const parametros = `${p.chave}|3|${p.ambiente}|${dia}|${valor}${dest}`;
  const assinatura = createSign("RSA-SHA1").update(parametros, "utf8").sign(p.cert.chavePrivadaPem, "base64");
  return `${base}?p=${parametros}|${assinatura}`;
}

/**
 * NFC-e NORMAL (tpEmis 1) equivalente a uma de contingencia: mesmo conteudo, sem dhCont/xJust, com a
 * chave de tpEmis 1. Serve pro caso em que a tentativa normal ficou sem resposta mas FOI autorizada
 * (a contingencia com o mesmo numero volta 539): como o XML e gerado de forma deterministica, refazer
 * a assinatura reproduz o XML enviado naquela tentativa — confirmado comparando o digest com o digVal
 * do protocolo antes de usar.
 */
export function nfceNormalDaContingencia(xmlContingencia: string, cert: CertificadoA1, ambiente: Ambiente, ufSigla: string, csc: { id: string; codigo: string } | null): { xml: string; chave: string; digest: string } | null {
  const inf = xmlContingencia.match(/<infNFe [^>]*>[\s\S]*?<\/infNFe>/)?.[0];
  const chaveCont = inf?.match(/Id="NFe(\d{44})"/)?.[1];
  const urlChave = xmlContingencia.match(/<urlChave>([^<]*)<\/urlChave>/)?.[1];
  if (!inf || !chaveCont || urlChave == null) return null;
  const chave = chaveComTpEmis(chaveCont, 1);
  const id = `NFe${chave}`;
  const infNormal = inf
    .replace(`Id="NFe${chaveCont}"`, `Id="${id}"`)
    .replace("<tpEmis>9</tpEmis>", "<tpEmis>1</tpEmis>")
    .replace(/<cDV>\d<\/cDV>/, `<cDV>${chave.slice(-1)}</cDV>`)
    .replace(/<dhCont>[^<]*<\/dhCont><xJust>[^<]*<\/xJust>/, "");
  const canonico = infNormal.replace("<infNFe ", `<infNFe xmlns="${NS_NFE}" `);
  const assinatura = assinar(canonico, id, cert);
  const qrCode = montarQrCode(chave, ambiente, configUf(ufSigla), csc);
  const xml = `<NFe xmlns="${NS_NFE}">${infNormal}<infNFeSupl>${t("qrCode", `<![CDATA[${qrCode}]]>`)}${t("urlChave", urlChave)}</infNFeSupl>${assinatura}</NFe>`;
  return { xml, chave, digest: assinatura.match(/<DigestValue>([^<]+)<\/DigestValue>/)?.[1] ?? "" };
}

export function envelopeLote(nfeXml: string, idLote: string): string {
  return `<enviNFe xmlns="${NS_NFE}" versao="4.00">${t("idLote", idLote)}${t("indSinc", "1")}${nfeXml}</enviNFe>`;
}

/** XML de distribuicao (o que a loja guarda por 5 anos e entrega ao cliente): NFe + protocolo. */
export function montarNfeProc(nfeXml: string, protNFe: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?><nfeProc xmlns="${NS_NFE}" versao="4.00">${nfeXml}${protNFe}</nfeProc>`;
}

// ---------- servicos auxiliares ----------

export function xmlStatusServico(cUF: string, ambiente: Ambiente): string {
  return `<consStatServ xmlns="${NS_NFE}" versao="4.00">${t("tpAmb", String(ambiente))}${t("cUF", cUF)}${t("xServ", "STATUS")}</consStatServ>`;
}

export function xmlConsultaProtocolo(chave: string, ambiente: Ambiente): string {
  return `<consSitNFe xmlns="${NS_NFE}" versao="4.00">${t("tpAmb", String(ambiente))}${t("xServ", "CONSULTAR")}${t("chNFe", chave)}</consSitNFe>`;
}

export function xmlCancelamento(p: { chave: string; protocolo: string; justificativa: string; cnpj: string; ambiente: Ambiente; uf: string; data: Date }, cert: CertificadoA1): { envio: string; evento: string } {
  const uf = configUf(p.uf);
  const id = `ID110111${p.chave}01`;
  const infEvento =
    `<infEvento xmlns="${NS_NFE}" Id="${id}">` +
    t("cOrgao", uf.cUF) +
    t("tpAmb", String(p.ambiente)) +
    t("CNPJ", so(p.cnpj)) +
    t("chNFe", p.chave) +
    t("dhEvento", dataHoraSefaz(p.data, uf.offset)) +
    t("tpEvento", "110111") +
    t("nSeqEvento", "1") +
    t("verEvento", "1.00") +
    `<detEvento versao="1.00">${t("descEvento", "Cancelamento")}${t("nProt", p.protocolo)}${t("xJust", txt(p.justificativa, 255))}</detEvento>` +
    "</infEvento>";
  const evento = `<evento xmlns="${NS_NFE}" versao="1.00">${semXmlnsRedundante(infEvento)}${assinar(infEvento, id, cert)}</evento>`;
  const envio = `<envEvento xmlns="${NS_NFE}" versao="1.00">${t("idLote", String(Date.now()).slice(-15))}${evento}</envEvento>`;
  return { envio, evento };
}

/**
 * Pedido de inutilizacao de numeracao (inutNFe 4.00) assinado. Id = "ID" + cUF + ano(2) + CNPJ +
 * modelo + serie(3) + numero inicial(9) + numero final(9). `ano` = ano (2 digitos) do pedido.
 */
export function xmlInutilizacao(
  p: { cnpj: string; ambiente: Ambiente; uf: string; ano: number; serie: number; inicial: number; final: number; justificativa: string },
  cert: CertificadoA1
): string {
  const uf = configUf(p.uf);
  const ano = String(p.ano % 100).padStart(2, "0");
  const cnpj = so(p.cnpj).padStart(14, "0");
  const id = `ID${uf.cUF}${ano}${cnpj}65${String(p.serie).padStart(3, "0")}${String(p.inicial).padStart(9, "0")}${String(p.final).padStart(9, "0")}`;
  const infInut =
    `<infInut xmlns="${NS_NFE}" Id="${id}">` +
    t("tpAmb", String(p.ambiente)) +
    t("xServ", "INUTILIZAR") +
    t("cUF", uf.cUF) +
    t("ano", ano) +
    t("CNPJ", cnpj) +
    t("mod", "65") +
    t("serie", String(p.serie)) +
    t("nNFIni", String(p.inicial)) +
    t("nNFFin", String(p.final)) +
    t("xJust", txt(p.justificativa, 255)) +
    "</infInut>";
  return `<inutNFe xmlns="${NS_NFE}" versao="4.00">${semXmlnsRedundante(infInut)}${assinar(infInut, id, cert)}</inutNFe>`;
}

/** XML de distribuicao da inutilizacao (o que a loja guarda): pedido + retorno da SEFAZ. */
export function montarProcInut(inutNFe: string, retInutNFe: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?><ProcInutNFe xmlns="${NS_NFE}" versao="4.00">${inutNFe}${retInutNFe}</ProcInutNFe>`;
}
