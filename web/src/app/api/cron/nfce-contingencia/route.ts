import { NextRequest, NextResponse } from "next/server";
import { transmitirContingenciasTodas } from "@/db/queries/nfceProprio";

export const runtime = "nodejs";
export const maxDuration = 300;

/* Cron da Vercel (vercel.json): transmite as NFC-e de contingencia pendentes de todas as lojas do
   emissor proprio — rede de seguranca pro prazo de 24 h quando o painel fica fechado. A Vercel manda
   "Authorization: Bearer <CRON_SECRET>"; sem a variavel configurada a rota fica desligada. */
export async function GET(request: NextRequest) {
  const segredo = process.env.CRON_SECRET;
  if (!segredo) return NextResponse.json({ ok: false, msg: "CRON_SECRET não configurado." }, { status: 503 });
  if (request.headers.get("authorization") !== `Bearer ${segredo}`) return NextResponse.json({ ok: false }, { status: 401 });
  return NextResponse.json({ ok: true, ...(await transmitirContingenciasTodas()) });
}
