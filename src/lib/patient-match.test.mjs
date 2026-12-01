import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizePersonName, pickBooker, sameBooker } from "./patient-match.ts";

test("normaliza acento, caixa, pontuação e espaços", () => {
  assert.equal(normalizePersonName("  JOÃO  Conceição-Araújo "), "joao conceicao araujo");
  assert.equal(normalizePersonName("D'Ávila"), "d avila");
});

test("o mesmo nome, escrito de outro jeito, é a mesma pessoa", () => {
  assert.equal(sameBooker("Maria da Silva", "MARIA DA SILVA"), true);
  assert.equal(sameBooker("Maria Silva", "Maria da Silva Souza"), true);
  assert.equal(sameBooker("Maria Souza", "Maria da Silva Souza"), true);
  assert.equal(sameBooker("Jose Conceicao", "José da Conceição"), true);
});

test("outra pessoa com o mesmo telefone (o filho, a mãe) não é reaproveitada", () => {
  assert.equal(sameBooker("Pedro Silva", "Maria da Silva"), false);
  assert.equal(sameBooker("Maria Santos", "Maria da Silva"), false);
  assert.equal(sameBooker("Silva Maria", "Maria Silva"), false);
});

test("só o primeiro nome casa apenas com ficha de nome único", () => {
  assert.equal(sameBooker("Maria", "Maria da Silva"), false);
  assert.equal(sameBooker("Maria", "maria"), true);
  assert.equal(sameBooker("", "Maria"), false);
  assert.equal(sameBooker("da", "Maria"), false);
});

test("entre várias fichas com o mesmo telefone, fica a mais antiga cujo nome bate", () => {
  const family = [
    { id: 9, name: "Pedro Henrique Lima" },
    { id: 3, name: "Ana Lima" },
    { id: 5, name: "Pedro Lima" },
  ];
  assert.equal(pickBooker("Pedro Lima", family)?.id, 5);
  assert.equal(pickBooker("Ana Lima", family)?.id, 3);
  assert.equal(pickBooker("Carla Lima", family), null);
  assert.equal(pickBooker("Pedro Lima", []), null);
});
