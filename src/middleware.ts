import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { SESSION_COOKIE, decodeSessionToken, liveSessionClaims, sessionSecret } from "@/lib/session-token";

/**
 * Primeira barreira do app da clínica: sem cookie de sessão válido, nenhuma
 * página das seções abaixo é renderizada — vai para o login.
 *
 * Por que não basta o layout: o Next renderiza a página junto com o layout, e
 * numa requisição RSC (`RSC: 1`) a resposta leva o que a página renderizou
 * mesmo quando o layout manda para o login. Por isso cada página também
 * confere o acesso por conta própria (requireSession / requireRole), e
 * `page-guards.test.mjs` cobra as duas coisas: a página e esta lista.
 *
 * Aqui só se confere o cookie (assinatura e prazo), sem banco; conta ativa,
 * senha e perfil (admin, profissional, recepção) são com cada página, pelo
 * getSession. Rotas públicas (login, portal do paciente, agendamento, /api)
 * ficam de fora de propósito.
 */
export function middleware(request: NextRequest) {
  const secret = sessionSecret();
  if (liveSessionClaims(decodeSessionToken(request.cookies.get(SESSION_COOKIE)?.value, secret))) return NextResponse.next();
  return NextResponse.redirect(new URL("/login", request.url));
}

export const config = {
  runtime: "nodejs",
  // Uma linha por pasta de src/app/(app). Seção nova entra aqui (o teste avisa).
  matcher: [
    "/agenda/:path*",
    "/ajuda/:path*",
    "/configuracoes/:path*",
    "/conta/:path*",
    "/dashboard/:path*",
    "/financeiro/:path*",
    "/guia/:path*",
    "/pacientes/:path*",
    "/receituario/:path*",
    "/relatorios/:path*",
    "/whatsapp/:path*",
  ],
};
