import { NextRequest, NextResponse } from "next/server";
import { getSessaoAdmin } from "@/lib/session";
import { getNotaFiscalPorPedido } from "@/db/queries/nfce";

/* Download do XML autorizado (nfeProc) — ou do evento de cancelamento com ?tipo=cancelamento — das notas do emissor proprio. */
export async function GET(request: NextRequest) {
  const sessao = await getSessaoAdmin();
  if (!sessao) return NextResponse.json({ ok: false, msg: "Não autenticado." }, { status: 401 });

  const pedidoId = Number(request.nextUrl.searchParams.get("pedidoId"));
  const cancelamento = request.nextUrl.searchParams.get("tipo") === "cancelamento";
  const nota = pedidoId ? await getNotaFiscalPorPedido(pedidoId) : null;
  if (!nota || nota.loja_id !== sessao.lojaId) return NextResponse.json({ ok: false, msg: "Nota não encontrada." }, { status: 404 });

  const xml = cancelamento ? nota.xml_cancelamento : nota.status === "concluido" || nota.status === "cancelado" ? nota.xml_autorizado : null;
  if (nota.provedor !== "proprio" || !xml) return NextResponse.json({ ok: false, msg: "XML não disponível para esta nota." }, { status: 404 });

  return new Response(xml, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Content-Disposition": `attachment; filename=${nota.chave ?? pedidoId}${cancelamento ? "-can" : ""}.xml`,
      "Cache-Control": "private, no-store",
    },
  });
}
