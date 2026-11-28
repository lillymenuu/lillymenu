import { neon } from "@neondatabase/serverless";
import { RECURSO_DOMINIO } from "@/lib/dominio";

/*
 * Usado so pelo proxy.ts: descobre a loja de um dominio personalizado. Consulta SQL direta (o
 * `db` do drizzle importa "server-only") e cache em memoria por instancia, inclusive negativo,
 * para nao ir ao banco a cada requisicao.
 */

export type LojaDoDominio = { lojaId: number; slug: string; liberado: boolean };

const TTL_MS = 60_000;
const cache = new Map<string, { valor: LojaDoDominio | null; expira: number }>();

export async function lojaPorDominio(host: string): Promise<LojaDoDominio | null> {
  const dominio = host.toLowerCase().replace(/:\d+$/, "").replace(/^www\./, "");
  const agora = Date.now();
  const emCache = cache.get(dominio);
  if (emCache && emCache.expira > agora) return emCache.valor;

  let valor: LojaDoDominio | null = null;
  try {
    const url = process.env.DATABASE_URL;
    if (!url) return null;
    const sql = neon(url);
    const linhas = (await sql`
      select c.loja_id,
        (select valor from configuracoes where loja_id = c.loja_id and chave = 'link_loja' limit 1) as link,
        (select p.recursos_json from assinaturas a left join planos p on p.id = a.plano_id
           where a.loja_id = c.loja_id order by a.id desc limit 1) as recursos
      from configuracoes c
      where c.chave = 'dominio_personalizado' and c.valor = ${dominio}
      limit 1`) as { loja_id: number; link: string | null; recursos: string | null }[];
    const l = linhas[0];
    if (l) {
      valor = { lojaId: Number(l.loja_id), slug: slugDoLink(l.link ?? ""), liberado: planoLibera(l.recursos) };
    }
  } catch {
    // Falha de banco: nao cacheia, tenta de novo na proxima requisicao.
    return emCache?.valor ?? null;
  }

  if (cache.size > 5000) cache.clear();
  cache.set(dominio, { valor, expira: agora + TTL_MS });
  return valor;
}

/* Mesma regra de temRecursoPlano(): sem recursos_json o plano nao tem restricao. */
function planoLibera(recursosJson: string | null): boolean {
  if (!recursosJson) return true;
  try {
    const lista = JSON.parse(recursosJson) as unknown;
    return !Array.isArray(lista) || lista.map(String).includes(RECURSO_DOMINIO);
  } catch {
    return true;
  }
}

function slugDoLink(link: string): string {
  const m = link.match(/\/([^/?#]+)\/?$/);
  return (m ? decodeURIComponent(m[1]) : link).replace(/\.php$/i, "").trim();
}
