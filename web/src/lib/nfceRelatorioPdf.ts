import "server-only";
import PDFDocument from "pdfkit";
import { FUSO_PADRAO } from "@/lib/fusos";
import { PAGAMENTO_LABELS, STATUS_NFCE_INFO, formatDataHora, resumir, type NotaRelatorio } from "@/lib/nfceRelatorio";

/* PDF do Relatorio NFC-e (/nfcereport), no mesmo estilo visual de desperdiciosPdf.ts. */

export type DadosPdfNfce = {
  fuso?: string;
  loja: { nome: string; logoUrl: string };
  periodoLabel: string;
  statusLabel: string;
  notas: NotaRelatorio[];
};

const COR = { texto: "#0f172a", suave: "#64748b", borda: "#e2e8f0", fundo: "#f8fafc", claro: "#94a3b8", marca: "#9c5523", marcaClara: "#fbf0e7", positivo: "#15803d" };
const M = 40;

function brl(n: number): string {
  return `R$ ${n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function pct(n: number): string {
  return `${n.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
}

async function baixarImagem(url: string): Promise<Buffer | null> {
  if (!url) return null;
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (!r.ok) return null;
    const buf = Buffer.from(await r.arrayBuffer());
    const jpg = buf[0] === 0xff && buf[1] === 0xd8;
    const png = buf[0] === 0x89 && buf[1] === 0x50;
    return jpg || png ? buf : null;
  } catch {
    return null;
  }
}

function agora(fuso = FUSO_PADRAO): string {
  const d = new Date();
  const data = new Intl.DateTimeFormat("pt-BR", { timeZone: fuso, day: "2-digit", month: "2-digit", year: "numeric" }).format(d);
  const hora = new Intl.DateTimeFormat("pt-BR", { timeZone: fuso, hour: "2-digit", minute: "2-digit", hour12: false }).format(d);
  return `${data} às ${hora}`;
}

