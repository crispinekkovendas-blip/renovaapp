import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { sql } from "./db.ts";
import type { Role, User } from "./db";
import {
  SESSION_COOKIE,
  SESSION_TTL_MS,
  decodeSessionToken,
  encodeSessionToken,
  liveSessionClaims,
  passwordFingerprint,
  sessionClaims,
  sessionSecret,
} from "./session-token.ts";

const COOKIE_NAME = SESSION_COOKIE;

export interface Session {
  userId: number;
  name: string;
  role: Role;
  professionalId: number | null;
}

/**
 * Mesmo segredo da sessão, para outros tokens assinados pelo servidor (ex.: o
 * link de confirmação que o paciente recebe pelo WhatsApp).
 */
export function getSessionSecret(): string {
  return sessionSecret();
}

/**
 * Grava o cookie da sessão: quem é, até quando vale (7 dias) e a impressão da
 * senha atual (session-token.ts). Chamado no login e depois de trocar a
 * própria senha, para quem trocou continuar logado.
 */
export async function createSession(user: Pick<User, "id" | "password_hash">): Promise<void> {
  const secret = sessionSecret();
  const value = encodeSessionToken(sessionClaims(user.id, user.password_hash, secret), secret);
  (await cookies()).set(COOKIE_NAME, value, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_MS / 1000,
  });
}

/**
 * Lida uma vez por requisição: o layout, a página e as seções chamam de novo
 * sem refazer nada.
 *
 * O cookie só diz quem é; o resto vem do banco a cada requisição. Conta
 * desativada, senha trocada (a impressão não confere mais) ou sessão vencida
 * → sem sessão. Até 29/11/2026 o cookie guardava nome e perfil e valia para
 * sempre no servidor: desativar alguém não tirava o acesso.
 */
export const getSession = cache(async (): Promise<Session | null> => {
  const secret = sessionSecret();
  const claims = liveSessionClaims(decodeSessionToken((await cookies()).get(COOKIE_NAME)?.value, secret));
  if (!claims) return null;
  const [user] = await sql<Pick<User, "id" | "name" | "role" | "professional_id" | "password_hash">>`
    SELECT id, name, role, professional_id, password_hash FROM users WHERE id = ${claims.userId} AND active = 1`;
  if (!user || passwordFingerprint(user.password_hash, secret) !== claims.pw) return null;
  return { userId: user.id, name: user.name, role: user.role, professionalId: user.professional_id };
});

export async function destroySession(): Promise<void> {
  (await cookies()).delete(COOKIE_NAME);
}

/** Exige sessão válida. Sem sessão → /login. */
export async function requireSession(): Promise<Session> {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}

/**
 * Exige um dos perfis informados. Esconder o item do menu não é controle de
 * acesso — as rotas protegidas chamam isto no layout do segmento, então uma URL
 * digitada à mão cai no mesmo bloqueio.
 */
export async function requireRole(...roles: Role[]): Promise<Session> {
  const session = await requireSession();
  if (!roles.includes(session.role)) redirect("/dashboard");
  return session;
}
