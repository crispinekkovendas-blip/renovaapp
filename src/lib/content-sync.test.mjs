import { test } from "node:test";
import assert from "node:assert/strict";
import { describeState, planPull, planPush } from "../../scripts/content/plan.mjs";

/*
 * O conteúdo privado (scripts/content/sync.mjs): nem o pull do build apaga
 * edição local não enviada, nem o push de uma cópia velha desfaz versão mais
 * nova do banco. A = versão em comum (última sincronização), B e C = edições.
 */

test("pull: arquivo igual ao banco não muda e registra a versão em comum", () => {
  assert.deepEqual(planPull({ disk: "A", db: "A", base: null }), { action: "same", base: "A" });
});

test("pull: arquivo que falta no disco vem do banco", () => {
  assert.equal(planPull({ disk: null, db: "A", base: null }).action, "write");
});

test("pull: o banco andou e o disco não → traz o do banco", () => {
  const plan = planPull({ disk: "A", db: "B", base: "A" });
  assert.equal(plan.action, "write");
  assert.equal(plan.base, "B");
});

test("pull: edição local ainda não enviada fica no disco (antes, o build apagava)", () => {
  const plan = planPull({ disk: "B", db: "A", base: "A" });
  assert.equal(plan.action, "keep");
  assert.equal(plan.level, "aviso");
  assert.match(plan.note, /NÃO enviada/);
  assert.equal(plan.base, undefined);
});

test("pull: sem registro da última sincronização, na dúvida mantém o disco", () => {
  assert.equal(planPull({ disk: "B", db: "A", base: null }).action, "keep");
});

test("pull: os dois mudaram → conflito, nada é trocado, o build para", () => {
  const plan = planPull({ disk: "B", db: "C", base: "A" });
  assert.equal(plan.action, "conflict");
  assert.equal(plan.level, "erro");
});

test("pull: --force e o build na Vercel/CI trazem o do banco", () => {
  assert.equal(planPull({ disk: "B", db: "C", base: "A", force: true }).action, "write");
  assert.equal(planPull({ disk: "B", db: "A", base: "A", trustDb: true }).action, "write");
});

test("pull: arquivo fora do banco e do disco é erro; só no disco é aviso", () => {
  assert.equal(planPull({ disk: null, db: null, base: null }).action, "error");
  assert.equal(planPull({ disk: "A", db: null, base: null }).action, "skip");
});

test("push: edição local sobre a versão em comum do banco é enviada (só se o banco ainda estiver nela)", () => {
  assert.deepEqual(planPush({ disk: "B", db: "A", base: "A" }), { action: "update", base: "B" });
});

test("push: cópia velha não desfaz versão mais nova do banco", () => {
  const plan = planPush({ disk: "A", db: "B", base: "A" });
  assert.equal(plan.action, "refuse");
  assert.match(plan.note, /content:pull/);
});

test("push: conflito e falta de registro recusam; --force envia", () => {
  assert.equal(planPush({ disk: "B", db: "C", base: "A" }).action, "refuse");
  assert.equal(planPush({ disk: "B", db: "A", base: null }).action, "refuse");
  assert.equal(planPush({ disk: "B", db: "C", base: "A", force: true }).action, "overwrite");
});

test("push: igual não envia; novo no banco é inserido; sem arquivo no disco é erro", () => {
  assert.deepEqual(planPush({ disk: "A", db: "A", base: null }), { action: "same", base: "A" });
  assert.deepEqual(planPush({ disk: "A", db: null, base: null }), { action: "insert", base: "A" });
  assert.equal(planPush({ disk: null, db: "A", base: "A" }).action, "error");
});

test("status dá nome a cada caso", () => {
  assert.equal(describeState({ disk: "A", db: "A", base: null }), "igual");
  assert.equal(describeState({ disk: "B", db: "A", base: "A" }), "NÃO ENVIADO");
  assert.equal(describeState({ disk: "A", db: "B", base: "A" }), "banco + novo");
  assert.equal(describeState({ disk: "B", db: "C", base: "A" }), "CONFLITO");
  assert.equal(describeState({ disk: "B", db: "A", base: null }), "DIFERENTE");
  assert.equal(describeState({ disk: null, db: "A", base: null }), "só no banco");
  assert.equal(describeState({ disk: "A", db: null, base: null }), "só no disco");
});
