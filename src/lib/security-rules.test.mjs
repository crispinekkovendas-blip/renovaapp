import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import bcrypt from "bcryptjs";
import { DUMMY_PASSWORD_HASH, lockMinutes, loginFailed, loginLockedFor } from "./login-throttle.ts";

/*
 * Regras de acesso da revisão de 29/11/2026 que não dá para exercitar sem o
 * Next e o banco: o teste lê o código e cobra que cada regra continua lá.
 * Se um destes falhar, alguém tirou uma proteção — confira antes de ajustar.
 */

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(SRC, rel), "utf8");

/** O corpo de uma função exportada (até a próxima declaração no começo da linha). */
function body(source, name) {
  const start = source.indexOf(`export async function ${name}(`);
  assert.ok(start >= 0, `${name} existe`);
  const next = source.slice(start + 1).search(/\n(export |function |async function |const |\/\*\*)/);
  return source.slice(start, next < 0 ? undefined : start + 1 + next);
}

test("login do site: freio por e-mail e por IP, bcrypt mesmo sem conta", () => {
  const login = body(read("lib/actions.ts"), "loginAction");
  assert.match(login, /loginLockedFor\(email\)/);
  assert.match(login, /loginLockedFor\(ipKey/);
  assert.match(login, /loginFailed\(email\)/);
  assert.match(login, /DUMMY_PASSWORD_HASH/);
});

test("o hash de mentira é um bcrypt de verdade (custo 10) que não aceita senha nenhuma comum", () => {
  assert.equal(bcrypt.getRounds(DUMMY_PASSWORD_HASH), 10);
  for (const guess of ["", "123456", "senha", "admin"]) assert.equal(bcrypt.compareSync(guess, DUMMY_PASSWORD_HASH), false);
});

test("freio com limite próprio (IP: 20) e minutos nunca zerados", () => {
  const key = `ip:teste-${Math.random()}`;
  const t0 = 1_000_000;
  for (let i = 0; i < 19; i += 1) loginFailed(key, t0 + i);
  assert.equal(loginLockedFor(key, t0 + 100, 20), 0, "19 erros de um IP ainda deixam tentar");
  assert.ok(loginLockedFor(key, t0 + 100) > 0, "com o limite padrão (5) já travaria");
  loginFailed(key, t0 + 200);
  assert.ok(loginLockedFor(key, t0 + 300, 20) > 0, "20º erro trava o IP");
  assert.equal(lockMinutes(1), 1);
  assert.equal(lockMinutes(15 * 60_000), 15);
});

test("atendimento: só quem atende registra, e em nome de quem pode assinar", () => {
  const actions = read("lib/actions.ts");
  const encounter = body(actions, "createEncounterAction");
  assert.match(encounter, /requireRole\("admin", "profissional"\)/);
  assert.match(encounter, /issuerProfessionalId\(session,/);
  assert.match(body(actions, "saveClinicalHistoryAction"), /requireRole\("admin", "profissional"\)/);
  assert.match(body(read("lib/actions-whatsapp.ts"), "saveWhatsappEncounterAction"), /issuerProfessionalId\(session,/);
});

test("prévia do PDF: só quem emite, em nome de quem assinaria, com a marca de prévia", () => {
  const route = read("app/(app)/pacientes/[id]/emitir/previa/route.ts");
  assert.match(route, /canIssueDocuments\(session\)/);
  assert.match(route, /issuerProfessionalId\(session,/);
  assert.match(route, /stampPreview\(bytes\)/);
  assert.doesNotMatch(route, /WHERE id = \$\{Number\(draft\.professionalId\)/);
});

test("faturamento em CSV: só admin e recepção", () => {
  assert.match(read("app/api/v1/convenios/csv/route.ts"), /session\.role !== "admin" && session\.role !== "recepcao"/);
});

test("anexo: excluir só admin e profissional", () => {
  const route = read("app/api/anexos/[id]/route.ts");
  const del = route.slice(route.indexOf("export async function DELETE"));
  assert.match(del, /session\.role !== "admin" && session\.role !== "profissional"/);
});

test("portal: PIN com freio, e as ações que gravam exigem o PIN", () => {
  const hub = read("lib/actions-hub.ts");
  const unlock = body(hub, "unlockPortalAction");
  assert.match(unlock, /loginLockedFor\(pinKey\)/);
  assert.match(unlock, /loginFailed\(pinKey\)/);
  for (const name of ["requestRescheduleAction", "rateVisitAction", "preConsultAction", "requestRenewalAction"]) {
    assert.match(body(hub, name), /await unlockedPatient\(token\)/, name);
  }
  assert.match(body(read("lib/actions-push.ts"), "subscribePushAction"), /portalLocked\(/);
  assert.match(read("app/p/[token]/consulta.ics/route.ts"), /portalLocked\(/);
});

test("chave de API nova não vai na URL", () => {
  const create = body(read("lib/actions-admin.ts"), "createApiKeyAction");
  assert.doesNotMatch(create, /nova=\$\{token\}/);
  assert.match(create, /NEW_API_KEY_COOKIE/);
});

test("CI: fotos e relatórios só sobem cifrados (repositório público, guia licenciado)", () => {
  const workflow = read("../.github/workflows/android.yml");
  for (const path of ["android/screenshots", "android/app/build/reports"]) {
    const uploads = [...workflow.matchAll(/upload-artifact@v\d+[\s\S]*?path:\s*([^\n]+)/g)].map((m) => m[1]);
    assert.ok(!uploads.some((p) => p.includes(path)), `${path} não sobe aberto`);
  }
  assert.match(workflow, /seal-artifact\.sh emulador/);
});
