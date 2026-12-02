import { test } from "node:test";
import assert from "node:assert/strict";
import { quantityInWords } from "./controlled-rx.ts";

/*
 * Receituário de Controle Especial: a quantidade a dispensar também por
 * extenso, concordando com a unidade ("uma caixa", "dois frascos").
 */

test("o primeiro número ganha o extenso, no gênero da unidade", () => {
  assert.equal(quantityInWords("30 comprimidos"), "30 (trinta) comprimidos");
  assert.equal(quantityInWords("1 caixa"), "1 (uma) caixa");
  assert.equal(quantityInWords("2 caixas"), "2 (duas) caixas");
  assert.equal(quantityInWords("2 frascos de 100 mL"), "2 (dois) frascos de 100 mL");
  assert.equal(quantityInWords("1 caixa com 20 comprimidos"), "1 (uma) caixa com 20 comprimidos");
  assert.equal(quantityInWords("21 cápsulas"), "21 (vinte e uma) cápsulas");
  assert.equal(quantityInWords("2 embalagens"), "2 (duas) embalagens");
  assert.equal(quantityInWords("1 frasco-ampola"), "1 (um) frasco-ampola");
  assert.equal(quantityInWords("10"), "10 (dez)");
});

test("sem número no começo, número quebrado ou já por extenso: volta como veio", () => {
  for (const q of ["uma caixa", "1,5 frasco", "1.5 frasco", "30cp", "30 (trinta) comprimidos", "", "1234567 comprimidos"]) {
    assert.equal(quantityInWords(q), q);
  }
});
