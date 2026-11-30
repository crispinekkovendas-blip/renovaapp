import { test } from "node:test";
import assert from "node:assert/strict";
import { VIA_LABELS, bilingualBody, documentMedications, printSheetsFor, viasForMedications } from "./document-print.ts";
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
  body: "1) texto guardado",
  fields: JSON.stringify({ ...JSON.parse(serializeDocumentFields({ template_id: null, fields: { medicamentos: JSON.stringify(items) } })), ...extra }),
});

test("controle especial imprime duas folhas, uma por via, com o rótulo da via", () => {
  const sheets = printSheetsFor(receituario([med("Amoxicilina 500 mg", "vermelha_retida")]));
  assert.deepEqual(sheets.map((s) => s.viaLabel), [...VIA_LABELS]);
  assert.ok(sheets.every((s) => s.body === "1) texto guardado" && s.titleSuffix === null && s.notes.length === 0));
});

test("receituário simples e os outros documentos: uma folha, sem rótulo", () => {
  assert.deepEqual(printSheetsFor(receituario([med("Dipirona 500 mg", "livre")])).map((s) => s.viaLabel), [null]);
  const atestado = printSheetsFor({ kind: "atestado", body: "Atesto.", fields: null });
  assert.deepEqual(atestado, [{ viaLabel: null, titleSuffix: null, body: "Atesto.", notes: [] }]);
  // Receituário antigo, sem lista: uma folha com o texto.
  assert.equal(printSheetsFor({ kind: "receituario", body: "Texto.", fields: null }).length, 1);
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
