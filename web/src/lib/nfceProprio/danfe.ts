import "server-only";
import PDFDocument from "pdfkit";
import QRCode from "qrcode";

/*
 * DANFE NFC-e (cupom de 80 mm) gerado a partir do XML autorizado (nfeProc) do emissor
 * proprio, seguindo as divisoes do Manual do DANFE NFC-e: cabecalho do emitente,
 * itens, totais e pagamentos, consulta por chave, consumidor, identificacao + protocolo,
 * QR Code. lerDanfe() so extrai os dados (reaproveitavel pra impressao ESC/POS);
 * gerarPdfDanfe() desenha.
 */

export type DadosDanfe = {
  emitente: { razaoSocial: string; cnpj: string; ie: string; endereco: string };
  itens: { codigo: string; descricao: string; infAdicional: string; quantidade: number; unidade: string; valorUnitario: number; valorTotal: number }[];
  totais: { quantidadeItens: number; valorProdutos: number; desconto: number; acrescimo: number; valorNota: number; troco: number; tributos: number };
  /** Detalhe "Trib aprox R$ x Federal, R$ y Estadual Fonte: ..." (Lei 12.741), tirado do infCpl. */
  tributosDetalhe: string | null;
  pagamentos: { forma: string; valor: number }[];
  consumidor: string | null;
  numero: string;
  serie: string;
  emissao: string;
  chave: string;
  urlChave: string;
  qrCode: string;
  protocolo: string | null;
  autorizacao: string | null;
  homologacao: boolean;
  /** Emitida em contingencia off-line (tpEmis 9). Sem protocolo = ainda pendente de autorizacao. */
  contingencia: boolean;
  informacoes: string | null;
};

const FORMAS: Record<string, string> = {
  "01": "Dinheiro",
  "02": "Cheque",
  "03": "Cartão de Crédito",
  "04": "Cartão de Débito",
  "05": "Crédito Loja",
  "10": "Vale Alimentação",
  "11": "Vale Refeição",
  "15": "Boleto",
  "17": "PIX",
  "18": "Transferência",
  "19": "Cashback / Fidelidade",
  "20": "PIX",
  "99": "Outros",
};

function t(xml: string, nome: string): string {
  const m = xml.match(new RegExp(`<${nome}(?:\\s[^>]*)?>([\\s\\S]*?)</${nome}>`));
  return m ? desescapar(m[1]) : "";
}
function blocos(xml: string, nome: string): string[] {
  return xml.match(new RegExp(`<${nome}(?:\\s[^>]*)?>[\\s\\S]*?</${nome}>`, "g")) ?? [];
}
function desescapar(s: string): string {
  return s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&");
}
const n = (s: string) => Number(s || 0);

function formatarCnpjCpf(d: string): string {
  if (d.length === 14) return d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
  if (d.length === 11) return d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
  return d;
}

