import { NextRequest, NextResponse } from "next/server";
import { getSessaoAdmin } from "@/lib/session";
import { getNotaFiscalPorPedido } from "@/db/queries/nfce";
import { gerarPdfDanfe } from "@/lib/nfceProprio/danfe";

export const runtime = "nodejs";

/* DANFE NFC-e (PDF 80 mm) das notas do emissor proprio, gerado na hora a partir do XML autorizado guardado. */
export async function GET(request: NextRequest) {
  const sessao = await getSessaoAdmin();
  if (!sessao) return NextResponse.json({ ok: false, msg: "Não autenticado." }, { status: 401 });

  const pedidoId = Number(request.nextUrl.searchParams.get("pedidoId"));
  const nota = pedidoId ? await getNotaFiscalPorPedido(pedidoId) : null;
  if (!nota || nota.loja_id !== sessao.lojaId) return NextResponse.json({ ok: false, msg: "Nota não encontrada." }, { status: 404 });
  if (nota.provedor !== "proprio" || !nota.xml_autorizado || (nota.status !== "concluido" && nota.status !== "cancelado")) {
    return NextResponse.json({ ok: false, msg: "Esta nota ainda não foi autorizada." }, { status: 400 });
  }

  const pdf = await gerarPdfDanfe(nota.xml_autorizado, { cancelada: nota.status === "cancelado" });
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename=nfce-${nota.numero ?? pedidoId}.pdf`,
      "Cache-Control": "private, no-store",
    },
  });
}
