import { NextRequest, NextResponse } from "next/server";
import { getSessaoAdmin } from "@/lib/session";
import { temRecursoPlano } from "@/db/queries/assinatura";
import { listarNotasFiscais } from "@/db/queries/nfce";
import { getConfig } from "@/db/queries/config";
import { fusoLoja } from "@/db/queries/tempo";
import { filtrarPorStatus, formatDataHora, rotuloFiltroStatus, type FiltroStatus } from "@/lib/nfceRelatorio";
import { gerarPdfRelatorioNfce } from "@/lib/nfceRelatorioPdf";

export const runtime = "nodejs";

/* PDF do Relatorio NFC-e com os mesmos filtros da tela (periodo + status). */
export async function GET(request: NextRequest) {
  const sessao = await getSessaoAdmin();
  if (!sessao) return NextResponse.json({ ok: false, msg: "Não autenticado." }, { status: 401 });

  const disponivel = await temRecursoPlano(sessao.lojaId, sessao.perfil, "menu.nfce");
  if (!disponivel) return NextResponse.json({ ok: false, msg: "Recurso exclusivo do plano Essencial." }, { status: 403 });

  const params = request.nextUrl.searchParams;
  const periodo = params.get("periodo") || "30dias";
  const dataIni = params.get("data_ini") || undefined;
  const dataFim = params.get("data_fim") || undefined;
  const status = (params.get("status") || "todas") as FiltroStatus;

  const [dados, nomeLoja, logoUrl, fuso] = await Promise.all([
    listarNotasFiscais(sessao.lojaId, periodo, dataIni, dataFim),
    getConfig(sessao.lojaId, "nome_loja", "Loja"),
    getConfig(sessao.lojaId, "loja_perfil", ""),
    fusoLoja(sessao.lojaId),
  ]);

  const pdf = await gerarPdfRelatorioNfce({
    fuso,
    loja: { nome: nomeLoja, logoUrl },
    periodoLabel: `${formatDataHora(dados.inicio).slice(0, 10)} a ${formatDataHora(dados.fim).slice(0, 10)}`,
    statusLabel: rotuloFiltroStatus(status),
    notas: filtrarPorStatus(dados.notas, status),
  });

  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": "attachment; filename=relatorio-nfce.pdf",
      "Cache-Control": "private, no-store",
    },
  });
}
