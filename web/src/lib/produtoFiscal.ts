/*
 * Campos fiscais "avancados" do produto, usados so pelo emissor proprio de NFC-e
 * (Regime Normal e CEST). Ficam agrupados num objeto pra atravessar as camadas
 * (query -> API -> formulario) sem espalhar oito campos soltos. Vazio/nulo = padrao
 * do emissor: origem 0, PIS/COFINS CST 49 sem aliquota (Simples Nacional).
 */

export type ProdutoFiscalExtra = {
  cest: string | null;
  origem: string | null;
  icmsAliquota: number | null;
  icmsReducaoBase: number | null;
  pisCst: string | null;
  pisAliquota: number | null;
  cofinsCst: string | null;
  cofinsAliquota: number | null;
};

export const FISCAL_EXTRA_VAZIO: ProdutoFiscalExtra = {
  cest: null,
  origem: null,
  icmsAliquota: null,
  icmsReducaoBase: null,
  pisCst: null,
  pisAliquota: null,
  cofinsCst: null,
  cofinsAliquota: null,
};

export const ORIGENS_MERCADORIA: Record<string, string> = {
  "0": "0 - Nacional",
  "1": "1 - Estrangeira, importação direta",
  "2": "2 - Estrangeira, adquirida no mercado interno",
  "3": "3 - Nacional, conteúdo importado > 40% e ≤ 70%",
  "4": "4 - Nacional, processos produtivos básicos",
  "5": "5 - Nacional, conteúdo importado ≤ 40%",
  "6": "6 - Estrangeira, importação direta sem similar (CAMEX)",
  "7": "7 - Estrangeira, mercado interno sem similar (CAMEX)",
  "8": "8 - Nacional, conteúdo importado > 70%",
};

const digitos = (v: unknown, max: number) => {
  const d = String(v ?? "").replace(/\D/g, "").slice(0, max);
  return d || null;
};

const percentual = (v: unknown, maximo: number) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(String(v).replace(",", "."));
  return Number.isFinite(n) && n >= 0 && n <= maximo ? n : null;
};

/** Valida o que veio do navegador. undefined = nao veio (salvar nao mexe nesses campos). */
export function normalizarFiscalExtra(raw: unknown): ProdutoFiscalExtra | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  const origem = digitos(r.origem, 1);
  return {
    cest: digitos(r.cest, 7),
    origem: origem && origem in ORIGENS_MERCADORIA ? origem : null,
    icmsAliquota: percentual(r.icmsAliquota, 100),
    icmsReducaoBase: percentual(r.icmsReducaoBase, 100),
    pisCst: digitos(r.pisCst, 2)?.padStart(2, "0") ?? null,
    pisAliquota: percentual(r.pisAliquota, 100),
    cofinsCst: digitos(r.cofinsCst, 2)?.padStart(2, "0") ?? null,
    cofinsAliquota: percentual(r.cofinsAliquota, 100),
  };
}
