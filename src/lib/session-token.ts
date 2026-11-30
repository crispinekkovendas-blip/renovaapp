import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

/**
 * O cookie da sessão do app da clínica: `<payload base64url>.<HMAC-SHA256>`.
 * Fica aqui, sem nada do Next, para o `middleware.ts` e o `auth.ts` lerem o
 * cookie do mesmo jeito (e para os testes).
 */
export const SESSION_COOKIE = "renova_session";

let cachedSecret: string | null = null;

/** `SESSION_SECRET`; sem ele (dev local), um segredo guardado em `data/secret.key`. */
export function sessionSecret(): string {
  if (cachedSecret) return cachedSecret;
  if (process.env.SESSION_SECRET) {
    cachedSecret = process.env.SESSION_SECRET;
    return cachedSecret;
  }
  const dataDir = path.join(process.cwd(), "data");
  fs.mkdirSync(dataDir, { recursive: true });
  const secretFile = path.join(dataDir, "secret.key");
  if (!fs.existsSync(secretFile)) {
    fs.writeFileSync(secretFile, crypto.randomBytes(32).toString("hex"), "utf8");
  }
  cachedSecret = fs.readFileSync(secretFile, "utf8").trim();
  return cachedSecret;
}

export function signSession(payload: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(payload).digest("base64url");
}

/** O valor do cookie para estes dados. */
export function encodeSessionToken(data: unknown, secret: string): string {
  const payload = Buffer.from(JSON.stringify(data), "utf8").toString("base64url");
  return `${payload}.${signSession(payload, secret)}`;
}

/** A sessão vale 7 dias desde o login — o mesmo prazo do cookie, agora conferido no servidor. */
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * O que o cookie guarda desde 29/11/2026: só quem é, quando entrou, até
 * quando vale e uma impressão da senha. Nome, perfil e profissional vêm do
 * banco a cada requisição (auth.ts), então mudar o perfil ou desativar a
 * conta vale na hora; trocar a senha muda a impressão e derruba as sessões
 * abertas em outros aparelhos.
 */
export interface SessionClaims {
  userId: number;
  /** Emitida em (ms desde 1970). */
  iat: number;
  /** Vale até (ms desde 1970). */
  exp: number;
  /** passwordFingerprint() da senha no momento do login. */
  pw: string;
}

/** Impressão da senha guardada no cookie: um HMAC do hash, nunca o hash. */
export function passwordFingerprint(passwordHash: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(`senha:${passwordHash}`).digest("base64url").slice(0, 22);
}

export function sessionClaims(userId: number, passwordHash: string, secret: string, now = Date.now()): SessionClaims {
  return { userId, iat: now, exp: now + SESSION_TTL_MS, pw: passwordFingerprint(passwordHash, secret) };
}

/**
 * Os dados de uma sessão que ainda vale. Vencida, sem prazo (cookie de antes
 * de 29/11/2026, que valia para sempre) ou torta → `null`.
 */
export function liveSessionClaims(data: unknown, now = Date.now()): SessionClaims | null {
  if (!data || typeof data !== "object") return null;
  const c = data as Record<string, unknown>;
  if (typeof c.userId !== "number" || !Number.isInteger(c.userId) || c.userId <= 0) return null;
  if (typeof c.iat !== "number" || typeof c.exp !== "number" || typeof c.pw !== "string" || !c.pw) return null;
  // Prazo vencido, emitida "no futuro" (relógio torto) ou prazo maior que o permitido.
  if (c.exp <= now || c.iat > now + 5 * 60_000 || c.exp - c.iat > SESSION_TTL_MS) return null;
  return { userId: c.userId, iat: c.iat, exp: c.exp, pw: c.pw };
}

/** Os dados do cookie, se a assinatura confere; senão `null`. */
export function decodeSessionToken(value: string | null | undefined, secret: string): unknown {
  if (!value) return null;
  const [payload, signature] = value.split(".");
  if (!payload || !signature) return null;
  const a = Buffer.from(signature);
  const b = Buffer.from(signSession(payload, secret));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    return JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return null;
  }
}
