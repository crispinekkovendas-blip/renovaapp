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
