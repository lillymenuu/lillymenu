import { NextRequest, NextResponse } from "next/server";
import { TOKEN_COOKIE } from "@/lib/authCookie";
import { SA_TOKEN_COOKIE } from "@/lib/superAuthCookie";
import { HEADER_ROTA_API } from "@/lib/recursosApi";
import { ehHostDoSistema, HEADER_DOMINIO_LOJA } from "@/lib/dominio";
import { lojaPorDominio, type LojaDoDominio } from "@/lib/dominioProxy";

const PROTECTED_PREFIXES = ["/avaliacoes", "/dashboard", "/produtos"];

const URL_SISTEMA = process.env.NEXT_PUBLIC_URL_SISTEMA ?? "https://lillymenu.com";

export async function proxy(request: NextRequest) {
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? "";
  if (host && !ehHostDoSistema(host)) {
    const loja = await lojaPorDominio(host);
    if (loja) return rotearDominioLoja(request, loja);
  }
  return rotearSistema(request);
}

/*
 * Dominio personalizado (plano Essencial): "sualoja.com.br/" mostra o cardapio da loja. Ficam
 * acessiveis so as rotas publicas (cardapio, garcom, APIs, arquivos); o painel continua apenas
 * no dominio do sistema.
 */
function rotearDominioLoja(request: NextRequest, loja: LojaDoDominio): NextResponse {
  const { pathname, search } = request.nextUrl;

  // Plano sem o recurso (ex.: saiu do Essencial): manda pro link padrao da loja.
  if (!loja.liberado) {
    return NextResponse.redirect(new URL(`/${encodeURIComponent(loja.slug || String(loja.lojaId))}${search}`, URL_SISTEMA));
  }

  const headers = new Headers(request.headers);
  headers.set(HEADER_DOMINIO_LOJA, "1");

  if (pathname.startsWith("/api/")) {
    headers.set(HEADER_ROTA_API, pathname);
    return NextResponse.next({ request: { headers } });
  }

  const segmentos = pathname.split("/").filter(Boolean);
  const ehDaLoja = (s: string) => s.toLowerCase() === loja.slug.toLowerCase() || s === String(loja.lojaId);

  // Raiz ou o proprio slug: cardapio.
  if (segmentos.length === 0 || (segmentos.length === 1 && ehDaLoja(segmentos[0]))) {
    const destino = request.nextUrl.clone();
    destino.pathname = `/store/${loja.lojaId}`;
    return NextResponse.rewrite(destino, { request: { headers } });
  }

  const publica =
    pathname.startsWith("/_next/") ||
    pathname.startsWith("/store/") ||
    /\.[a-z0-9]+$/i.test(pathname) || // arquivos (icones, manifest, sw.js...)
    pathname === "/privacidade" ||
    pathname === "/termos" ||
    (segmentos.length === 2 && ehDaLoja(segmentos[0]) && (segmentos[1] === "garcom" || segmentos[1] === "garcom_login"));
  if (publica) return NextResponse.next({ request: { headers } });

  return NextResponse.redirect(new URL(`${pathname}${search}`, URL_SISTEMA));
}

function rotearSistema(request: NextRequest): NextResponse {
  const { pathname } = request.nextUrl;

  /* APIs: marca a rota chamada pra getSessaoAdmin() conferir o recurso do plano (ver lib/recursosApi).
     Sempre sobrescreve o header, entao o navegador nao consegue forjar outra rota. */
  if (pathname.startsWith("/api/")) {
    const headers = new Headers(request.headers);
    headers.set(HEADER_ROTA_API, pathname);
    headers.delete(HEADER_DOMINIO_LOJA);
    return NextResponse.next({ request: { headers } });
  }

  /* Painel do superadmin: cookie proprio (lm_sa_token), nunca o das lojas. */
  if (pathname.startsWith("/superadmin")) {
    if (pathname === "/superadmin/login" || request.cookies.has(SA_TOKEN_COOKIE)) {
      return NextResponse.next();
    }
    return NextResponse.redirect(new URL("/superadmin/login", request.url));
  }

  const isProtected = PROTECTED_PREFIXES.some((p) => pathname.startsWith(p));

  if (!isProtected) {
    if (request.headers.has(HEADER_DOMINIO_LOJA)) {
      const headers = new Headers(request.headers);
      headers.delete(HEADER_DOMINIO_LOJA);
      return NextResponse.next({ request: { headers } });
    }
    return NextResponse.next();
  }

  const hasToken = request.cookies.has(TOKEN_COOKIE);
  if (!hasToken) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  /* Todas as rotas (menos os arquivos estaticos do build): o dominio personalizado de uma loja
     precisa passar por aqui ja na raiz "/". No dominio do sistema o comportamento e o de antes. */
  matcher: ["/((?!_next/static|_next/image).*)"],
};
