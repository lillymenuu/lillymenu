import "server-only";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { pedidoComboItens, pedidoItens, produtos } from "@/db/schema";

/*
 * Itens fiscais de um pedido, ja com os dados fiscais do produto — usado pelos tres
 * emissores de NFC-e (PlugNotas, Focus NFe e emissor proprio).
 *
 * Combo: o combo nao e um produto (tabela propria, sem NCM/CFOP) e o pedido_itens dele
 * guarda o id do COMBO em produto_id — fazer join com produtos por esse id pegava
 * nada (ou um produto qualquer com o mesmo id). Por isso o item de combo e "aberto"
 * nos produtos que o compoem (pedido_combo_itens), cada um com o seu fiscal, e o valor
 * do combo e rateado entre eles proporcionalmente ao preco normal de cada produto.
 */

export type ItemFiscalPedido = {
  nome: string;
  quantidade: number;
  preco: number;
  produtoId: number | null;
  codigo: string | null;
  ncm: string | null;
  cfop: string | null;
  icms: string | null;
  cest: string | null;
  origem: string | null;
  icmsAliquota: number | null;
  icmsReducao: number | null;
  pisCst: string | null;
  pisAliquota: number | null;
  cofinsCst: string | null;
  cofinsAliquota: number | null;
};

const colunasFiscais = {
  produtoId: produtos.id,
  produtoNome: produtos.nome,
  precoNormal: produtos.preco,
  codigo: produtos.codigo,
  ncm: produtos.ncm,
  cfop: produtos.cfop,
  icms: produtos.icms_situacao_tributaria,
  cest: produtos.cest,
  origem: produtos.origem_mercadoria,
  icmsAliquota: produtos.icms_aliquota,
  icmsReducao: produtos.icms_reducao_base,
  pisCst: produtos.pis_cst,
  pisAliquota: produtos.pis_aliquota,
  cofinsCst: produtos.cofins_cst,
  cofinsAliquota: produtos.cofins_aliquota,
};

type DadosFiscaisItem = Omit<ItemFiscalPedido, "nome" | "quantidade" | "preco">;

function fiscalDe(l: DadosFiscaisItem): DadosFiscaisItem {
  return {
    produtoId: l.produtoId,
    codigo: l.codigo,
    ncm: l.ncm,
    cfop: l.cfop,
    icms: l.icms,
    cest: l.cest,
    origem: l.origem,
    icmsAliquota: l.icmsAliquota,
    icmsReducao: l.icmsReducao,
    pisCst: l.pisCst,
    pisAliquota: l.pisAliquota,
    cofinsCst: l.cofinsCst,
    cofinsAliquota: l.cofinsAliquota,
  };
}

const centavos = (v: number) => Math.round(v * 100);

export async function itensFiscaisDoPedido(pedidoId: number): Promise<ItemFiscalPedido[]> {
  const itens = await db
    .select({ id: pedidoItens.id, nome: pedidoItens.produto_nome, quantidade: pedidoItens.quantidade, preco: pedidoItens.preco, ...colunasFiscais })
    .from(pedidoItens)
    .leftJoin(produtos, eq(produtos.id, pedidoItens.produto_id))
    .where(eq(pedidoItens.pedido_id, pedidoId))
    .orderBy(pedidoItens.id);
  if (itens.length === 0) return [];

  const componentes = await db
    .select({ pedidoItemId: pedidoComboItens.pedido_item_id, quantidade: pedidoComboItens.quantidade, ...colunasFiscais })
    .from(pedidoComboItens)
    .leftJoin(produtos, eq(produtos.id, pedidoComboItens.produto_id))
    .where(inArray(pedidoComboItens.pedido_item_id, itens.map((i) => i.id)))
    .orderBy(pedidoComboItens.id);

  const resultado: ItemFiscalPedido[] = [];
  for (const item of itens) {
    const qtdItem = item.quantidade ?? 0;
    const precoItem = item.preco ?? 0;
    const doCombo = componentes.filter((c) => c.pedidoItemId === item.id && c.quantidade > 0);

    if (doCombo.length === 0) {
      resultado.push({ nome: item.nome ?? "Item", quantidade: qtdItem, preco: precoItem, ...fiscalDe(item) });
      continue;
    }

    // Rateio do valor do combo (preco x qtd) pelos componentes, em centavos: peso = preco
    // normal x quantidade (sem preco cadastrado, pesa pela quantidade); o ultimo fecha a conta.
    const totalCombo = centavos(precoItem * qtdItem);
    const pesos = doCombo.map((c) => (c.precoNormal && c.precoNormal > 0 ? c.precoNormal : 1) * c.quantidade);
    const somaPesos = pesos.reduce((a, b) => a + b, 0);
    let distribuido = 0;
    doCombo.forEach((c, idx) => {
      const parte = idx === doCombo.length - 1 ? totalCombo - distribuido : Math.round((totalCombo * pesos[idx]) / somaPesos);
      distribuido += parte;
      const nome = `${c.produtoNome ?? "Item"} (${item.nome ?? "Combo"})`;
      // Valor unitario com 2 casas e exato: se a parte nao divide pela quantidade, a sobra
      // de centavos vai numa linha separada de 1 unidade (vProd = qtd x vUnCom sempre bate).
      const unitario = Math.floor(parte / c.quantidade);
      const sobra = parte - unitario * c.quantidade;
      if (sobra === 0 || c.quantidade === 1) {
        resultado.push({ nome, quantidade: c.quantidade, preco: parte / c.quantidade / 100, ...fiscalDe(c) });
      } else {
        resultado.push({ nome, quantidade: c.quantidade - 1, preco: unitario / 100, ...fiscalDe(c) });
        resultado.push({ nome, quantidade: 1, preco: (unitario + sobra) / 100, ...fiscalDe(c) });
      }
    });
  }
  return resultado;
}
