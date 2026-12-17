import { NextRequest, NextResponse } from "next/server";
import { getSessaoAdmin } from "@/lib/session";
import { getNotaFiscalPorPedido } from "@/db/queries/nfce";
import { gerarPdfDanfe, lerDanfe } from "@/lib/nfceProprio/danfe";

export const runtime = "nodejs";

/* DANFE NFC-e (PDF 80 mm) das notas do emissor proprio, gerado na hora a partir do XML autorizado guardado
   (ou do XML de contingencia, que ja vale pro cliente antes da transmissao).
   ?formato=dados devolve os dados lidos do XML (JSON) pra impressao ESC/POS na termica. */
export async function GET(request: NextRequest) {
  const sessao = await getSessaoAdmin();
  if (!sessao) return NextResponse.json({ ok: false, msg: "Não autenticado." }, { status: 401 });

  const pedidoId = Number(request.nextUrl.searchParams.get("pedidoId"));
  const nota = pedidoId ? await getNotaFiscalPorPedido(pedidoId) : null;
  if (!nota || nota.loja_id !== sessao.lojaId) return NextResponse.json({ ok: false, msg: "Nota não encontrada." }, { status: 404 });
  if (nota.provedor !== "proprio" || !nota.xml_autorizado || (nota.status !== "concluido" && nota.status !== "cancelado" && nota.status !== "contingencia")) {
    return NextResponse.json({ ok: false, msg: "Esta nota ainda não foi autorizada." }, { status: 400 });
  }

  const cancelada = nota.status === "cancelado";
  if (request.nextUrl.searchParams.get("formato") === "dados") {
    return NextResponse.json({ ok: true, dados: lerDanfe(nota.xml_autorizado), cancelada }, { headers: { "Cache-Control": "private, no-store" } });
  }

  const pdf = await gerarPdfDanfe(nota.xml_autorizado, { cancelada });
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename=nfce-${nota.numero ?? pedidoId}.pdf`,
      "Cache-Control": "private, no-store",
    },
  });
}
