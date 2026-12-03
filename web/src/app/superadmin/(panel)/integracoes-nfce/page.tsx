import { redirect } from "next/navigation";
import { getSessaoSuperadmin } from "@/lib/session";
import { getProvedorNfceAtivo, listarLojasEmissorProprio } from "@/db/queries/nfce";
import { UFS_SUPORTADAS } from "@/lib/nfceProprio/webservices";
import { SaIntegracoesNfce } from "@/components/superadmin/sa-integracoes-nfce";
import { resumoIbpt } from "@/db/queries/ibpt";

function statusCredenciais() {
  return {
    plugnotas: [
      { label: "Token sandbox", ok: Boolean((process.env.PLUGNOTAS_API_KEY_SANDBOX ?? "").trim()) },
      { label: "Token produção", ok: Boolean((process.env.PLUGNOTAS_API_KEY_PRODUCAO ?? "").trim()) },
    ],
    focusnfe: [{ label: "Token principal", ok: Boolean((process.env.FOCUSNFE_TOKEN_PRODUCAO ?? "").trim()) }],
    proprio: [
      { label: "Chave de criptografia (NFCE_CERT_KEY)", ok: (process.env.NFCE_CERT_KEY ?? "").trim().length >= 32 },
      { label: "Responsável técnico (NFCE_RESP_TEC_CNPJ)", ok: (process.env.NFCE_RESP_TEC_CNPJ ?? "").replace(/\D/g, "").length === 14 },
    ],
  };
}

export default async function SuperadminIntegracoesNfcePage() {
  const sessao = await getSessaoSuperadmin();
  if (!sessao) redirect("/superadmin/login");

  const [provedorInicial, lojasProprio, ibpt] = await Promise.all([getProvedorNfceAtivo(), listarLojasEmissorProprio(UFS_SUPORTADAS), resumoIbpt()]);
  return <SaIntegracoesNfce provedorInicial={provedorInicial} credenciais={statusCredenciais()} lojasProprio={lojasProprio} ufsProprio={UFS_SUPORTADAS} ibpt={ibpt} />;
}
