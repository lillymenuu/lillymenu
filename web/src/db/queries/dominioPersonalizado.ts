import "server-only";
import { and, eq, inArray, ne } from "drizzle-orm";
import { db } from "@/db";
import { configuracoes } from "@/db/schema";
import { getConfigs } from "@/db/queries/config";
import { dominioRaizDe, ehDominioRaiz, ehHostDoSistema, nomeRegistroDns, normalizarDominio } from "@/lib/dominio";

/*
 * Dominio personalizado do cardapio. O dominio e adicionado ao projeto na Vercel (que emite o HTTPS
 * sozinha); o proxy.ts mapeia o host para a loja. Guardado em `configuracoes`:
 *   dominio_personalizado = "sualoja.com.br" (sem www)
 *   dominio_status        = "pendente" | "ativo"
 * Dominio raiz tambem ganha o "www." na Vercel, redirecionando (308) para o raiz.
 */

const CHAVE_DOMINIO = "dominio_personalizado";
const CHAVE_STATUS = "dominio_status";

/* Valores padrao da Vercel; a API de config pode devolver recomendacoes especificas do projeto. */
const IP_PADRAO = "76.76.21.21";
const CNAME_PADRAO = "cname.vercel-dns.com";

export type RegistroDns = { tipo: string; nome: string; valor: string; motivo?: string };

export type StatusDominio =
  | { configurado: false }
  | {
      configurado: true;
      dominio: string;
      ativo: boolean;
      /** Registros que o lojista precisa criar no registrador (vazio quando ja esta tudo certo). */
      registros: RegistroDns[];
      erro?: string;
    };

type Resultado<T> = { ok: true; dados: T } | { ok: false; msg: string };

function credenciais(): { token: string; projeto: string; time: string } | null {
  const token = process.env.VERCEL_API_TOKEN ?? "";
  const projeto = process.env.VERCEL_PROJECT_ID ?? "";
  if (!token || !projeto) return null;
  return { token, projeto, time: process.env.VERCEL_TEAM_ID ?? "" };
}

async function vercel<T>(metodo: string, caminho: string, corpo?: unknown): Promise<{ status: number; dados: T & { error?: { code?: string; message?: string } } }> {
  const cred = credenciais();
  if (!cred) throw new Error("SEM_CREDENCIAIS");
  const url = new URL(`https://api.vercel.com${caminho.replace("{projeto}", encodeURIComponent(cred.projeto))}`);
  if (cred.time) url.searchParams.set("teamId", cred.time);
  const res = await fetch(url, {
    method: metodo,
    headers: { Authorization: `Bearer ${cred.token}`, "Content-Type": "application/json" },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
  const dados = (await res.json().catch(() => ({}))) as T & { error?: { code?: string; message?: string } };
  return { status: res.status, dados };
}

/** Hosts que vao para a Vercel: o dominio e, se for raiz, tambem o www. */
function hostsDoDominio(dominio: string): string[] {
  return ehDominioRaiz(dominio) ? [dominio, `www.${dominio}`] : [dominio];
}

async function adicionarNaVercel(host: string, redirecionarPara?: string): Promise<Resultado<null>> {
  const corpo = redirecionarPara ? { name: host, redirect: redirecionarPara, redirectStatusCode: 308 } : { name: host };
  const { status, dados } = await vercel("POST", "/v10/projects/{projeto}/domains", corpo);
  if (status >= 200 && status < 300) return { ok: true, dados: null };
  const codigo = dados.error?.code ?? "";
  // Ja estava no projeto (ex.: lojista removeu e adicionou de novo): segue.
  if (status === 409 && codigo === "domain_already_in_use") {
    const existente = await vercel<{ name?: string }>("GET", `/v9/projects/{projeto}/domains/${encodeURIComponent(host)}`);
    if (existente.status === 200) return { ok: true, dados: null };
    return { ok: false, msg: "Esse domínio já está em uso em outro site. Remova-o de lá antes de conectar aqui." };
  }
  if (codigo === "invalid_domain" || codigo === "invalid_name") return { ok: false, msg: "Domínio inválido." };
  return { ok: false, msg: dados.error?.message ? `Não foi possível conectar o domínio: ${dados.error.message}` : "Não foi possível conectar o domínio." };
}

async function removerDaVercel(host: string): Promise<void> {
  try {
    await vercel("DELETE", `/v9/projects/{projeto}/domains/${encodeURIComponent(host)}`);
  } catch {
    // sem credenciais ou falha de rede: o dominio sai do banco mesmo assim
  }
}

type DominioProjeto = { name: string; verified: boolean; verification?: { type: string; domain: string; value: string; reason?: string }[] };
type ConfigDominio = {
  misconfigured?: boolean;
  recommendedIPv4?: { rank?: number; value: string[] }[];
  recommendedCNAME?: { rank?: number; value: string }[];
};

/** Situacao de um host na Vercel: registros que faltam (TXT de verificacao e/ou A/CNAME). */
async function situacaoHost(host: string, dominioRaiz: string): Promise<{ ok: boolean; registros: RegistroDns[] }> {
  const registros: RegistroDns[] = [];

  const proj = await vercel<DominioProjeto>("GET", `/v9/projects/{projeto}/domains/${encodeURIComponent(host)}`);
  let verificado = proj.status === 200 && proj.dados.verified;
  if (proj.status === 200 && !verificado) {
    // Tenta verificar agora (o TXT pode ter acabado de propagar).
    const ver = await vercel<DominioProjeto>("POST", `/v9/projects/{projeto}/domains/${encodeURIComponent(host)}/verify`);
    verificado = ver.status === 200 && ver.dados.verified;
    if (!verificado) {
      for (const v of proj.dados.verification ?? []) {
        registros.push({ tipo: v.type, nome: nomeRegistroDns(v.domain, dominioRaiz), valor: v.value, motivo: "Confirma que o domínio é seu" });
      }
    }
  }

  const cfg = await vercel<ConfigDominio>("GET", `/v6/domains/${encodeURIComponent(host)}/config`);
  const dnsOk = cfg.status === 200 && cfg.dados.misconfigured === false;
  if (!dnsOk) {
    const nome = nomeRegistroDns(host, dominioRaiz);
    if (nome === "@") {
      const ip = [...(cfg.dados.recommendedIPv4 ?? [])].sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0))[0]?.value?.[0] ?? IP_PADRAO;
      registros.push({ tipo: "A", nome, valor: ip, motivo: "Aponta o domínio para o cardápio" });
    } else {
      const cname = [...(cfg.dados.recommendedCNAME ?? [])].sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0))[0]?.value ?? CNAME_PADRAO;
      registros.push({ tipo: "CNAME", nome, valor: cname.replace(/\.$/, ""), motivo: "Aponta o domínio para o cardápio" });
    }
  }

  return { ok: verificado && dnsOk, registros };
}

