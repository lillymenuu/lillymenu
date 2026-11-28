import { NextResponse } from "next/server";
import { getSessaoAdmin } from "@/lib/session";
import { temRecursoPlano } from "@/db/queries/assinatura";
import { conectarDominio, removerDominio, statusDominio } from "@/db/queries/dominioPersonalizado";
import { RECURSO_DOMINIO } from "@/lib/dominio";

/* Dominio personalizado do cardapio — exclusivo do plano Essencial (menu.dominio_personalizado). */

async function sessaoComRecurso() {
  const sessao = await getSessaoAdmin();
  if (!sessao) return { erro: NextResponse.json({ ok: false, msg: "Nao autenticado." }, { status: 401 }) };
  if (!(await temRecursoPlano(sessao.lojaId, sessao.perfil, RECURSO_DOMINIO))) {
    return { erro: NextResponse.json({ ok: false, bloqueado: true, msg: "Domínio personalizado é exclusivo do plano Essencial." }, { status: 403 }) };
  }
  return { sessao };
}

export async function GET() {
  const { sessao, erro } = await sessaoComRecurso();
  if (erro) return erro;
  return NextResponse.json({ ok: true, status: await statusDominio(sessao.lojaId) });
}

export async function POST(request: Request) {
  const { sessao, erro } = await sessaoComRecurso();
  if (erro) return erro;
  const body = await request.json().catch(() => null);
  const dominio = typeof body?.dominio === "string" ? body.dominio : "";
  const r = await conectarDominio(sessao.lojaId, dominio);
  if (!r.ok) return NextResponse.json({ ok: false, msg: r.msg }, { status: 400 });
  return NextResponse.json({ ok: true, status: r.dados });
}

export async function DELETE() {
  const { sessao, erro } = await sessaoComRecurso();
  if (erro) return erro;
  await removerDominio(sessao.lojaId);
  return NextResponse.json({ ok: true, status: { configurado: false } });
}
