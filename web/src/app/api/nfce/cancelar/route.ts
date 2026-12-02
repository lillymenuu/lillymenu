import { NextRequest, NextResponse } from "next/server";
import { getSessaoAdmin } from "@/lib/session";
import { temRecursoPlano } from "@/db/queries/assinatura";
import { acoesNotaFiscal, cancelarNotaFiscal, getNotaFiscalDaLoja } from "@/db/queries/nfce";

/* Cancelamento da NFC-e de um pedido (evento na SEFAZ). Prazo legal curto — em geral 30 minutos apos a autorizacao; fora dele a SEFAZ rejeita. */
export async function POST(request: NextRequest) {
  const sessao = await getSessaoAdmin();
  if (!sessao) return NextResponse.json({ ok: false, msg: "Não autenticado." }, { status: 401 });

  const disponivel = await temRecursoPlano(sessao.lojaId, sessao.perfil, "menu.nfce");
  if (!disponivel) return NextResponse.json({ ok: false, msg: "Recurso exclusivo do plano Essencial." }, { status: 403 });

  const body = await request.json().catch(() => null);
  const pedidoId = Number(body?.pedidoId);
  const justificativa = typeof body?.justificativa === "string" ? body.justificativa.trim() : "";
  if (!pedidoId) return NextResponse.json({ ok: false, msg: "pedidoId inválido." }, { status: 400 });
  if (justificativa.length < 15) return NextResponse.json({ ok: false, msg: "A justificativa precisa ter pelo menos 15 caracteres." }, { status: 400 });

  const resultado = await cancelarNotaFiscal(sessao.lojaId, pedidoId, justificativa);
  if (!resultado.ok) return NextResponse.json({ ok: false, msg: resultado.erro }, { status: 400 });

  const nota = await getNotaFiscalDaLoja(sessao.lojaId, pedidoId);
  return NextResponse.json({ ok: true, nota, ...(await acoesNotaFiscal(sessao.lojaId, nota)) });
}
