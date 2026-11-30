import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeSessionToken, encodeSessionToken, signSession } from "./session-token.ts";

const SECRET = "segredo-de-teste";
const SESSION = { userId: 7, name: "Dra. Teste", role: "profissional", professionalId: 3 };

test("o cookie assinado volta com os mesmos dados", () => {
  assert.deepEqual(decodeSessionToken(encodeSessionToken(SESSION, SECRET), SECRET), SESSION);
});

test("cookie no formato antigo (payload.hmac) continua valendo: quem já está logado não cai", () => {
  const payload = Buffer.from(JSON.stringify(SESSION), "utf8").toString("base64url");
  assert.deepEqual(decodeSessionToken(`${payload}.${signSession(payload, SECRET)}`, SECRET), SESSION);
});

test("payload trocado, assinatura de outro segredo ou cookie torto: sem sessão", () => {
  const value = encodeSessionToken(SESSION, SECRET);
  const [, signature] = value.split(".");
  const forged = Buffer.from(JSON.stringify({ ...SESSION, role: "admin" }), "utf8").toString("base64url");
  assert.equal(decodeSessionToken(`${forged}.${signature}`, SECRET), null);
  assert.equal(decodeSessionToken(value, "outro-segredo"), null);
  for (const bad of [undefined, null, "", "semponto", ".", "abc.", ".abc", `${value}x`]) {
    assert.equal(decodeSessionToken(bad, SECRET), null, String(bad));
  }
});

test("assinatura certa sobre algo que não é JSON: sem sessão, sem exceção", () => {
  const payload = Buffer.from("não é json", "utf8").toString("base64url");
  assert.equal(decodeSessionToken(`${payload}.${signSession(payload, SECRET)}`, SECRET), null);
});

const { liveSessionClaims, passwordFingerprint, sessionClaims, SESSION_TTL_MS } = await import("./session-token.ts");
const HASH = "$2b$10$abcdefghijklmnopqrstuuvwxyzABCDEFGHIJKLMNOPQRSTUVWXY";

test("sessão nova vale 7 dias e guarda só quem é, prazo e impressão da senha", () => {
  const now = Date.UTC(2026, 10, 29, 12);
  const claims = sessionClaims(7, HASH, SECRET, now);
  assert.deepEqual(Object.keys(claims).sort(), ["exp", "iat", "pw", "userId"]);
  assert.equal(claims.exp - claims.iat, SESSION_TTL_MS);
  assert.ok(!JSON.stringify(claims).includes(HASH.slice(7)), "o hash da senha não vai no cookie");
  const decoded = decodeSessionToken(encodeSessionToken(claims, SECRET), SECRET);
  assert.deepEqual(liveSessionClaims(decoded, now + 1000), claims);
});

test("sessão vencida, sem prazo (cookie antigo) ou torta: não vale", () => {
  const now = Date.UTC(2026, 10, 29, 12);
  const claims = sessionClaims(7, HASH, SECRET, now);
  assert.equal(liveSessionClaims(claims, claims.exp), null, "no minuto do vencimento");
  assert.equal(liveSessionClaims(claims, claims.exp + 1), null);
  assert.equal(liveSessionClaims(SESSION, now), null, "cookie de antes de 29/11/2026 (sem exp) cai");
  assert.equal(liveSessionClaims({ ...claims, iat: now + 60 * 60_000 }, now), null, "emitida no futuro");
  assert.equal(liveSessionClaims({ ...claims, exp: claims.iat + SESSION_TTL_MS + 1 }, now), null, "prazo maior que 7 dias");
  for (const bad of [null, "x", 7, { ...claims, userId: 0 }, { ...claims, userId: "7" }, { ...claims, pw: "" }]) {
    assert.equal(liveSessionClaims(bad, now), null, JSON.stringify(bad));
  }
});

test("trocar a senha muda a impressão: as sessões antigas deixam de conferir", () => {
  const before = passwordFingerprint(HASH, SECRET);
  assert.equal(before, passwordFingerprint(HASH, SECRET));
  assert.notEqual(before, passwordFingerprint(`${HASH}x`, SECRET));
  assert.notEqual(before, passwordFingerprint(HASH, "outro-segredo"));
});
