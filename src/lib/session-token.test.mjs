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
