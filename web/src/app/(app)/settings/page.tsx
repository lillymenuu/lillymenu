import { redirect } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { ScrollToTop } from "@/components/scroll-to-top";
import { getSessaoAdmin } from "@/lib/session";
import { getConfiguracoesDetalhe } from "@/lib/settingsServer";
import { temRecursoPlano } from "@/db/queries/assinatura";
import { SettingsManager } from "@/components/settings/settings-manager";
import { exigirRecurso } from "@/lib/acessoRecurso";
import { cadastroInicialPendente } from "@/db/queries/cadastroLoja";
import { RECURSO_DOMINIO } from "@/lib/dominio";
import { RECURSO_CROSS_SELL } from "@/lib/crossSell";

export default async function SettingsPage() {
  await exigirRecurso("configuracoes");
  const sessao = await getSessaoAdmin();
  if (!sessao) redirect("/login");

  let dados: Awaited<ReturnType<typeof getConfiguracoesDetalhe>> | null = null;
  let pedidosAgendadosDisponivel = true;
  let cadastroPendente = false;
  let dominioDisponivel = false;
  let crossSellDisponivel = false;
  let erro: string | null = null;

  try {
    [dados, pedidosAgendadosDisponivel, cadastroPendente, dominioDisponivel, crossSellDisponivel] = await Promise.all([
      getConfiguracoesDetalhe(sessao.lojaId, sessao.id, sessao.perfil),
      temRecursoPlano(sessao.lojaId, sessao.perfil, "menu.pedidos_agendados"),
      sessao.perfil === "admin" ? cadastroInicialPendente(sessao.lojaId) : Promise.resolve(false),
      temRecursoPlano(sessao.lojaId, sessao.perfil, RECURSO_DOMINIO),
      temRecursoPlano(sessao.lojaId, sessao.perfil, RECURSO_CROSS_SELL),
    ]);
  } catch {
    erro = "Erro ao carregar a tela de configurações.";
  }

  if (!dados) {
    return (
      <div className="mx-auto max-w-5xl p-6">
        <Card className="border-destructive/40">
          <CardContent className="py-6 text-center text-sm text-destructive">{erro}</CardContent>
        </Card>
      </div>
    );
  }

  const phpAdminUrl = process.env.NEXT_PUBLIC_PHP_ADMIN_URL ?? "";
  return (
    <>
      <SettingsManager dadosIniciais={dados} phpAdminUrl={phpAdminUrl} pedidosAgendadosDisponivel={pedidosAgendadosDisponivel} cadastroPendente={cadastroPendente} dominioDisponivel={dominioDisponivel} crossSellDisponivel={crossSellDisponivel} />
      <ScrollToTop />
    </>
  );
}
