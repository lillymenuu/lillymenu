import { NextResponse } from "next/server";
import { getSessaoSuperadmin } from "@/lib/session";
import { getProvedorNfceAtivo, salvarEmissorProprioLoja, salvarProvedorNfceAtivo, type ProvedorNfce } from "@/db/queries/nfce";
import { salvarSimulacaoSefazFora } from "@/db/queries/nfceProprio";

function statusCredenciais() {
  return {
    plugnotas: [
      { label: "Token sandbox", ok: Boolean((process.env.PLUGNOTAS_API_KEY_SANDBOX ?? "").trim()) },
      { label: "Token produção", ok: Boolean((process.env.PLUGNOTAS_API_KEY_PRODUCAO ?? "").trim()) },
    ],
    focusnfe: [{ label: "Token principal", ok: Boolean((process.env.FOCUSNFE_TOKEN_PRODUCAO ?? "").trim()) }],
  };
}

export async function GET() {
  const sessao = await getSessaoSuperadmin();
  if (!sessao) return NextResponse.json({ ok: false, msg: "Não autenticado." }, { status: 401 });

  const provedorAtivo = await getProvedorNfceAtivo();
  return NextResponse.json({ ok: true, provedorAtivo, credenciais: statusCredenciais() });
}

export async function POST(request: Request) {
  const sessao = await getSessaoSuperadmin();
  if (!sessao) return NextResponse.json({ ok: false, msg: "Não autenticado." }, { status: 401 });

  const body = await request.json().catch(() => null);

  // Liga/desliga o emissor proprio de UMA loja (nao mexe no provedor global).
  if (body && typeof body.lojaId === "number" && typeof body.emissorProprio === "boolean") {
    await salvarEmissorProprioLoja(body.lojaId, body.emissorProprio);
    return NextResponse.json({ ok: true });
  }

  // Teste da contingencia: simula SEFAZ fora do ar pra UMA loja (so tem efeito em homologacao).
  if (body && typeof body.lojaId === "number" && typeof body.simularSefazFora === "boolean") {
    await salvarSimulacaoSefazFora(body.lojaId, body.simularSefazFora);
    return NextResponse.json({ ok: true });
  }

  const provedor = body?.provedor as ProvedorNfce;
  if (provedor !== "plugnotas" && provedor !== "focusnfe") {
    return NextResponse.json({ ok: false, msg: "Provedor inválido." }, { status: 400 });
  }

  await salvarProvedorNfceAtivo(provedor);
  return NextResponse.json({ ok: true });
}
