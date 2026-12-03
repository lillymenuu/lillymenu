import { NextResponse } from "next/server";
import { getSessaoSuperadmin } from "@/lib/session";
import { importarIbptCsv } from "@/db/queries/ibpt";

/* Importa o CSV da tabela IBPT de uma UF (substitui a tabela inteira daquela UF). */
export async function POST(request: Request) {
  const sessao = await getSessaoSuperadmin();
  if (!sessao) return NextResponse.json({ ok: false, msg: "Não autenticado." }, { status: 401 });

  const form = await request.formData().catch(() => null);
  const arquivo = form?.get("arquivo");
  const uf = String(form?.get("uf") ?? "");
  if (!(arquivo instanceof File) || arquivo.size === 0) return NextResponse.json({ ok: false, msg: "Envie o arquivo CSV da tabela IBPT." }, { status: 400 });
  if (arquivo.size > 4 * 1024 * 1024) return NextResponse.json({ ok: false, msg: "Arquivo grande demais (máx. 4 MB)." }, { status: 400 });

  const resultado = await importarIbptCsv(uf, Buffer.from(await arquivo.arrayBuffer()));
  if (!resultado.ok) return NextResponse.json({ ok: false, msg: resultado.erro }, { status: 400 });
  return NextResponse.json({ ok: true, resumo: resultado.resumo });
}
