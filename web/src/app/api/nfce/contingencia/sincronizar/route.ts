import { NextResponse } from "next/server";
import { getSessaoAdmin } from "@/lib/session";
import { temRecursoPlano } from "@/db/queries/assinatura";
import { getProvedorNfceLoja } from "@/db/queries/nfce";
import { sincronizarContingenciasLoja } from "@/db/queries/nfceProprio";

export const runtime = "nodejs";
export const maxDuration = 60;

/* Monitor do painel (components/nfce/contingencia-monitor): transmite as NFC-e de contingencia
   pendentes da loja quando houver (no maximo uma tentativa a cada 90 s por loja). */
export async function POST() {
  const sessao = await getSessaoAdmin();
  if (!sessao) return NextResponse.json({ ok: false, msg: "Não autenticado." }, { status: 401 });
  if (!(await temRecursoPlano(sessao.lojaId, sessao.perfil, "menu.nfce")) || (await getProvedorNfceLoja(sessao.lojaId)) !== "proprio") {
    return NextResponse.json({ ok: true, ativo: false });
  }
  const transmissao = await sincronizarContingenciasLoja(sessao.lojaId);
  return NextResponse.json({ ok: true, ativo: true, transmissao });
}
