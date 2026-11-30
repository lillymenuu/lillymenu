/** Recurso do plano que libera configurar e exibir o cross-sell (so o Essencial tem). */
export const RECURSO_CROSS_SELL = "menu.cross_sell_config";

export type CrossSellGrupo = {
  categoria: string;
  total_produtos: number;
  exemplos: string[];
};

export type CrossSellStatusResposta = {
  ok: true;
  ativo: boolean;
  faturamento_extra: number;
  grupos: CrossSellGrupo[];
};
