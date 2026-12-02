import { redirect } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { getSessaoAdmin } from "@/lib/session";
import { temRecursoPlano } from "@/db/queries/assinatura";
import { getDadosFiscaisLoja, getCertificadoFiscal, getProvedorNfceLoja, type ProvedorNfceLoja } from "@/db/queries/nfce";
import { proximoNumeroAtual } from "@/db/queries/nfceProprio";
import type { ResumoCertificado } from "@/components/nfce/nfce-settings-manager";
import { NfceSettingsManager } from "@/components/nfce/nfce-settings-manager";
import { exigirRecurso } from "@/lib/acessoRecurso";

export default async function NfcePage() {
  await exigirRecurso("nfce");
  const sessao = await getSessaoAdmin();
  if (!sessao) redirect("/login");

  // Modulo NFCe e exclusivo do plano Essencial — mesmo mecanismo de
  // recursos_json usado por Pedidos agendados (menu.pedidos_agendados).
  const disponivel = await temRecursoPlano(sessao.lojaId, sessao.perfil, "menu.nfce");
  if (!disponivel) redirect("/settings");

  let dadosIniciais: Awaited<ReturnType<typeof getDadosFiscaisLoja>> = null;
  let certificadoInicial: ResumoCertificado | null = null;
  let provedorAtivo: ProvedorNfceLoja = "plugnotas";
  let erro: string | null = null;
  try {
    const [dados, certificado, provedor] = await Promise.all([getDadosFiscaisLoja(sessao.lojaId), getCertificadoFiscal(sessao.lojaId), getProvedorNfceLoja(sessao.lojaId)]);
    provedorAtivo = provedor;
    // No emissor proprio a tela mostra o contador real do ambiente atual.
    dadosIniciais = dados && provedor === "proprio" ? { ...dados, numero_inicial_nfce: proximoNumeroAtual(dados) } : dados;
    // So um resumo vai pro navegador: a linha do certificado tem o .pfx e a senha (cifrados) no emissor proprio.
    // Certificado enviado a outro provedor nao serve pro emissor proprio (la o arquivo nao ficou guardado).
    if (certificado && (provedor !== "proprio" || certificado.provedor === "proprio")) {
      certificadoInicial = { validade: certificado.validade, titular: certificado.titular };
    }
  } catch {
    erro = "Erro ao carregar os dados fiscais da loja.";
  }

  if (erro) {
    return (
      <div className="mx-auto max-w-3xl p-6">
        <Card className="border-destructive/40">
          <CardContent className="py-6 text-center text-sm text-destructive">{erro}</CardContent>
        </Card>
      </div>
    );
  }

  return <NfceSettingsManager dadosIniciais={dadosIniciais} certificadoInicial={certificadoInicial} provedorAtivo={provedorAtivo} />;
}
