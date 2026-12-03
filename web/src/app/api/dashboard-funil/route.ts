import { NextRequest, NextResponse } from "next/server";
import { getSessaoAdmin } from "@/lib/session";
import { funilConversao } from "@/db/queries/funilConversao";

/* Funil de conversao do dashboard por periodo (o seletor 7/15/30/90 dias do card). */
export async function GET(request: NextRequest) {
  const sessao = await getSessaoAdmin();
  if (!sessao) return NextResponse.json({ ok: false, msg: "Nao autenticado." }, { status: 401 });

  const dias = Number(request.nextUrl.searchParams.get("dias") ?? "7");
  const funil = await funilConversao(sessao.lojaId, Number.isFinite(dias) ? dias : 7);
  return NextResponse.json({ ok: true, funil });
}
