import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db, withTransaction } from "@/db";
import { ibptAliquotas } from "@/db/schema";

/*
 * Tabela IBPT (De Olho no Imposto) - valor aproximado dos tributos na NFC-e (Lei 12.741/2012).
 * O CSV oficial vem em ";" com cabecalho codigo;ex;tipo;descricao;nacionalfederal;
 * importadosfederal;estadual;municipal;vigenciainicio;vigenciafim;chave;versao;fonte
 * (o layout ja mudou entre versoes, por isso as colunas sao achadas pelo nome).
 */

export type AliquotaIbpt = { nacional: number; importados: number; estadual: number; municipal: number; chave: string | null; versao: string | null; fonte: string | null };

export type ResumoIbptUf = { uf: string; linhas: number; versao: string | null; vigenciaInicio: string | null; vigenciaFim: string | null; fonte: string | null };

const normalizarCabecalho = (v: string) =>
  v
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z]/g, "");

/** "31/12/2026" -> "2026-12-31"; "2026-12-31" passa direto. */
function dataIso(v: string | undefined): string | null {
  const s = (v ?? "").trim();
  const br = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
}

const numero = (v: string | undefined) => {
  const n = Number(String(v ?? "").trim().replace(",", "."));
  return Number.isFinite(n) && n >= 0 && n <= 100 ? Math.round(n * 100) / 100 : 0;
};

/** O CSV do IBPT costuma vir em Latin-1; se o UTF-8 nao bater, decodifica como Latin-1. */
function decodificar(bytes: Buffer): string {
  const utf8 = bytes.toString("utf8");
  return utf8.includes("�") ? bytes.toString("latin1") : utf8;
}

export async function importarIbptCsv(uf: string, bytes: Buffer): Promise<{ ok: true; resumo: ResumoIbptUf } | { ok: false; erro: string }> {
  const ufNorm = uf.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(ufNorm)) return { ok: false, erro: "UF inválida." };

  const linhas = decodificar(bytes).split(/\r?\n/).filter((l) => l.trim() !== "");
  if (linhas.length < 2) return { ok: false, erro: "Arquivo vazio." };

  const cab = linhas[0].split(";").map(normalizarCabecalho);
  const col = (...nomes: string[]) => cab.findIndex((c) => nomes.includes(c));
  const iCodigo = col("codigo");
  const iEx = col("ex", "excecao");
  const iTipo = col("tipo", "tabela");
  const iNac = col("nacionalfederal", "aliqnac");
  const iImp = col("importadosfederal", "aliqimp");
  const iEst = col("estadual");
  const iMun = col("municipal");
  const iIni = col("vigenciainicio");
  const iFim = col("vigenciafim");
  const iChave = col("chave");
  const iVersao = col("versao");
  const iFonte = col("fonte");
  if (iCodigo < 0 || iNac < 0 || iEst < 0) return { ok: false, erro: "Arquivo não parece a tabela IBPT (faltam as colunas codigo/nacionalfederal/estadual)." };

  const registros = new Map<string, typeof ibptAliquotas.$inferInsert>();
  for (const linha of linhas.slice(1)) {
    const c = linha.split(";");
    if (iTipo >= 0 && c[iTipo]?.trim() !== "0") continue; // so NCM (1 = NBS, 2 = LC116)
    const ncm = (c[iCodigo] ?? "").replace(/\D/g, "");
    if (ncm.length !== 8) continue;
    const ex = (iEx >= 0 ? c[iEx] ?? "" : "").replace(/\D/g, "").slice(0, 3);
    registros.set(`${ncm}|${ex}`, {
      uf: ufNorm,
      ncm,
      ex,
      nacional_federal: numero(c[iNac]),
      importados_federal: iImp >= 0 ? numero(c[iImp]) : numero(c[iNac]),
      estadual: numero(c[iEst]),
      municipal: iMun >= 0 ? numero(c[iMun]) : 0,
      vigencia_inicio: iIni >= 0 ? dataIso(c[iIni]) : null,
      vigencia_fim: iFim >= 0 ? dataIso(c[iFim]) : null,
      versao: iVersao >= 0 ? (c[iVersao] ?? "").trim().slice(0, 20) || null : null,
      chave: iChave >= 0 ? (c[iChave] ?? "").trim().slice(0, 20) || null : null,
      fonte: iFonte >= 0 ? (c[iFonte] ?? "").trim().slice(0, 60) || null : null,
    });
  }
  if (registros.size === 0) return { ok: false, erro: "Nenhum NCM encontrado no arquivo." };

  // Substitui a tabela inteira da UF de uma vez (sem janela com a UF vazia pra quem estiver emitindo).
  const valores = [...registros.values()];
  await withTransaction(async (tx) => {
    await tx.delete(ibptAliquotas).where(eq(ibptAliquotas.uf, ufNorm));
    for (let i = 0; i < valores.length; i += 1000) await tx.insert(ibptAliquotas).values(valores.slice(i, i + 1000));
  });

  const resumo = (await resumoIbpt()).find((r) => r.uf === ufNorm)!;
  return { ok: true, resumo };
}

export async function resumoIbpt(): Promise<ResumoIbptUf[]> {
  const linhas = await db
    .select({
      uf: ibptAliquotas.uf,
      linhas: sql<string>`count(*)`,
      versao: sql<string | null>`max(${ibptAliquotas.versao})`,
      vigenciaInicio: sql<string | null>`min(${ibptAliquotas.vigencia_inicio})::text`,
      vigenciaFim: sql<string | null>`max(${ibptAliquotas.vigencia_fim})::text`,
      fonte: sql<string | null>`max(${ibptAliquotas.fonte})`,
    })
    .from(ibptAliquotas)
    .groupBy(ibptAliquotas.uf)
    .orderBy(ibptAliquotas.uf);
  return linhas.map((l) => ({ ...l, linhas: Number(l.linhas) }));
}

/** NCM generico da tabela IBPT ("PRODUTO NAO ESPECIFICADO NA LISTA DE NCM"): reserva pra NCM fora da lista. */
const NCM_GENERICO = "00000000";

/** Aliquotas por NCM (sem EX; se o NCM so tiver linha com EX, usa a primeira). NCM fora da tabela usa a linha generica 00000000. */
export async function aliquotasIbpt(uf: string, ncms: string[]): Promise<Map<string, AliquotaIbpt>> {
  const lista = [...new Set(ncms.map((n) => n.replace(/\D/g, "")).filter((n) => n.length === 8))];
  const mapa = new Map<string, AliquotaIbpt>();
  if (lista.length === 0) return mapa;
  const linhas = await db
    .select()
    .from(ibptAliquotas)
    .where(and(eq(ibptAliquotas.uf, uf.toUpperCase()), inArray(ibptAliquotas.ncm, [...lista, NCM_GENERICO])))
    .orderBy(ibptAliquotas.ex);
  const porNcm = new Map<string, AliquotaIbpt>();
  for (const l of linhas) {
    if (porNcm.has(l.ncm)) continue; // ex "" vem primeiro na ordenacao
    porNcm.set(l.ncm, { nacional: l.nacional_federal, importados: l.importados_federal, estadual: l.estadual, municipal: l.municipal, chave: l.chave, versao: l.versao, fonte: l.fonte });
  }
  const generico = porNcm.get(NCM_GENERICO);
  for (const ncm of lista) {
    const a = porNcm.get(ncm) ?? generico;
    if (a) mapa.set(ncm, a);
  }
  return mapa;
}