/** "2026-12-02T12:00:00-03:00" -> "02/12/2026 12:00:00" (hora local da emissao, como esta no XML). */
function dataHora(iso: string): string {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2}:\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}` : iso;
}

export function lerDanfe(xml: string): DadosDanfe {
  const ide = t(xml, "ide");
  const emit = t(xml, "emit");
  const ender = t(emit, "enderEmit");
  const tot = t(xml, "ICMSTot");
  const prot = t(xml, "infProt");
  const dest = t(xml, "dest");
  const docDest = t(dest, "CPF") || t(dest, "CNPJ");
  const chave = (xml.match(/Id="NFe(\d{44})"/) ?? [])[1] ?? "";
  // infCpl = "Trib aprox ... (Lei 12.741/2012) | Pedido 22": o trecho de tributos vai na secao propria do DANFE.
  const partesInfCpl = t(xml, "infCpl").split(" | ").map((p) => p.trim()).filter(Boolean);
  const qr = (t(xml, "qrCode").match(/<!\[CDATA\[([\s\S]*?)\]\]>/) ?? [])[1] ?? t(xml, "qrCode");

  const itens = blocos(xml, "det").map((det) => {
    const prod = t(det, "prod");
    return {
      codigo: t(prod, "cProd"),
      descricao: t(prod, "xProd"),
      infAdicional: t(det, "infAdProd"),
      quantidade: n(t(prod, "qCom")),
      unidade: t(prod, "uCom"),
      valorUnitario: n(t(prod, "vUnCom")),
      valorTotal: n(t(prod, "vProd")),
    };
  });

  const endereco = [
    [t(ender, "xLgr"), t(ender, "nro")].filter(Boolean).join(", "),
    t(ender, "xCpl"),
    t(ender, "xBairro"),
    `${t(ender, "xMun")}/${t(ender, "UF")}`,
  ]
    .filter(Boolean)
    .join(" - ");

  return {
    emitente: { razaoSocial: t(emit, "xNome"), cnpj: formatarCnpjCpf(t(emit, "CNPJ")), ie: t(emit, "IE"), endereco },
    itens,
    totais: {
      quantidadeItens: itens.length,
      valorProdutos: n(t(tot, "vProd")),
      desconto: n(t(tot, "vDesc")),
      acrescimo: n(t(tot, "vOutro")) + n(t(tot, "vFrete")) + n(t(tot, "vSeg")),
      valorNota: n(t(tot, "vNF")),
      troco: n(t(xml, "vTroco")),
      tributos: n(t(tot, "vTotTrib")),
    },
    tributosDetalhe: partesInfCpl.find((p) => p.startsWith("Trib aprox")) ?? null,
    pagamentos: blocos(xml, "detPag").map((p) => ({ forma: t(p, "tPag") === "99" ? t(p, "xPag") || "Outros" : (FORMAS[t(p, "tPag")] ?? "Outros"), valor: n(t(p, "vPag")) })),
    consumidor: docDest ? `${t(dest, "CPF") ? "CPF" : "CNPJ"}: ${formatarCnpjCpf(docDest)}` : null,
    numero: t(ide, "nNF").padStart(9, "0"),
    serie: t(ide, "serie").padStart(3, "0"),
    emissao: dataHora(t(ide, "dhEmi")),
    chave,
    urlChave: t(xml, "urlChave"),
    qrCode: qr,
    protocolo: t(prot, "nProt") || null,
    autorizacao: t(prot, "dhRecbto") ? dataHora(t(prot, "dhRecbto")) : null,
    homologacao: t(ide, "tpAmb") === "2",
    contingencia: t(ide, "tpEmis") === "9",
    informacoes: partesInfCpl.filter((p) => !p.startsWith("Trib aprox")).join(" | ") || null,
  };
}

const brl = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const qtd = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 3 });

const LARGURA = 226.77; // 80 mm
const M = 10;
const UTIL = LARGURA - 2 * M;

/** Desenha o cupom em `doc` e devolve o y final (usado pra medir a altura na 1a passada). */
function desenhar(doc: PDFKit.PDFDocument, d: DadosDanfe, qrPng: Buffer, cancelada: boolean): number {
  let y = M;
  const texto = (s: string, opts: { tam?: number; negrito?: boolean; alinhar?: "left" | "center" | "right"; x?: number; largura?: number } = {}) => {
    doc.font(opts.negrito ? "Helvetica-Bold" : "Helvetica").fontSize(opts.tam ?? 7);
    const largura = opts.largura ?? UTIL;
    doc.text(s, opts.x ?? M, y, { width: largura, align: opts.alinhar ?? "left" });
    y += doc.heightOfString(s, { width: largura });
  };
  const linhaDupla = (esq: string, dir: string, negrito = false, tam = 7) => {
    doc.font(negrito ? "Helvetica-Bold" : "Helvetica").fontSize(tam);
    const altura = Math.max(doc.heightOfString(esq, { width: UTIL * 0.65 }), doc.heightOfString(dir, { width: UTIL * 0.35 }));
    doc.text(esq, M, y, { width: UTIL * 0.65 });
    doc.text(dir, M + UTIL * 0.65, y, { width: UTIL * 0.35, align: "right" });
    y += altura;
  };
  const separador = () => {
    y += 3;
    doc.moveTo(M, y).lineTo(LARGURA - M, y).dash(1.5, { space: 1.5 }).lineWidth(0.5).strokeColor("#000").stroke().undash();
    y += 4;
  };

  // I - emitente
  texto(d.emitente.razaoSocial, { negrito: true, alinhar: "center", tam: 8 });
  texto(`CNPJ: ${d.emitente.cnpj}   IE: ${d.emitente.ie}`, { alinhar: "center" });
  texto(d.emitente.endereco, { alinhar: "center" });
  separador();
  texto("Documento Auxiliar da Nota Fiscal de Consumidor Eletrônica", { negrito: true, alinhar: "center" });
  if (d.homologacao) {
    y += 2;
    texto("EMITIDA EM AMBIENTE DE HOMOLOGAÇÃO - SEM VALOR FISCAL", { negrito: true, alinhar: "center" });
  }
  if (cancelada) {
    y += 2;
    texto("NFC-e CANCELADA", { negrito: true, alinhar: "center", tam: 10 });
  }
  separador();

  // II - itens
  doc.font("Helvetica-Bold").fontSize(6.5);
  const colQtd = M + UTIL * 0.52;
  const colUnit = M + UTIL * 0.7;
  doc.text("CÓDIGO / DESCRIÇÃO", M, y, { width: UTIL * 0.5 });
  doc.text("QTD UN", colQtd, y, { width: UTIL * 0.18 });
  doc.text("V.UNIT", colUnit, y, { width: UTIL * 0.15, align: "right" });
  doc.text("V.TOTAL", M + UTIL * 0.85, y, { width: UTIL * 0.15, align: "right" });
  y += 9;
  for (const item of d.itens) {
    // Homologacao: xProd do item 1 e o texto padrao da SEFAZ; o nome real veio em infAdProd.
    if (item.infAdicional) {
      texto(`${item.codigo}  ${item.infAdicional}`, { tam: 6.5 });
      texto(item.descricao, { tam: 5.5 });
    } else {
      texto(`${item.codigo}  ${item.descricao}`, { tam: 6.5 });
    }
    doc.font("Helvetica").fontSize(6.5);
    doc.text(`${qtd(item.quantidade)} ${item.unidade}`, colQtd, y, { width: UTIL * 0.18 });
    doc.text(brl(item.valorUnitario), colUnit, y, { width: UTIL * 0.15, align: "right" });
    doc.text(brl(item.valorTotal), M + UTIL * 0.85, y, { width: UTIL * 0.15, align: "right" });
    y += 9;
  }
  separador();

  // III - totais e pagamentos
  linhaDupla("Qtde. total de itens", String(d.totais.quantidadeItens));
  linhaDupla("Valor total R$", brl(d.totais.valorProdutos));
  if (d.totais.desconto > 0) linhaDupla("Descontos R$", brl(d.totais.desconto));
  if (d.totais.acrescimo > 0) linhaDupla("Acréscimos R$", brl(d.totais.acrescimo));
  linhaDupla("Valor a pagar R$", brl(d.totais.valorNota), true, 8);
  y += 2;
  linhaDupla("FORMA DE PAGAMENTO", "VALOR PAGO R$", true, 6.5);
  for (const p of d.pagamentos) linhaDupla(p.forma, brl(p.valor));
  if (d.totais.troco > 0) linhaDupla("Troco R$", brl(d.totais.troco));
  if (d.totais.tributos > 0) {
    y += 2;
    texto(`Informação dos Tributos Totais Incidentes (Lei Federal 12.741/2012): R$ ${brl(d.totais.tributos)}`, { alinhar: "center", tam: 6.5 });
    if (d.tributosDetalhe) texto(d.tributosDetalhe.replace(/\s*\(Lei 12\.741\/2012\)$/, ""), { alinhar: "center", tam: 6 });
  }
  separador();

  // IV - consulta por chave
  texto("Consulte pela Chave de Acesso em", { negrito: true, alinhar: "center" });
  texto(d.urlChave, { alinhar: "center" });
  texto(d.chave.replace(/(\d{4})(?=\d)/g, "$1 "), { alinhar: "center", tam: 7 });
  separador();

  // V - consumidor
  texto(d.consumidor ? `CONSUMIDOR - ${d.consumidor}` : "CONSUMIDOR NÃO IDENTIFICADO", { negrito: true, alinhar: "center" });
  separador();

  // VI - identificacao e protocolo
  texto(`NFC-e nº ${d.numero}  Série ${d.serie}  ${d.emissao}`, { negrito: true, alinhar: "center" });
  if (d.protocolo) {
    texto(`Protocolo de autorização: ${d.protocolo}`, { alinhar: "center" });
    if (d.autorizacao) texto(`Data de autorização: ${d.autorizacao}`, { alinhar: "center" });
  }
  if (d.contingencia) {
    y += 2;
    texto("EMITIDA EM CONTINGÊNCIA", { negrito: true, alinhar: "center", tam: 9 });
    if (!d.protocolo) texto("Pendente de autorização", { negrito: true, alinhar: "center" });
  }
  y += 4;

  // VII - QR Code
  const lado = 110;
  doc.image(qrPng, (LARGURA - lado) / 2, y, { width: lado, height: lado });
  y += lado + 4;

  // VIII - informacoes adicionais
  if (d.informacoes) {
    separador();
    texto(d.informacoes, { alinhar: "center", tam: 6.5 });
  }
  return y + M;
}

export async function gerarPdfDanfe(xml: string, opcoes: { cancelada?: boolean } = {}): Promise<Buffer> {
  const dados = lerDanfe(xml);
  const qrPng = await QRCode.toBuffer(dados.qrCode || dados.chave, { errorCorrectionLevel: "M", margin: 0, width: 300 });

  // 1a passada mede a altura (o cupom e uma tira continua: uma pagina so, do tamanho exato).
  const rascunho = new PDFDocument({ size: [LARGURA, 5000], margin: 0 });
  const altura = Math.ceil(desenhar(rascunho, dados, qrPng, Boolean(opcoes.cancelada)));
  rascunho.end();

  const doc = new PDFDocument({ size: [LARGURA, altura], margin: 0, info: { Title: `NFC-e ${dados.numero}` } });
  const partes: Buffer[] = [];
  doc.on("data", (c: Buffer) => partes.push(c));
  const fim = new Promise<Buffer>((resolve) => doc.on("end", () => resolve(Buffer.concat(partes))));
  desenhar(doc, dados, qrPng, Boolean(opcoes.cancelada));
  doc.end();
  return fim;
}
