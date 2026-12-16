import "server-only";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { admins, assinaturas, permissoesNiveis, permissoesUsuarios, planos } from "@/db/schema";
import { getConfigs } from "@/db/queries/config";
import type { SidebarData } from "@/lib/sidebar";

/*
 * Equivalente de admin/api/v1/sidebar.php, lendo direto do Neon em vez do
 * MySQL via token Bearer do PHP. Mesma logica de permissao por usuario
 * (menu.* em permissoes_usuarios/niveis) e por plano contratado (recursos_json
 * do plano da assinatura).
 */

const CHAVE_POR_MENU: Record<string, string> = {
  dashboard: "menu.dashboard",
  pdv: "menu.pdv",
  gestor: "menu.gestor_pedidos",
  pedidos: "menu.pedidos",
  pedidosAgendados: "menu.pedidos_agendados",
  nfce: "menu.nfce",
  nfceReport: "menu.nfce",
  produtos: "menu.produtos",
  promo: "menu.promo",
  estoque: "menu.estoque",
  desperdicios: "menu.desperdicios",
  clientes: "menu.clientes",
  relatorios: "menu.relatorios",
  fidelidade: "menu.relatorios_fidelidade",
  orcamentos: "menu.orcamentos",
  controleCaixa: "menu.controle_caixa",
  controleFiado: "menu.controle_fiado",
  motoboys: "menu.motoboys",
  modoGarcom: "menu.modo_garcom",
  financeiro: "menu.financeiro",
  cupons: "menu.cupons",
  listaTransmissao: "menu.lista_transmissao",
  whatslilly: "menu.whatslilly",
  midiaIndoor: "menu.midia_indoor",
  configuracoes: "menu.configuracoes",
  crossSellConfig: "menu.cross_sell_config",
  crossSellRelatorio: "menu.relatorio_cross_sell",
};

