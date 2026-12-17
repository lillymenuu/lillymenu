import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db, withTransaction } from "@/db";
import { clientes, fiadoLancamentos, operacaoLogs, pedidoPagamentos, pedidos } from "@/db/schema";
import { getConfig } from "@/db/queries/config";
import { timestampLoja } from "@/db/queries/tempo";
import { estornarFiadoDoPedido, fiadoLiquidoDoPedido } from "@/db/queries/fiadoPedido";
import { getNotaFiscalDaLoja } from "@/db/queries/nfce";
import { syncOrderRevenue } from "@/db/queries/financeiroSync";
import { taxasPagamentoPorForma } from "@/db/queries/pdvSalvar";

/*
 * Editar so o pagamento de um pedido (modal "Editar pagamento" do detalhe do pedido), sem passar
 * pelo PDV: itens, estoque, cupom, desconto e cashback ficam como estao. Mesma regra do PDV
 * (pdvSalvar, caminho "so pagamento"): a taxa de cartao/voucher incide sobre cada linha registrada
 * na forma correspondente, o total do pedido passa a ser base + essa taxa e a soma das linhas
 * precisa fechar com ele; dinheiro guarda o recebido e o troco; fiado estorna o antigo e lanca o novo.
 */

const FORMAS_VALIDAS = new Set(["dinheiro", "credito", "debito", "pix", "voucher", "outro", "fiado"]);

export type PagamentoEdicao = { forma: string; valor: number };

export type DadosPagamentoPedido = {
  /** Valor do pedido sem a taxa de cartao/voucher (o que o cliente paga antes de escolher a forma). */
  base: number;
  taxas: { credito: number; debito: number; voucher: number };
  fiadoAtivo: boolean;
};

const arred = (n: number) => Math.round(n * 100) / 100;

async function carregarPedido(lojaId: number, pedidoId: number) {
  const [p] = await db
    .select({ id: pedidos.id, status: pedidos.status, total: pedidos.total, taxaMaquininha: pedidos.taxa_maquininha, clienteId: pedidos.cliente_id })
    .from(pedidos)
    .where(and(eq(pedidos.id, pedidoId), eq(pedidos.loja_id, lojaId)))
    .limit(1);
  return p ?? null;
}

/** NFC-e autorizada (ou em processamento) ja levou a forma de pagamento: trocar aqui deixaria o pedido diferente da nota. */
async function bloqueioNfce(lojaId: number, pedidoId: number): Promise<string | null> {
  const nota = await getNotaFiscalDaLoja(lojaId, pedidoId);
  if (nota && (nota.status === "concluido" || nota.status === "processando")) {
    return "Este pedido já tem NFC-e emitida. Cancele a nota antes de trocar o pagamento.";
  }
  return null;
}

export async function dadosPagamentoPedido(lojaId: number, pedidoId: number): Promise<{ ok: true; dados: DadosPagamentoPedido } | { ok: false; msg: string }> {
  const pedido = await carregarPedido(lojaId, pedidoId);
  if (!pedido) return { ok: false, msg: "Pedido não encontrado." };
  const [taxas, fiado] = await Promise.all([taxasPagamentoPorForma(lojaId), getConfig(lojaId, "pagamento_fiado_ativo", "0")]);
  return {
    ok: true,
    dados: {
      base: arred(Number(pedido.total ?? 0) - Number(pedido.taxaMaquininha ?? 0)),
      taxas: { credito: taxas.credito ?? 0, debito: taxas.debito ?? 0, voucher: taxas.voucher ?? 0 },
      fiadoAtivo: fiado === "1",
    },
  };
}

