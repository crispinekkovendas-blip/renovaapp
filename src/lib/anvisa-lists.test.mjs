import { test } from "node:test";
import assert from "node:assert/strict";
import { itemWarning, needsCid, notificationFor, receiptKindOf, specialRule } from "./anvisa-lists.ts";

/*
 * O papel de cada medicamento pela lista da ANVISA — a tarja da CMED sozinha
 * mandava isotretinoína para o Controle Especial e juntava amoxicilina com
 * sertralina no mesmo papel, e a farmácia recusa as duas coisas.
 */

const med = (name, tarja, patch = {}) => ({ name, tarja, route: "Via oral", quantity: "1 caixa", posology: "Tomar 1 comprimido", ...patch });

test("princípio ativo e marca: a regra especial de cada um", () => {
  assert.equal(specialRule("Isotretinoína 20 mg"), "retinoide");
  assert.equal(specialRule("Roacutan 20 mg"), "retinoide");
  assert.equal(specialRule("Acitretina 25 mg"), "retinoide");
  assert.equal(specialRule("Talidomida 100 mg"), "talidomida");
  assert.equal(specialRule("Cipionato de testosterona 200 mg/mL"), "anabolizante");
  assert.equal(specialRule("Durateston 250 mg/mL"), "anabolizante");
  assert.equal(specialRule("Oxandrolona 5 mg"), "anabolizante");
  assert.equal(specialRule("Semaglutida 1 mg"), "glp1");
  assert.equal(specialRule("Ozempic 1 mg"), "glp1");
  assert.equal(specialRule("Tirzepatida 5 mg"), "glp1");
  for (const name of ["Amoxicilina 500 mg", "Cefalexina 500 mg", "Azitromicina 500 mg", "Ciprofloxacino 500 mg", "Doxiciclina 100 mg", "Sulfametoxazol + trimetoprima", "Nitrofurantoína 100 mg", "Fluconazol 150 mg"]) {
    assert.equal(specialRule(name), "antimicrobiano", name);
  }
  // Nada de falso positivo nos comuns: o sulfato ferroso não é sulfonamida.
  for (const name of ["Sulfato ferroso 40 mg", "Dipirona 500 mg", "Sertralina 50 mg", "Metformina 850 mg", "Losartana 50 mg"]) {
    assert.equal(specialRule(name), null, name);
  }
});

test("o papel: Notificação, Controle Especial, retenção ou simples", () => {
  // Lista C2 e C3: talão numerado, mesmo que a CMED diga "vermelha com retenção".
  assert.equal(receiptKindOf(med("Isotretinoína 20 mg", "vermelha_retida")), "notificacao");
  assert.equal(receiptKindOf(med("Talidomida 100 mg", "vermelha_retida")), "notificacao");
  assert.equal(receiptKindOf(med("Clonazepam 2 mg", "preta")), "notificacao");
  // Lista C1 e C5.
  assert.equal(receiptKindOf(med("Sertralina 50 mg", "vermelha_retida")), "controle_especial");
  assert.equal(receiptKindOf(med("Testosterona 200 mg/mL", "vermelha_retida", { route: "Via intramuscular" })), "controle_especial");
  // RDC 471: antimicrobiano e GLP-1 vão retidos, mas em papel próprio.
  assert.equal(receiptKindOf(med("Amoxicilina 500 mg", "vermelha_retida")), "retencao");
  assert.equal(receiptKindOf(med("Semaglutida 1 mg", "vermelha_retida", { route: "Via subcutânea" })), "retencao");
  // Sem tarja informada, a regra especial ainda vale.
  assert.equal(receiptKindOf(med("Amoxicilina 500 mg", "desconhecida")), "retencao");
  assert.equal(receiptKindOf(med("Isotretinoína 20 mg", "desconhecida")), "notificacao");
  // Uso local segue a tarja: tretinoína em creme e antibiótico em pomada são receita comum.
  assert.equal(receiptKindOf(med("Tretinoína 0,05% creme", "vermelha", { route: "Via tópica", form: "topico" })), "simples");
  assert.equal(receiptKindOf(med("Neomicina pomada", "vermelha", { route: "Via tópica" })), "simples");
  assert.equal(receiptKindOf(med("Dipirona 500 mg", "livre")), "simples");
});

test("anabolizante pede CID; os avisos dizem que talão pedir", () => {
  assert.equal(needsCid(med("Testosterona 200 mg/mL", "vermelha_retida")), true);
  assert.equal(needsCid(med("Sertralina 50 mg", "vermelha_retida")), false);
  assert.match(notificationFor(med("Isotretinoína 20 mg", "vermelha_retida")), /Retinoides/);
  assert.match(notificationFor(med("Talidomida 100 mg", "vermelha_retida")), /Talidomida/);
  assert.match(notificationFor(med("Clonazepam 2 mg", "preta")), /A ou B/);
  assert.match(itemWarning(med("Isotretinoína 20 mg", "vermelha_retida")), /não pode sair/);
  assert.match(itemWarning(med("Testosterona 200 mg/mL", "vermelha_retida")), /CID/);
  assert.match(itemWarning(med("Amoxicilina 500 mg", "vermelha_retida")), /10 dias/);
  assert.equal(itemWarning(med("Dipirona 500 mg", "livre")), null);
});
