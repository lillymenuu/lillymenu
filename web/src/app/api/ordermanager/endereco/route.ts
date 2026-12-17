import { NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { getSessaoAdmin } from "@/lib/session";
import { db } from "@/db";
import { operacaoLogs, pedidos } from "@/db/schema";
import { erroEnderecoCampos, montarEnderecoPedido, sufixoAgendamento, type EnderecoCampos } from "@/lib/endereco-pedido";

/* Edita so o endereco de entrega do pedido (modal "Editar endereço" do detalhe do pedido).
   Taxa de entrega e total nao mudam. */
export async function POST(request: Request) {
  const sessao = await getSessaoAdmin();
  if (!sessao) return NextResponse.json({ ok: false, msg: "Nao autenticado." }, { status: 401 });

  const body = await request.json().catch(() => null);
  const id = Number(body?.id ?? 0);
  const e = body?.endereco as Partial<EnderecoCampos> | undefined;
  if (!id || !e) return NextResponse.json({ ok: false, msg: "Dados invalidos." }, { status: 400 });
  const campos: EnderecoCampos = {
    cep: String(e.cep ?? ""),
    rua: String(e.rua ?? "").slice(0, 150),
    numero: String(e.numero ?? "").slice(0, 20),
    bairro: String(e.bairro ?? "").slice(0, 100),
    cidade: String(e.cidade ?? "").slice(0, 100),
    uf: String(e.uf ?? ""),
    complemento: String(e.complemento ?? "").slice(0, 150),
  };
  const erro = erroEnderecoCampos(campos);
  if (erro) return NextResponse.json({ ok: false, msg: erro });

  const [pedido] = await db
    .select({ tipo: pedidos.tipo, status: pedidos.status, endereco: pedidos.endereco_entrega })
    .from(pedidos)
    .where(and(eq(pedidos.id, id), eq(pedidos.loja_id, sessao.lojaId)))
    .limit(1);
  if (!pedido) return NextResponse.json({ ok: false, msg: "Pedido não encontrado." });
  if (pedido.tipo !== "entrega") return NextResponse.json({ ok: false, msg: "Só pedidos de entrega têm endereço." });
  if (pedido.status === "cancelado") return NextResponse.json({ ok: false, msg: "Pedido cancelado não pode ser editado." });

  /* Mantem o " | Agendamento: ..." que alguns pedidos trazem no fim do endereco. */
  const endereco = montarEnderecoPedido(campos) + sufixoAgendamento(pedido.endereco ?? "");
  await db
    .update(pedidos)
    .set({ endereco_entrega: endereco, updated_at: sql`now()` })
    .where(and(eq(pedidos.id, id), eq(pedidos.loja_id, sessao.lojaId)));

  try {
    await db.insert(operacaoLogs).values({ operador_id: sessao.id, acao: "pedido_editado", referencia: `pedido:${id}`, dados: JSON.stringify({ apenas_endereco: true }) });
  } catch {
    // log nao pode interromper o fluxo
  }
  return NextResponse.json({ ok: true, endereco });
}
