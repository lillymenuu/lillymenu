/** Link opcional de um slide (flyer) do cardapio: leva o cliente pra uma promocao, outra pagina, etc.
 * Aceita caminho do proprio site ("/minhaloja?x") ou endereco http(s); sem protocolo ganha "https://".
 * Devolve "" quando vazio e null quando invalido (javascript:, texto solto, etc.). */
export function normalizarLinkFlyer(bruto: string): string | null {
  const t = bruto.trim();
  if (!t) return "";
  if (t.length > 500) return null;
  if (t.startsWith("/") && !t.startsWith("//")) return t;
  const comProtocolo = /^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`;
  try {
    const url = new URL(comProtocolo);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (!url.hostname.includes(".")) return null;
    return url.toString();
  } catch {
    return null;
  }
}

/** Le a config loja_flyers_links (JSON de strings, na mesma ordem de loja_flyers). */
export function lerLinksFlyers(raw: string | null | undefined): string[] {
  try {
    const v = JSON.parse(raw || "[]");
    return Array.isArray(v) ? v.map((x) => (typeof x === "string" ? x : "")) : [];
  } catch {
    return [];
  }
}
