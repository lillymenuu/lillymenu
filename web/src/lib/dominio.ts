/* Dominio personalizado do cardapio (recurso do plano Essencial: menu.dominio_personalizado).
   Funcoes puras, usadas no painel, nas APIs e no proxy. */

export const RECURSO_DOMINIO = "menu.dominio_personalizado";

/** Header que o proxy poe na requisicao quando o cardapio foi aberto pelo dominio da loja. */
export const HEADER_DOMINIO_LOJA = "x-lm-dominio-loja";

/* Sufixos de dois niveis mais comuns: "sualoja.com.br" e um dominio raiz (nao um subdominio). */
const SUFIXOS_DUPLOS = new Set([
  "com.br", "net.br", "org.br", "art.br", "adv.br", "app.br", "blog.br", "dev.br", "eng.br", "eti.br",
  "emp.br", "ind.br", "inf.br", "log.br", "med.br", "rec.br", "srv.br", "tec.br", "tur.br", "tv.br",
  "com.pt", "co.uk", "com.ar", "com.mx", "com.co",
]);

/** "https://www.SuaLoja.com.br/abc" -> "sualoja.com.br". Retorna "" se nao for um dominio valido. */
export function normalizarDominio(entrada: string): string {
  let d = entrada.trim().toLowerCase();
  d = d.replace(/^[a-z]+:\/\//, "").split(/[/?#]/)[0].replace(/:\d+$/, "").replace(/\.$/, "");
  if (d.startsWith("www.")) d = d.slice(4);
  if (d.length > 253) return "";
  const rotulos = d.split(".");
  if (rotulos.length < 2) return "";
  const rotuloValido = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/;
  if (!rotulos.every((r) => rotuloValido.test(r))) return "";
  if (!/^[a-z]{2,}$/.test(rotulos[rotulos.length - 1])) return "";
  return d;
}

/** true para "sualoja.com.br" / "sualoja.com"; false para "cardapio.sualoja.com.br". */
export function ehDominioRaiz(dominio: string): boolean {
  const rotulos = dominio.split(".");
  if (rotulos.length === 2) return true;
  return rotulos.length === 3 && SUFIXOS_DUPLOS.has(rotulos.slice(1).join("."));
}

/** Nome do registro DNS como o lojista digita no painel do registrador ("@", "www", "cardapio"). */
export function nomeRegistroDns(host: string, dominioRaiz: string): string {
  if (host === dominioRaiz) return "@";
  return host.endsWith(`.${dominioRaiz}`) ? host.slice(0, -(dominioRaiz.length + 1)) : host;
}

/** Raiz registravel de um host ("cardapio.sualoja.com.br" -> "sualoja.com.br"). */
export function dominioRaizDe(host: string): string {
  const rotulos = host.split(".");
  const duplo = rotulos.length >= 3 && SUFIXOS_DUPLOS.has(rotulos.slice(-2).join("."));
  return rotulos.slice(duplo ? -3 : -2).join(".");
}

/** Hosts do proprio sistema (painel/cardapio padrao) — nunca tratados como dominio de loja. */
export function ehHostDoSistema(host: string): boolean {
  const h = host.toLowerCase().replace(/:\d+$/, "");
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local")) return true;
  if (/^[\d.]+$/.test(h) || h.includes(":")) return true; // IPv4 / IPv6 (rede local)
  if (h.endsWith(".vercel.app")) return true;
  const principais = (process.env.NEXT_PUBLIC_HOSTS_SISTEMA ?? "lillymenu.com")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return principais.some((p) => h === p || h.endsWith(`.${p}`));
}
