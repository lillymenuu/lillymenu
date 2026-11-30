import { Suspense } from "react";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { BadgeCheck, Banknote, ShoppingBag, TrendingUp, Store } from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { TopProdutosChart } from "@/components/top-produtos-chart";
import { DashboardChart } from "@/components/dashboard-chart";
import { ConversionFunnel } from "@/components/conversion-funnel";
import { DashboardSearch } from "@/components/dashboard-search";
import { StoreLinkField } from "@/components/store-link-field";
import { VerseOfDay } from "@/components/verse-of-day";
import { DashboardSparkline } from "@/components/dashboard-sparkline";
import { getSessaoAdmin } from "@/lib/session";
import { montarDashboard } from "@/db/queries/dashboard";
import { funilConversao } from "@/db/queries/funilConversao";
import { getConfig } from "@/db/queries/config";
import { buscarVersiculoDoDia } from "@/db/queries/versiculoDoDia";
import { reacaoVersiculoDoDia } from "@/db/queries/versiculoReacao";
import { dataLoja } from "@/db/queries/tempo";
import { formatBRLMilhar } from "@/components/ordermanager/constants";
import { exigirRecurso, getSidebarDataCached } from "@/lib/acessoRecurso";
import { lojaTemConversaSuporte, unreadLoja } from "@/db/queries/suporteChat";
import { SuporteFlutuante } from "@/components/suporte/suporte-flutuante";

async function resolverLinkLoja(lojaId: number): Promise<string> {
  const linkLojaRaw = await getConfig(lojaId, "link_loja", "");
  const store = await headers();
  const host = store.get("x-forwarded-host") ?? store.get("host") ?? "localhost";
  const proto = store.get("x-forwarded-proto") ?? "http";
  const base = `${proto}://${host}/`;
  const baseAntigo = `${base}lilly/`;

  let slug: string;
  if (linkLojaRaw.startsWith(baseAntigo)) {
    slug = decodeURIComponent(linkLojaRaw.slice(baseAntigo.length));
  } else {
    const mParam = linkLojaRaw.match(/[?&]loja=([^&]+)/);
    const mPath = linkLojaRaw.match(/\/([^/?]+)\/?$/);
    if (mParam) slug = decodeURIComponent(mParam[1]);
    else if (mPath) slug = mPath[1];
    else slug = linkLojaRaw;
  }
  slug = slug.replace(/\.php$/i, "");

  return slug !== "" ? `${base}${slug}` : "";
}

/* Versiculo vem de site externo: carrega em streaming para nao segurar KPIs e graficos. */
async function VersiculoDashboard({ adminId, lojaId }: { adminId: number; lojaId: number }) {
  const [versiculo, hoje] = await Promise.all([buscarVersiculoDoDia(), dataLoja(lojaId)]);
  if (!versiculo) return null;
  const reacao = await reacaoVersiculoDoDia(adminId, hoje);
  return (
    <VerseOfDay
      texto={versiculo.texto}
      referencia={versiculo.referencia}
      data={hoje}
      fonteUrl={versiculo.fonteUrl}
      reacaoInicial={reacao === "gostou" || reacao === "nao_gostou" ? reacao : null}
    />
  );
}

