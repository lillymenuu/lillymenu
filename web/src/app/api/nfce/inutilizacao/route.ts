import { NextRequest, NextResponse } from "next/server";
import { getSessaoAdmin } from "@/lib/session";
import { temRecursoPlano } from "@/db/queries/assinatura";
import { getProvedorNfceLoja } from "@/db/queries/nfce";
import { inutilizarNumeracao, resumoInutilizacao } from "@/db/queries/nfceProprio";

export const runtime = "nodejs";

/* Inutilizacao de numeracao da NFC-e (emissor proprio): GET = lacunas + historico; POST = inutilizar uma faixa. */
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
  return NextResponse.json({ ok: true, ativo: true, resumo: await resumoInutilizacao(r.sessao.lojaId) });
}

export async function POST(request: NextRequest) {
  const r = await sessaoComEmissor();
  if (r.erro) return r.erro;
  const body = await request.json().catch(() => null);
  const resultado = await inutilizarNumeracao(r.sessao.lojaId, {
    inicial: Number(body?.inicial),
    final: Number(body?.final),
    justificativa: String(body?.justificativa ?? ""),
  });
  if (!resultado.ok) return NextResponse.json({ ok: false, msg: resultado.erro }, { status: 400 });
  return NextResponse.json({ ok: true, protocolo: resultado.protocolo, resumo: await resumoInutilizacao(r.sessao.lojaId) });
}
