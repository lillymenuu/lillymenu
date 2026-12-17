import { NextRequest, NextResponse, after } from "next/server";
import { getSessaoAdmin } from "@/lib/session";
import { temRecursoPlano } from "@/db/queries/assinatura";
import { acoesNotaFiscal, emitirNfceDoPedido, getCpfCnpjNotaPedido, getNotaFiscalDaLoja, salvarCpfCnpjNotaPedido } from "@/db/queries/nfce";
import { validarCpfCnpj } from "@/lib/cpfCnpj";
import { transmitirContingenciasLoja } from "@/db/queries/nfceProprio";

export async function GET(request: NextRequest) {
  const sessao = await getSessaoAdmin();
  if (!sessao) return NextResponse.json({ ok: false, msg: "Não autenticado." }, { status: 401 });

  const disponivel = await temRecursoPlano(sessao.lojaId, sessao.perfil, "menu.nfce");
  if (!disponivel) return NextResponse.json({ ok: false, msg: "Recurso exclusivo do plano Essencial." }, { status: 403 });

  const pedidoId = Number(request.nextUrl.searchParams.get("pedidoId"));
  if (!pedidoId) return NextResponse.json({ ok: false, msg: "pedidoId inválido." }, { status: 400 });

  const nota = await getNotaFiscalDaLoja(sessao.lojaId, pedidoId);
  const cpfCnpjNota = await getCpfCnpjNotaPedido(sessao.lojaId, pedidoId);
  return NextResponse.json({ ok: true, nota, cpfCnpjNota, ...(await acoesNotaFiscal(sessao.lojaId, nota)) });
}

export async function POST(request: NextRequest) {
  const sessao = await getSessaoAdmin();
  if (!sessao) return NextResponse.json({ ok: false, msg: "Não autenticado." }, { status: 401 });

  const disponivel = await temRecursoPlano(sessao.lojaId, sessao.perfil, "menu.nfce");
  if (!disponivel) return NextResponse.json({ ok: false, msg: "Recurso exclusivo do plano Essencial." }, { status: 403 });

  const body = await request.json().catch(() => null);
  const pedidoId = Number(body?.pedidoId);
  if (!pedidoId) return NextResponse.json({ ok: false, msg: "pedidoId inválido." }, { status: 400 });

  // CPF/CNPJ informado no modal do pedido: grava no pedido antes de emitir (so enquanto a nota ainda pode ser emitida).
  if (typeof body?.cpfCnpj === "string") {
    const doc = body.cpfCnpj.replace(/\D/g, "");
    if (doc !== "" && !validarCpfCnpj(doc)) return NextResponse.json({ ok: false, msg: "CPF/CNPJ inválido." }, { status: 400 });
    const notaAtual = await getNotaFiscalDaLoja(sessao.lojaId, pedidoId);
    if ((await acoesNotaFiscal(sessao.lojaId, notaAtual)).podeEmitir) await salvarCpfCnpjNotaPedido(sessao.lojaId, pedidoId, doc || null);
  }

  const resultado = await emitirNfceDoPedido(sessao.lojaId, pedidoId);
  if (!resultado.ok) {
    // A nota pode ter sido gravada como rejeitada/erro — devolve o estado atual pra tela mostrar o motivo.
    const nota = await getNotaFiscalDaLoja(sessao.lojaId, pedidoId);
    return NextResponse.json({ ok: false, msg: resultado.erro, produtosSemFiscal: resultado.produtosSemFiscal, nota, ...(await acoesNotaFiscal(sessao.lojaId, nota)) }, { status: 400 });
  }
  // Emissao normal autorizada no emissor proprio = SEFAZ no ar: transmite as contingencias pendentes em segundo plano.
  if (resultado.nota.provedor === "proprio" && resultado.nota.status === "concluido") {
    const lojaId = sessao.lojaId;
    after(() => transmitirContingenciasLoja(lojaId).catch((e) => console.error("[nfce-contingencia]", e)));
  }
  return NextResponse.json({ ok: true, nota: resultado.nota, ...(await acoesNotaFiscal(sessao.lojaId, resultado.nota)) });
}
