import { NextResponse } from "next/server";
import { getSessaoAdmin } from "@/lib/session";
import { temRecursoPlano } from "@/db/queries/assinatura";
import { getProvedorNfceLoja } from "@/db/queries/nfce";
import { resumoContingencia, transmitirContingenciasLoja } from "@/db/queries/nfceProprio";

export const runtime = "nodejs";
export const maxDuration = 60;

/* Contingencia do emissor proprio (tela de NFC-e): GET = resumo; POST = "Transmitir agora". */
async function sessaoComEmissor() {
  const sessao = await getSessaoAdmin();
  if (!sessao) return { erro: NextResponse.json({ ok: false, msg: "Não autenticado." }, { status: 401 }) };
  if (!(await temRecursoPlano(sessao.lojaId, sessao.perfil, "menu.nfce"))) return { erro: NextResponse.json({ ok: false, msg: "Recurso exclusivo do plano Essencial." }, { status: 403 }) };
  if ((await getProvedorNfceLoja(sessao.lojaId)) !== "proprio") return { erro: NextResponse.json({ ok: true, ativo: false }) };
  return { sessao };
}

export async function GET() {
  const r = await sessaoComEmissor();
  if (r.erro) return r.erro;
  return NextResponse.json({ ok: true, ativo: true, resumo: await resumoContingencia(r.sessao.lojaId) });
}

export async function POST() {
  const r = await sessaoComEmissor();
  if (r.erro) return r.erro;
  const transmissao = await transmitirContingenciasLoja(r.sessao.lojaId);
  return NextResponse.json({ ok: true, ativo: true, transmissao, resumo: await resumoContingencia(r.sessao.lojaId) });
}