export async function gerarPdfRelatorioNfce(dados: DadosPdfNfce): Promise<Buffer> {
  const logo = await baixarImagem(dados.loja.logoUrl);
  const { notas } = dados;
  const resumo = resumir(notas);

  const doc = new PDFDocument({ size: "A4", margin: M, bufferPages: true, info: { Title: "Relatório NFC-e" } });
  const partes: Buffer[] = [];
  doc.on("data", (c: Buffer) => partes.push(c));
  const fim = new Promise<Buffer>((resolve) => doc.on("end", () => resolve(Buffer.concat(partes))));

  const largura = doc.page.width - M * 2;
  const rodapeY = () => doc.page.height - M;
  const garantirEspaco = (altura: number) => {
    if (doc.y + altura > rodapeY()) doc.addPage();
  };

  /* Cabecalho */
  const yTopo = doc.y;
  if (logo) {
    try {
      doc.image(logo, M, yTopo, { fit: [44, 44] });
    } catch {
      /* segue sem logo */
    }
  }
  const xTexto = logo ? M + 56 : M;
  doc.fillColor(COR.texto).font("Helvetica-Bold").fontSize(18).text("Relatório NFC-e", xTexto, yTopo, { width: largura - (xTexto - M) });
  doc.font("Helvetica").fontSize(11).fillColor(COR.suave).text(dados.loja.nome, xTexto, doc.y + 2, { width: largura - (xTexto - M) });
  doc.y = Math.max(doc.y, yTopo + 44) + 10;

  /* Faixa com periodo + filtro */
  const alturaFaixa = 40;
  doc.rect(M, doc.y, largura, alturaFaixa).fill(COR.marcaClara);
  const yFaixa = doc.y + 8;
  doc.font("Helvetica-Bold").fontSize(9.5).fillColor(COR.marca);
  doc.text(`PERÍODO: ${dados.periodoLabel}`, M + 12, yFaixa, { continued: true, width: largura - 24 });
  doc.font("Helvetica").fillColor(COR.suave).text(`   •   Emitido em ${agora(dados.fuso)}`);
  doc.font("Helvetica").fontSize(9).fillColor(COR.suave).text(`Status: ${dados.statusLabel}   •   ${notas.length} ${notas.length === 1 ? "nota" : "notas"}`, M + 12, yFaixa + 15, { width: largura - 24 });
  doc.y = yFaixa - 8 + alturaFaixa + 12;

  /* KPIs */
  const cargaPct = resumo.valorComTributos > 0 ? (resumo.tributos.total / resumo.valorComTributos) * 100 : 0;
  const kpis = [
    { label: "Notas autorizadas", valor: String(resumo.autorizadas) },
    { label: "Valor autorizado", valor: brl(resumo.valorAutorizado), cor: COR.positivo },
    { label: "Tributos aproximados", valor: brl(resumo.tributos.total), cor: COR.marca },
    { label: "Canceladas", valor: `${resumo.canceladas} · ${brl(resumo.valorCancelado)}` },
  ];
  const gap = 8;
  const larguraCaixa = (largura - gap * 3) / 4;
  const alturaCaixa = 46;
  const yKpi = doc.y;
  kpis.forEach((k, i) => {
    const x = M + i * (larguraCaixa + gap);
    doc.roundedRect(x, yKpi, larguraCaixa, alturaCaixa, 6).fillAndStroke(COR.fundo, COR.borda);
    doc.font("Helvetica").fontSize(8).fillColor(COR.suave).text(k.label.toUpperCase(), x + 10, yKpi + 9, { width: larguraCaixa - 20, lineBreak: false });
    doc.font("Helvetica-Bold").fontSize(12).fillColor(k.cor ?? COR.texto).text(k.valor, x + 10, yKpi + 22, { width: larguraCaixa - 20, lineBreak: false });
  });
  doc.y = yKpi + alturaCaixa + 16;
  doc.x = M;

  type Coluna = { titulo: string; largura: number; alinhar: "left" | "center" | "right" };
  const tabela = (titulo: string, colunasDef: Coluna[], linhas: string[][], rodape?: string[], vazio = "Nenhuma nota com esses filtros.") => {
    garantirEspaco(50);
    doc.font("Helvetica-Bold").fontSize(12).fillColor(COR.texto).text(titulo, M, doc.y);
    doc.moveDown(0.35);
    if (linhas.length === 0) {
      doc.font("Helvetica").fontSize(10).fillColor(COR.claro).text(vazio, M, doc.y);
      doc.moveDown(0.8);
      return;
    }
    const xs: number[] = [];
    let x = M;
    for (const c of colunasDef) {
      xs.push(x);
      x += c.largura;
    }
    const cabecalho = () => {
      const y0 = doc.y;
      doc.rect(M, y0, largura, 20).fill(COR.fundo);
      doc.font("Helvetica-Bold").fontSize(8).fillColor(COR.suave);
      colunasDef.forEach((c, i) => doc.text(c.titulo.toUpperCase(), xs[i] + 5, y0 + 6, { width: c.largura - 10, align: c.alinhar, lineBreak: false }));
      doc.y = y0 + 20;
    };
    cabecalho();
    const desenharLinha = (linha: string[], li: number, negrito = false) => {
      doc.font(negrito ? "Helvetica-Bold" : "Helvetica").fontSize(8.5);
      const altura = Math.max(...linha.map((t, i) => doc.heightOfString(t, { width: colunasDef[i].largura - 10 }))) + 10;
      if (doc.y + altura > rodapeY()) {
        doc.addPage();
        cabecalho();
      }
      const y = doc.y;
      if (negrito) doc.rect(M, y, largura, altura).fill(COR.marcaClara);
      else if (li % 2 === 1) doc.rect(M, y, largura, altura).fill(COR.fundo);
      linha.forEach((t, i) =>
        doc
          .fillColor(negrito ? COR.marca : COR.texto)
          .font(negrito ? "Helvetica-Bold" : "Helvetica")
          .fontSize(8.5)
          .text(t, xs[i] + 5, y + 5, { width: colunasDef[i].largura - 10, align: colunasDef[i].alinhar })
      );
      doc.y = y + altura;
    };
    linhas.forEach((l, li) => desenharLinha(l, li));
    if (rodape) desenharLinha(rodape, 0, true);
    doc.moveTo(M, doc.y).lineTo(M + largura, doc.y).strokeColor(COR.borda).lineWidth(0.5).stroke();
    doc.moveDown(0.9);
  };

  /* Tributos por esfera (so notas autorizadas) */
  const t = resumo.tributos;
  const partTrib = (v: number) => pct(t.total > 0 ? (v / t.total) * 100 : 0);
  tabela(
    "Tributos aproximados das notas autorizadas",
    [
      { titulo: "Esfera", largura: largura - 260, alinhar: "left" },
      { titulo: "% dos tributos", largura: 120, alinhar: "right" },
      { titulo: "Valor", largura: 140, alinhar: "right" },
    ],
    t.total > 0
      ? [
          ["Federal", partTrib(t.federal), brl(t.federal)],
          ["Estadual", partTrib(t.estadual), brl(t.estadual)],
          ...(t.municipal > 0 ? [["Municipal", partTrib(t.municipal), brl(t.municipal)]] : []),
        ]
      : [],
    t.total > 0 ? ["Total", `${pct(cargaPct)} do valor`, brl(t.total)] : undefined,
    "Sem tributos informados nas notas autorizadas deste período."
  );
  doc.font("Helvetica").fontSize(8).fillColor(COR.claro).text(
    "Valores aproximados conforme a Lei 12.741/2012 (tabela IBPT), lidos das notas do emissor próprio. Notas de provedores externos não trazem esse dado.",
    M,
    doc.y - 6,
    { width: largura }
  );
  doc.moveDown(1);

  /* Notas */
  tabela(
    "Notas",
    [
      { titulo: "Data", largura: 84, alinhar: "left" },
      { titulo: "Pedido", largura: 46, alinhar: "left" },
      { titulo: "Nº / Série", largura: 60, alinhar: "left" },
      { titulo: "Status", largura: 112, alinhar: "left" },
      { titulo: "Pagamento", largura: largura - 84 - 46 - 60 - 112 - 66 - 72, alinhar: "left" },
      { titulo: "Tributos", largura: 66, alinhar: "right" },
      { titulo: "Valor", largura: 72, alinhar: "right" },
    ],
    notas.map((n) => [
      formatDataHora(n.criadoEm),
      n.pedidoCodigo ?? `#${n.pedidoId}`,
      n.numero ? `${Number(n.numero) || n.numero}${n.serie ? ` / ${n.serie}` : ""}` : "—",
      `${STATUS_NFCE_INFO[n.status]?.label ?? n.status}${n.homologacao ? " · homologação" : ""}`,
      n.pagamentos.length ? n.pagamentos.map((p) => PAGAMENTO_LABELS[p] ?? p).join(" + ") : "—",
      n.status === "concluido" && n.tributos ? brl(n.tributos.total) : "—",
      brl(n.valorTotal),
    ])
  );

  /* Numeracao de paginas */
  const paginas = doc.bufferedPageRange();
  for (let i = 0; i < paginas.count; i++) {
    doc.switchToPage(paginas.start + i);
    doc.page.margins.bottom = 0;
    doc.font("Helvetica").fontSize(8).fillColor(COR.claro).text(`Página ${i + 1} de ${paginas.count}`, M, doc.page.height - 26, { width: largura, align: "center", lineBreak: false });
  }

  doc.end();
  return fim;
}
