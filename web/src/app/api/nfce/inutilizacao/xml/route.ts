import { NextRequest, NextResponse } from "next/server";
import { getSessaoAdmin } from "@/lib/session";
import { xmlInutilizacaoGuardado } from "@/db/queries/nfceProprio";

export const runtime = "nodejs";

/* Download do XML da inutilizacao (procInutNFe) guardado — a loja guarda por 5 anos. */
export async function GET(request: NextRequest) {
  const sessao = await getSessaoAdmin();
  if (!sessao) return NextResponse.json({ ok: false, msg: "Não autenticado." }, { status: 401 });
  const arquivo = await xmlInutilizacaoGuardado(sessao.lojaId, Number(request.nextUrl.searchParams.get("id")));
  if (!arquivo) return NextResponse.json({ ok: false, msg: "Inutilização não encontrada." }, { status: 404 });
  return new Response(arquivo.xml, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Content-Disposition": `attachment; filename=${arquivo.nome}`,
      "Cache-Control": "private, no-store",
    },
  });
}
