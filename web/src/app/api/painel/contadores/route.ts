import { NextRequest, NextResponse } from "next/server";
import { getSessaoAdmin } from "@/lib/session";
import { unreadLoja } from "@/db/queries/suporteChat";
import { totalNaoLidas } from "@/db/queries/whatsLilly";

/* Contadores do menu lateral (WhatsLilly e Suporte) numa chamada so: o painel fazia um poll pra
   cada um, cada qual validando a sessao de novo. `wl=1` quando o plano/usuario tem o WhatsLilly. */
export async function GET(request: NextRequest) {
  const sessao = await getSessaoAdmin();
  if (!sessao) return NextResponse.json({ ok: false, msg: "Nao autenticado." }, { status: 401 });

  const comWhatsLilly = request.nextUrl.searchParams.get("wl") === "1";
  const [suporte, whatslilly] = await Promise.all([
    unreadLoja(sessao.lojaId),
    comWhatsLilly ? totalNaoLidas(sessao.lojaId) : Promise.resolve(0),
  ]);
  return NextResponse.json({ ok: true, suporte, whatslilly });
}
