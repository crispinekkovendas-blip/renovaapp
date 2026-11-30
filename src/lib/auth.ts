import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { Role, User } from "./db";
import { SESSION_COOKIE, decodeSessionToken, encodeSessionToken, sessionSecret } from "./session-token.ts";

const COOKIE_NAME = SESSION_COOKIE;
const MAX_AGE = 60 * 60 * 24 * 7; // 7 dias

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

/** Só o que a sessão guarda — quem chama não precisa buscar o usuário inteiro. */
export async function createSession(user: Pick<User, "id" | "name" | "role" | "professional_id">): Promise<void> {
  const session: Session = {
    userId: user.id,
    name: user.name,
    role: user.role,
    professionalId: user.professional_id,
  };
  const value = encodeSessionToken(session, sessionSecret());
  (await cookies()).set(COOKIE_NAME, value, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE,
  });
}

/**
 * Lida uma vez por requisição: o layout, a página e as seções chamam de novo
 * sem refazer o HMAC.
 */
export const getSession = cache(async (): Promise<Session | null> => {
  const cookie = (await cookies()).get(COOKIE_NAME);
  return decodeSessionToken(cookie?.value, sessionSecret()) as Session | null;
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