export async function getSidebarDataNeon(adminId: number, lojaId: number, perfil: string): Promise<SidebarData> {
  /* As consultas sao independentes: vao ao banco todas juntas (antes eram 5 em fila e o menu
     roda em toda troca de tela, via layout/exigirRecurso). */
  const [permLinhas, assLinhas, adminLinhas, cfg] = await Promise.all([
    /* 1. permissoes por usuario (menu.*), se o admin tiver um nivel atribuido */
    db
      .select({ permissoesJson: permissoesNiveis.permissoes_json, slug: permissoesNiveis.slug })
      .from(permissoesUsuarios)
      .innerJoin(permissoesNiveis, eq(permissoesNiveis.id, permissoesUsuarios.permissao_id))
      .where(eq(permissoesUsuarios.admin_id, adminId))
      .limit(1),
    /* 2. recursos do plano (recursos_json), se a loja nao for superadmin */
    perfil !== "superadmin"
      ? db
          .select({
            status: assinaturas.status,
            trialFim: assinaturas.trial_fim,
            cicloFim: assinaturas.ciclo_fim,
            planoNome: planos.nome,
            recursosJson: planos.recursos_json,
          })
          .from(assinaturas)
          .leftJoin(planos, eq(planos.id, assinaturas.plano_id))
          .where(eq(assinaturas.loja_id, lojaId))
          .orderBy(desc(assinaturas.id))
          .limit(1)
      : Promise.resolve([]),
    /* 3. admin logado (nome/email do menu + senha: so o dono tem) */
    db.select({ nome: admins.nome, email: admins.email, senha: admins.senha }).from(admins).where(eq(admins.id, adminId)).limit(1),
    /* 4. dados da loja (tabela configuracoes) */
    getConfigs(lojaId, [
      "nome_loja",
      "loja_perfil",
      "loja_verificada",
      "loja_force_fechada",
      "loja_capa",
      "loja_contato",
      "loja_cnpj",
      "loja_rua",
      "loja_numero",
      "loja_bairro",
      "loja_cidade",
      "loja_estado",
      "loja_cep",
      "loja_complemento",
    ]),
  ]);

  const menuPermitido = new Set<string>();
  /* "Nivel 1" (Admin) e o nivel de acesso total: a lista gravada nele e de quando foi criado e nao
     recebe as telas novas (ex.: Midia Indoor). Pra ele vale so o que o plano libera. */
  const nivelAcessoTotal = permLinhas[0]?.slug === "nivel-1";
  const permissoesJsonBruto = nivelAcessoTotal ? null : permLinhas[0]?.permissoesJson;
  if (permissoesJsonBruto) {
    try {
      const lista = JSON.parse(permissoesJsonBruto) as unknown;
      if (Array.isArray(lista)) {
        for (const item of lista) {
          const s = String(item);
          if (s.startsWith("menu.")) menuPermitido.add(s);
        }
      }
    } catch {
      /* json invalido: trata como sem restricao */
    }
  }
  /* Usuario com nivel atribuido (fora o de acesso total) so ve o que o nivel libera, mesmo que a
     lista esteja vazia ou invalida; sem nivel (admin principal), sem restricao. */
  const menuRestrito = permLinhas.length > 0 && !nivelAcessoTotal;

  let recursosPlano: string[] | null = null;
  let planoNome = "Customizado";
  let planoStatus = "";
  let planoExpira = "";
  let planoBadge = "";

  if (perfil !== "superadmin") {
    const ass = assLinhas[0];
    if (ass) {
      if (ass.planoNome) planoNome = ass.planoNome;
      if (ass.recursosJson) {
        try {
          const lista = JSON.parse(ass.recursosJson) as unknown;
          if (Array.isArray(lista)) recursosPlano = lista.map(String);
        } catch {
          recursosPlano = null;
        }
      }

      let status = (ass.status ?? "").toLowerCase();
      if (status === "ativo") status = "ativa";
      const hoje = new Date().toISOString().slice(0, 10);
      let expiraRaw: string | null = null;
      if (status === "trial") {
        planoStatus = "trial";
        expiraRaw = ass.trialFim;
      } else {
        expiraRaw = ass.cicloFim ?? ass.trialFim;
      }
      if (expiraRaw) {
        if (expiraRaw < hoje) {
          planoExpira = "Expirado";
          planoStatus = "expirado";
        } else {
          const [, mes, dia] = expiraRaw.split("-");
          planoExpira = `ate ${dia}/${mes}`;
        }
      }
      if (planoStatus === "trial") planoBadge = "Trial";
    }
  }

  /* Niveis de usuario criados antes de Desperdicios ter chave propria so tem menu.estoque: herda dele. */
  const podeUsuario = (chave: string) =>
    !menuRestrito || menuPermitido.has(chave) || (chave === "menu.desperdicios" && menuPermitido.has("menu.estoque"));
  const podePlano = (chave: string) => recursosPlano === null || chave === "menu.dashboard" || recursosPlano.includes(chave);

  const menu: Record<string, boolean> = {};
  /* O usuario tem permissao mas o plano nao inclui: o menu mostra itens "novo" com cadeado (upgrade). */
  const bloqueadoPorPlano: Record<string, boolean> = {};
  for (const [chaveMenu, chavePermissao] of Object.entries(CHAVE_POR_MENU)) {
    menu[chaveMenu] = podeUsuario(chavePermissao) && podePlano(chavePermissao);
    if (podeUsuario(chavePermissao) && !podePlano(chavePermissao)) bloqueadoPorPlano[chaveMenu] = true;
  }
  /* Assinatura: so o dono da loja (admin principal: perfil admin com senha; a equipe nao tem senha). */
  const donoLinha = adminLinhas[0];
  menu.assinatura = perfil === "admin" && Boolean(donoLinha?.senha && donoLinha.senha.trim() !== "");
  menu.lojas = perfil === "superadmin";
  menu.gerenciamento = perfil === "superadmin";


  const lojaNome = cfg.nome_loja || "Minha Loja";
  const enderecoLinha1 = [cfg.loja_rua, cfg.loja_numero].filter(Boolean).join(", ");
  const cidadeEstado = [cfg.loja_cidade, cfg.loja_estado].filter(Boolean).join("/");
  const enderecoLinha2 = [cfg.loja_bairro, cidadeEstado].filter(Boolean).join(" - ");
  const enderecoLinha3 = cfg.loja_cep ? `CEP: ${cfg.loja_cep}` : "";
  const enderecoLinha4 = cfg.loja_complemento.trim();
  const enderecoLinhas = [enderecoLinha1, enderecoLinha2, enderecoLinha3, enderecoLinha4].filter((l) => l !== "");

  const admin = adminLinhas[0];

  return {
    ok: true,
    loja: {
      id: lojaId,
      nome: lojaNome,
      inicial: lojaNome.charAt(0).toUpperCase(),
      logo: cfg.loja_perfil || null,
      capa: cfg.loja_capa || null,
      contato: cfg.loja_contato,
      cnpj: cfg.loja_cnpj,
      enderecoLinhas,
      verificada: cfg.loja_verificada === "1",
      aberta: cfg.loja_force_fechada !== "1",
    },
    plano: {
      nome: planoNome,
      status: planoStatus,
      expira: planoExpira,
      badge: planoBadge,
    },
    admin: {
      nome: admin?.nome ?? "",
      email: admin?.email ?? "",
      perfil,
    },
    menu,
    bloqueadoPorPlano,
  };
}