export async function editarPagamentoPedido(input: {
  lojaId: number;
  adminId: number;
  pedidoId: number;
  pagamentos: PagamentoEdicao[];
  /** Quanto o cliente entregou em dinheiro (>= linha em dinheiro; a diferenca vira troco). */
  valorPago: number;
}): Promise<{ ok: true } | { ok: false; msg: string }> {
  const { lojaId, adminId, pedidoId } = input;
  const pedido = await carregarPedido(lojaId, pedidoId);
  if (!pedido) return { ok: false, msg: "Pedido não encontrado." };
  if (pedido.status === "cancelado") return { ok: false, msg: "Pedido cancelado não pode ter o pagamento alterado." };
  const msgNfce = await bloqueioNfce(lojaId, pedidoId);
  if (msgNfce) return { ok: false, msg: msgNfce };

  const [taxasPorForma, fiadoCfg] = await Promise.all([taxasPagamentoPorForma(lojaId), getConfig(lojaId, "pagamento_fiado_ativo", "0")]);

  const linhas: PagamentoEdicao[] = [];
  for (const p of input.pagamentos ?? []) {
    const forma = String(p.forma ?? "");
    const valor = arred(Number(p.valor) || 0);
    if (!FORMAS_VALIDAS.has(forma) || valor <= 0) continue;
    if (forma === "fiado" && fiadoCfg !== "1") return { ok: false, msg: "Fiado não está ativo nas formas de pagamento." };
    linhas.push({ forma, valor });
  }
  if (linhas.length === 0) return { ok: false, msg: "Registre ao menos um pagamento." };

  const base = arred(Number(pedido.total ?? 0) - Number(pedido.taxaMaquininha ?? 0));
  const taxaMaquininha = arred(linhas.reduce((s, p) => s + p.valor * ((taxasPorForma[p.forma] ?? 0) / 100), 0));
  const total = arred(base + taxaMaquininha);
  const soma = arred(linhas.reduce((s, p) => s + p.valor, 0));
  if (Math.abs(soma - total) > 0.01) return { ok: false, msg: "A soma dos pagamentos precisa ser igual ao total do pedido." };

  const dinheiro = arred(linhas.filter((p) => p.forma === "dinheiro").reduce((s, p) => s + p.valor, 0));
  let valorPago: number | null = null;
  let troco: number | null = null;
  if (dinheiro > 0) {
    valorPago = Math.max(arred(Number(input.valorPago) || 0), dinheiro);
    troco = arred(valorPago - dinheiro);
  }
  const fiadoTotal = arred(linhas.filter((p) => p.forma === "fiado").reduce((s, p) => s + p.valor, 0));
  if (fiadoTotal > 0 && !pedido.clienteId) return { ok: false, msg: "Pedido sem cliente não pode ir para o fiado." };

  try {
    await withTransaction(async (tx) => {
      await tx
        .update(pedidos)
        .set({ taxa_maquininha: taxaMaquininha, total, forma_pagamento: linhas[0].forma, valor_pago: valorPago, troco, updated_at: sql`now()` })
        .where(and(eq(pedidos.id, pedidoId), eq(pedidos.loja_id, lojaId)));

      await tx.delete(pedidoPagamentos).where(and(eq(pedidoPagamentos.pedido_id, pedidoId), eq(pedidoPagamentos.loja_id, lojaId)));
      const agora = await timestampLoja(lojaId);
      for (const p of linhas) {
        await tx.insert(pedidoPagamentos).values({
          criado_em: agora,
          pedido_id: pedidoId,
          forma: p.forma,
          valor: p.valor,
          taxa_maquininha: arred(p.valor * ((taxasPorForma[p.forma] ?? 0) / 100)),
          loja_id: lojaId,
        });
      }

      /* Fiado: se a parte no fiado mudou, estorna a antiga e lanca a nova (igual ao PDV). */
      const fiadoAtual = await fiadoLiquidoDoPedido(tx, lojaId, pedidoId);
      if (Math.abs(fiadoAtual.valor - fiadoTotal) > 0.009) {
        await estornarFiadoDoPedido(tx, lojaId, pedidoId, adminId, "Pagamento do pedido editado");
        if (fiadoTotal > 0.009 && pedido.clienteId) {
          const [c] = await tx.select({ saldo: clientes.saldo_fiado }).from(clientes).where(and(eq(clientes.id, pedido.clienteId), eq(clientes.loja_id, lojaId))).limit(1);
          const saldoAntes = Number(c?.saldo ?? 0);
          const saldoDepois = arred(saldoAntes + fiadoTotal);
          await tx.update(clientes).set({ saldo_fiado: saldoDepois }).where(and(eq(clientes.id, pedido.clienteId), eq(clientes.loja_id, lojaId)));
          await tx.insert(fiadoLancamentos).values({ criado_em: agora, loja_id: lojaId, cliente_id: pedido.clienteId, pedido_id: pedidoId, operador_id: adminId, tipo: "venda", valor: fiadoTotal, saldo_antes: saldoAntes, saldo_depois: saldoDepois });
        }
      }
    });
  } catch (e) {
    return { ok: false, msg: e instanceof Error ? e.message : "Erro ao salvar o pagamento." };
  }

  try {
    await syncOrderRevenue(lojaId, pedidoId);
  } catch (e) {
    console.error("Erro ao sincronizar pagamento editado no financeiro:", e);
  }
  try {
    await db.insert(operacaoLogs).values({ operador_id: adminId, acao: "pedido_editado", referencia: `pedido:${pedidoId}`, dados: JSON.stringify({ apenas_pagamento: true }) });
  } catch {
    // log nao pode interromper o fluxo
  }
  return { ok: true };
}
