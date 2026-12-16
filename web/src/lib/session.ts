import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { TOKEN_COOKIE } from "@/lib/authCookie";
import { SA_TOKEN_COOKIE } from "@/lib/superAuthCookie";
import { GARCOM_TOKEN_COOKIE } from "@/lib/garcomAuthCookie";
import { cacheSessaoAdmin, validarSessao, type AdminAutenticado } from "@/db/queries/auth";
import { CacheCurto } from "@/lib/cacheCurto";
import { exigirSuperadmin } from "@/db/queries/superadminAuth";
import { validarSessaoGarcom, type GarcomAutenticado } from "@/db/queries/garcomAuth";
import { bloquearSeAssinaturaExpirada, lojaPublicaBloqueada } from "@/db/queries/assinatura";
import { getSidebarDataNeon } from "@/db/queries/sidebar";
import { souAdminPrincipal } from "@/db/queries/usuariosAdmin";
import { HEADER_ROTA_API, recursosExigidosApi } from "@/lib/recursosApi";

/*
 * Substitui phpApiFetch/superApiFetch como fonte de identidade do
 * admin/superadmin logado: le o cookie httpOnly (lm_token/lm_sa_token) e
 * valida direto no Neon, sem chamar o PHP.
 */

/**
 * Sessao do lojista. Igual a admin/helpers/api_auth.php::apiAuthExigir: alem
 * de admin.ativo (ja checado dentro de validarSessao), tambem exige a loja
 * ativa — diferente do superadmin, que nao tem essa checagem.
 */
/* Token + assinatura, em cache por requisicao (React cache): layout, exigirRecurso() e a pagina
   chamam getSessaoAdmin() na mesma navegacao — sem o cache eram 3x as mesmas 2 idas ao banco, em
   fila, antes da tela carregar os proprios dados. Em route handlers o cache nao vale (roda normal).
   Alem disso, sessao valida fica 30s em memoria (cacheSessaoAdmin): os polls do painel (sino,
   contadores, fila de impressao...) chamam a API a cada poucos segundos e cada chamada repetia
   essas consultas. Efeito colateral aceito: usuario/loja desativados ou assinatura vencida levam
   ate 30s pra valer (o logout limpa na hora, ver revogarSessao). Sessao invalida nao e guardada. */
const sessaoAdminBase = cache(async (token: string): Promise<AdminAutenticado | null> => {
  const guardada = cacheSessaoAdmin.get(token);
  if (guardada) return guardada;

  const admin = await validarSessao(token);
  if (!admin || !admin.lojaAtiva) return null;

  /* Perfil superadmin nao esta preso a assinatura de uma loja especifica (equivalente ao
     `if ($_SESSION['admin_perfil'] !== 'superadmin')` de protect.php). */
  if (admin.perfil !== "superadmin" && (await bloquearSeAssinaturaExpirada(admin.lojaId))) return null;
  cacheSessaoAdmin.set(token, admin);
  return admin;
});

/* Permissoes do menu pra conferir o recurso das APIs: mesma ideia, 30s em memoria por usuario.
   As telas (exigirRecurso/layout) continuam lendo fresco. */
const cacheMenuApi = new CacheCurto<Record<string, boolean>>(30_000);
async function menuParaApi(adminId: number, lojaId: number, perfil: string): Promise<Record<string, boolean>> {
  const chave = `${adminId}:${lojaId}:${perfil}`;
  const guardado = cacheMenuApi.get(chave);
  if (guardado) return guardado;
  const { menu } = await getSidebarDataNeon(adminId, lojaId, perfil);
  cacheMenuApi.set(chave, menu);
  return menu;
}

export async function getSessaoAdmin(): Promise<AdminAutenticado | null> {
  const store = await cookies();
  const token = store.get(TOKEN_COOKIE)?.value;
  if (!token) return null;

  const admin = await sessaoAdminBase(token);
  if (!admin) return null;

  /* API do painel: o recurso precisa estar liberado no plano e no nivel do usuario (o proxy marca a
     rota em x-lm-path; telas fazem a mesma conferencia com exigirRecurso). Sem recurso = sem sessao. */
  const rotaApi = (await headers()).get(HEADER_ROTA_API);
  const exigidos = rotaApi ? recursosExigidosApi(rotaApi) : null;
  if (exigidos) {
    const menu = await menuParaApi(admin.id, admin.lojaId, admin.perfil);
    if (!exigidos.some((k) => menu[k])) return null;
  }

  return admin;
}

/**
 * Mesma validacao de token que getSessaoAdmin(), mas sem exigir lojaAtiva — usada
 * exclusivamente pela tela de assinatura/pagamento (/plan-details) e suas rotas, que
 * precisam continuar acessiveis mesmo com a loja bloqueada por assinatura vencida
 * (senao o lojista nunca conseguiria ver o Pix pra pagar e se desbloquear sozinho).
 * bloquearSeAssinaturaExpirada() nunca desativa admins.ativo por conta propria (so
 * lojas.ativo — suspenderLoja(), essa sim, desativa os dois pra um bloqueio manual de
 * verdade do superadmin), entao validarSessao() continua autenticando normalmente aqui.
 */
export async function getSessaoAdminParaCobranca(): Promise<AdminAutenticado | null> {
  const store = await cookies();
  const token = store.get(TOKEN_COOKIE)?.value;
  if (!token) return null;

  const admin = await validarSessao(token);
  if (!admin || admin.perfil === "superadmin") return null;
  return admin;
}

/**
 * Assinatura/pagamento (/plan-details e suas APIs): so o dono da loja (admin principal). Usuarios
 * da equipe nao veem cobrancas nem os dados de cobranca (CPF/telefone) do dono.
 */
export async function getSessaoDonoParaCobranca(): Promise<AdminAutenticado | null> {
  const sessao = await getSessaoAdminParaCobranca();
  if (!sessao) return null;
  return (await souAdminPrincipal(sessao.id, sessao.perfil)) ? sessao : null;
}

/** Sessao do superadmin. Igual a admin/helpers/superadmin_auth.php::apiSuperadminExigir. */
export async function getSessaoSuperadmin(): Promise<AdminAutenticado | null> {
  const store = await cookies();
  const token = store.get(SA_TOKEN_COOKIE)?.value;
  if (!token) return null;
  return exigirSuperadmin(token);
}

/** Sessao do garcom (/[slug]/garcom) — separada da sessao do lojista. */
export async function getSessaoGarcom(): Promise<GarcomAutenticado | null> {
  const store = await cookies();
  const token = store.get(GARCOM_TOKEN_COOKIE)?.value;
  if (!token) return null;
  const garcom = await validarSessaoGarcom(token);
  if (!garcom || (await lojaPublicaBloqueada(garcom.lojaId))) return null;
  return garcom;
}