/* Bate-papo flutuante do suporte: so para lojas que ja iniciaram conversa na tela de Suporte. Em streaming, nao atrasa o dashboard. */
async function SuporteFlutuanteDashboard({ adminId, lojaId, perfil, phpAdminUrl }: { adminId: number; lojaId: number; perfil: string; phpAdminUrl: string }) {
  const [temConversa, naoLidas, sidebar] = await Promise.all([
    lojaTemConversaSuporte(lojaId),
    unreadLoja(lojaId),
    getSidebarDataCached(adminId, lojaId, perfil).catch(() => null),
  ]);
  if (!temConversa) return null;
  const logo = sidebar?.loja.logo ? (sidebar.loja.logo.startsWith("http") ? sidebar.loja.logo : `${phpAdminUrl}/${sidebar.loja.logo}`) : null;
  return <SuporteFlutuante phpAdminUrl={phpAdminUrl} lojaNome={sidebar?.loja.nome ?? "Minha loja"} lojaLogo={logo} naoLidasIniciais={naoLidas} />;
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ periodo?: string }>;
}) {
  await exigirRecurso("dashboard");
  const sessao = await getSessaoAdmin();
  if (!sessao) redirect("/login");

  const params = await searchParams;
  const periodo = Number(params.periodo ?? "7");

  let data: Awaited<ReturnType<typeof montarDashboard>> | null = null;
  let linkLoja = "";
  let funil: Awaited<ReturnType<typeof funilConversao>> | null = null;
  let erro: string | null = null;

  /* Tudo em paralelo: antes sidebar, config e versiculo rodavam em fila depois das consultas principais. */
  const [principal, menu, versiculoAtivo] = await Promise.all([
    Promise.all([montarDashboard(sessao.lojaId, periodo), resolverLinkLoja(sessao.lojaId), funilConversao(sessao.lojaId, 7)]).catch(() => null),
    /* mesmo cache por request do layout/exigirRecurso: nao refaz as consultas do menu */
    getSidebarDataCached(sessao.id, sessao.lojaId, sessao.perfil)
      .then((s) => s.menu)
      .catch((): Record<string, boolean> => ({})),
    getConfig(sessao.lojaId, "versiculo_dashboard_ativo", "1").then((v) => v !== "0"),
  ]);
  if (principal) [data, linkLoja, funil] = principal;
  else erro = "Erro ao carregar o dashboard.";

  const phpAdminUrl = process.env.NEXT_PUBLIC_PHP_ADMIN_URL ?? "";

  if (erro || !data) {
    return (
      <div className="mx-auto max-w-5xl p-6">
        <Card className="border-destructive/40">
          <CardContent className="py-6 text-center text-sm text-destructive">{erro}</CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6 px-3 min-[1800px]:max-w-none py-6 sm:px-5">
      <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-[1fr_auto_1fr]">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold">{data.loja.nome}</h1>
            {data.loja.verificada && <BadgeCheck className="text-primary" size={20} />}
          </div>
          <p className="text-sm text-muted-foreground">Dashboard</p>
        </div>
        <div className="self-end justify-self-center">
          <DashboardSearch menu={menu} phpAdminUrl={phpAdminUrl} />
        </div>
        <div className="justify-self-center sm:justify-self-end">
          <StoreLinkField link={linkLoja} />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="transition-all duration-200 hover:-translate-y-1 hover:shadow-md">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <span className="text-xs text-muted-foreground">Receita do mês atual</span>
            <Banknote className="text-primary" size={18} />
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold">{formatBRLMilhar(data.kpis.receitaMesAtual)}</div>
            <div className="text-xs text-muted-foreground">{data.kpis.faixaReceitaMes}</div>
            <DashboardSparkline className="mt-2" series={[{ data: data.grafico.serieValores, color: "#9c5523" }]} />
          </CardContent>
        </Card>
        <Card className="transition-all duration-200 hover:-translate-y-1 hover:shadow-md">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <span className="text-xs text-muted-foreground">Pedidos finalizados</span>
            <ShoppingBag className="text-primary" size={18} />
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold">{data.kpis.pedidosPeriodo}</div>
            <div className="text-xs text-muted-foreground">nos últimos {data.periodo} dias</div>
            <DashboardSparkline className="mt-2" series={[{ data: data.grafico.seriePedidos, color: "#9c5523" }]} />
          </CardContent>
        </Card>
        <Card className="transition-all duration-200 hover:-translate-y-1 hover:shadow-md">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <span className="text-xs text-muted-foreground">Pedidos por canal</span>
            <Store className="text-primary" size={18} />
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-4">
              <div>
                <div className="text-xl font-bold">{data.kpis.pedidosBalcao}</div>
                <div className="text-xs text-muted-foreground">Balcão</div>
              </div>
              <div className="h-8 w-px bg-border" />
              <div>
                <div className="text-xl font-bold">{data.kpis.pedidosCardapio}</div>
                <div className="text-xs text-muted-foreground">Cardápio</div>
              </div>
            </div>
            <div className="mt-1 text-xs text-muted-foreground">nos últimos {data.periodo} dias</div>
            <DashboardSparkline
              className="mt-2"
              series={[
                { data: data.grafico.serieBalcao, color: "#9c5523" },
                { data: data.grafico.serieCardapio, color: "#2563eb" },
              ]}
            />
          </CardContent>
        </Card>
        <Card className="transition-all duration-200 hover:-translate-y-1 hover:shadow-md">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <span className="text-xs text-muted-foreground">Acessos ao cardápio</span>
            <TrendingUp className="text-primary" size={18} />
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold">{data.kpis.acessosMenu}</div>
            <div className="text-xs text-muted-foreground">este mês</div>
            <DashboardSparkline className="mt-2" series={[{ data: data.grafico.serieAcessos, color: "#9c5523" }]} />
          </CardContent>
        </Card>
      </div>

      {funil && (
        <ConversionFunnel
          visitas={funil.visitas}
          views={funil.views}
          carrinhos={funil.carrinhos}
          pedidos={funil.pedidos}
          pctViews={funil.pctViews}
          pctCarrinhos={funil.pctCarrinhos}
          pctPedidos={funil.pctPedidos}
          conversao={funil.conversao}
          dias={funil.dias}
        />
      )}

      <Suspense fallback={null}>
        <SuporteFlutuanteDashboard adminId={sessao.id} lojaId={sessao.lojaId} perfil={sessao.perfil} phpAdminUrl={phpAdminUrl} />
      </Suspense>

      {versiculoAtivo && (
        <Suspense fallback={null}>
          <VersiculoDashboard adminId={sessao.id} lojaId={sessao.lojaId} />
        </Suspense>
      )}

      <Card>
        <CardHeader>
          <h2 className="text-sm font-semibold">Desempenho</h2>
        </CardHeader>
        <CardContent>
          <DashboardChart
            periodo={data.periodo}
            labels={data.grafico.labels}
            seriePedidos={data.grafico.seriePedidos}
            serieValores={data.grafico.serieValores}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="text-sm font-semibold">Produtos com mais saída</h2>
          <p className="text-xs text-muted-foreground">Top 5 produtos com maior rotatividade</p>
        </CardHeader>
        <CardContent>
          {data.topProdutos.length > 0 ? (
            <TopProdutosChart produtos={data.topProdutos} />
          ) : (
            <div className="py-8 text-center text-sm text-muted-foreground">
              Sem dados suficientes.
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
