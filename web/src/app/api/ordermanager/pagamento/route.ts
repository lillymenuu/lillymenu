import { NextResponse } from "next/server";
import { getSessaoAdmin } from "@/lib/session";
import { dadosPagamentoPedido, editarPagamentoPedido } from "@/db/queries/pedidoPagamentoEditar";

/* GET: o que o modal "Editar pagamento" precisa (valor base do pedido, taxas de cartao/voucher, fiado ativo).
   POST: grava as novas formas de pagamento do pedido. */
export async function GET(request: Request) {
  const sessao = await getSessaoAdmin();
  if (!sessao) return NextResponse.json({ ok: false, msg: "Nao autenticado." }, { status: 401 });
  const id = Number(new URL(request.url).searchParams.get("id") ?? 0);
  if (!id) return NextResponse.json({ ok: false, msg: "Pedido invalido." }, { status: 400 });
  const r = await dadosPagamentoPedido(sessao.lojaId, id);
  return NextResponse.json(r.ok ? { ok: true, ...r.dados } : r);
}

export async function POST(request: Request) {
  const sessao = await getSessaoAdmin();
  if (!sessao) return NextResponse.json({ ok: false, msg: "Nao autenticado." }, { status: 401 });
  const body = await request.json().catch(() => null);
  const id = Number(body?.id ?? 0);
  if (!id || !Array.isArray(body?.pagamentos)) return NextResponse.json({ ok: false, msg: "Dados invalidos." }, { status: 400 });
  const pagamentos = (body.pagamentos as { forma?: unknown; valor?: unknown }[]).map((p) => ({ forma: String(p.forma ?? ""), valor: Number(p.valor) || 0 }));
  const r = await editarPagamentoPedido({ lojaId: sessao.lojaId, adminId: sessao.id, pedidoId: id, pagamentos, valorPago: Number(body.valor_pago) || 0 });
  return NextResponse.json(r);
}
