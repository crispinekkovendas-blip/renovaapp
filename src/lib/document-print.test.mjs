import { test } from "node:test";
import assert from "node:assert/strict";
import {
  VIA_LABELS,
  bilingualBody,
  documentMedications,
  isControlled,
  pdfPrescription,
  printSheetsFor,
  viasForMedications,
} from "./document-print.ts";
import { serializeDocumentFields } from "./documents.ts";

const med = (name, tarja, patch = {}) => ({
  name,
  concentration: null,
  tarja,
  quantity: "1 caixa",
  posology: "Tomar 1 comprimido de 8 em 8 horas por 7 dias",
  route: "Via oral",
  continuous: false,
  ...patch,
});
const receituario = (items, extra = {}) => ({
  kind: "receituario",
  title: "Receituário",
  body: "1) texto guardado",
  fields: JSON.stringify({ ...JSON.parse(serializeDocumentFields({ template_id: null, fields: { medicamentos: JSON.stringify(items) } })), ...extra }),
});

test("controle especial imprime duas folhas, uma por via, com o rótulo da via", () => {
  const sheets = printSheetsFor(receituario([med("Sertralina 50 mg", "vermelha_retida", { quantity: "2 caixas" })]));
  assert.deepEqual(sheets.map((s) => s.viaLabel), [...VIA_LABELS]);
  // O texto é refeito da lista, com a quantidade também por extenso.
  assert.ok(sheets.every((s) => s.body.startsWith("1) Sertralina 50 mg — 2 (duas) caixas") && s.titleSuffix === null));
  assert.ok(sheets.every((s) => s.controlled === true && s.notes.length === 0 && s.prescription === true));
  // O título exato da RDC 1.000/2025, mesmo que o documento tenha sido gravado com o antigo.
  assert.ok(sheets.every((s) => s.title === "Receita de Controle Especial"));
});

test("antimicrobiano: duas vias retidas, mas não é Controle Especial (sem comprador, título próprio)", () => {
  const sheets = printSheetsFor(receituario([med("Amoxicilina 500 mg", "vermelha_retida", { quantity: "2 caixas" })]));
  assert.deepEqual(sheets.map((s) => s.viaLabel), [...VIA_LABELS]);
  assert.ok(sheets.every((s) => s.controlled === false && s.title === "Receita sujeita à retenção"));
  assert.equal(sheets[0].body, "1) texto guardado");
});

test("controle especial no PDF: vias, extenso e o pé do comprador; o simples fica como era", () => {
  const rx = pdfPrescription([med("Dipirona 500 mg", "livre", { quantity: "1 frasco" }), med("Sertralina 50 mg", "vermelha_retida", { quantity: "30 comprimidos" })]);
  assert.equal(rx.vias, 2);
  assert.equal(rx.controlled, true);
  assert.deepEqual(rx.medications.map((m) => m.quantity), ["1 (um) frasco", "30 (trinta) comprimidos"]);
  const simple = pdfPrescription([med("Dipirona 500 mg", "livre", { quantity: "1 frasco" })]);
  assert.deepEqual([simple.vias, simple.controlled, simple.medications[0].quantity], [1, false, "1 frasco"]);
  assert.equal(pdfPrescription([]), null);
  assert.equal(isControlled([med("Dipirona", "vermelha")]), false);
});

test("receituário simples e os outros documentos: uma folha, sem rótulo", () => {
  assert.deepEqual(printSheetsFor(receituario([med("Dipirona 500 mg", "livre")])).map((s) => s.viaLabel), [null]);
  const atestado = printSheetsFor({ kind: "atestado", title: "Atestado", body: "Atesto.", fields: null });
  assert.deepEqual(atestado, [
    { title: "Atestado", viaLabel: null, titleSuffix: null, body: "Atesto.", notes: [], controlled: false, anabolic: false, prescription: false },
  ]);
  // Receituário simples: o texto guardado vai como está.
  assert.equal(printSheetsFor(receituario([med("Dipirona 500 mg", "livre")]))[0].body, "1) texto guardado");
  // Receituário antigo, sem lista: uma folha com o texto.
  assert.equal(printSheetsFor({ kind: "receituario", title: "Receituário", body: "Texto.", fields: null }).length, 1);
});

test("o item mais exigente decide as vias, não o primeiro", () => {
  assert.equal(viasForMedications([med("Dipirona", "livre"), med("Sertralina", "vermelha_retida")]), 2);
  assert.equal(viasForMedications([med("Dipirona", "livre")]), 1);
  assert.equal(viasForMedications([]), 1);
});

test("receita bilíngue: título, posologia e declaração também em espanhol", () => {
  const doc = receituario([med("Amoxicilina 500 mg", "vermelha_retida")], { bilingue: true });
  const sheets = printSheetsFor(doc);
  assert.equal(sheets.length, 2);
  for (const sheet of sheets) {
    assert.equal(sheet.titleSuffix, "Receta médica");
    assert.match(sheet.body, /Tomar 1 comprimido de 8 em 8 horas por 7 dias\. Via oral\.\n   .*cada 8 horas/);
    assert.equal(sheet.notes.length, 2);
    assert.match(sheet.notes[1], /uso personal/);
  }
  assert.equal(documentMedications(doc.fields)[0].name, "Amoxicilina 500 mg");
  assert.match(bilingualBody([med("Dipirona", "livre", { continuous: true })]), /Uso contínuo\./);
});