async function salvarConfig(lojaId: number, chave: string, valor: string): Promise<void> {
  await db
    .insert(configuracoes)
    .values({ loja_id: lojaId, chave, valor })
    .onConflictDoUpdate({ target: [configuracoes.loja_id, configuracoes.chave], set: { valor } });
}

export async function lerDominioLoja(lojaId: number): Promise<{ dominio: string; ativo: boolean }> {
  const cfg = await getConfigs(lojaId, [CHAVE_DOMINIO, CHAVE_STATUS]);
  return { dominio: cfg[CHAVE_DOMINIO] ?? "", ativo: cfg[CHAVE_STATUS] === "ativo" };
}

export async function statusDominio(lojaId: number): Promise<StatusDominio> {
  const { dominio, ativo: ativoAntes } = await lerDominioLoja(lojaId);
  if (!dominio) return { configurado: false };
  if (!credenciais()) return { configurado: true, dominio, ativo: ativoAntes, registros: [], erro: "A conexão de domínios ainda não foi configurada no servidor. Fale com o suporte." };

  try {
    const raiz = dominioRaizDe(dominio);
    const situacoes = await Promise.all(hostsDoDominio(dominio).map((h) => situacaoHost(h, raiz)));
    // O dominio principal decide se esta ativo; o www so completa os registros sugeridos.
    const ativo = situacoes[0].ok;
    const registros = situacoes.flatMap((s) => s.registros);
    if (ativo !== ativoAntes) await salvarConfig(lojaId, CHAVE_STATUS, ativo ? "ativo" : "pendente");
    return { configurado: true, dominio, ativo, registros };
  } catch {
    return { configurado: true, dominio, ativo: ativoAntes, registros: [], erro: "Não foi possível consultar a situação do domínio agora. Tente de novo em instantes." };
  }
}

export async function conectarDominio(lojaId: number, entrada: string): Promise<Resultado<StatusDominio>> {
  const dominio = normalizarDominio(entrada);
  if (!dominio) return { ok: false, msg: "Digite um domínio válido, por exemplo: sualoja.com.br" };
  if (ehHostDoSistema(dominio)) return { ok: false, msg: "Esse domínio não pode ser usado." };
  if (!credenciais()) return { ok: false, msg: "A conexão de domínios ainda não foi configurada no servidor. Fale com o suporte." };

  const [outraLoja] = await db
    .select({ lojaId: configuracoes.loja_id })
    .from(configuracoes)
    .where(and(eq(configuracoes.chave, CHAVE_DOMINIO), eq(configuracoes.valor, dominio), ne(configuracoes.loja_id, lojaId)))
    .limit(1);
  if (outraLoja) return { ok: false, msg: "Esse domínio já está conectado a outra loja." };

  const atual = await lerDominioLoja(lojaId);
  if (atual.dominio && atual.dominio !== dominio) await Promise.all(hostsDoDominio(atual.dominio).map(removerDaVercel));

  try {
    const [principal, ...extras] = hostsDoDominio(dominio);
    const r = await adicionarNaVercel(principal);
    if (!r.ok) return r;
    for (const extra of extras) {
      const rExtra = await adicionarNaVercel(extra, principal);
      if (!rExtra.ok) {
        await removerDaVercel(principal);
        return rExtra;
      }
    }
  } catch {
    return { ok: false, msg: "Não foi possível falar com o servidor de domínios agora. Tente de novo em instantes." };
  }

  await salvarConfig(lojaId, CHAVE_DOMINIO, dominio);
  await salvarConfig(lojaId, CHAVE_STATUS, "pendente");
  return { ok: true, dados: await statusDominio(lojaId) };
}

export async function removerDominio(lojaId: number): Promise<void> {
  const { dominio } = await lerDominioLoja(lojaId);
  if (dominio) await Promise.all(hostsDoDominio(dominio).map(removerDaVercel));
  await db.delete(configuracoes).where(and(eq(configuracoes.loja_id, lojaId), inArray(configuracoes.chave, [CHAVE_DOMINIO, CHAVE_STATUS])));
}
