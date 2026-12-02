import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/*
 * Regras do receituário da revisão de 29/11/2026 que só se exercitam com o
 * banco ou o navegador: o teste lê o código e cobra que cada uma continua
 * lá. Se um destes falhar, alguém tirou uma proteção — confira antes de
 * ajustar.
 */

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(SRC, rel), "utf8");

/** O corpo de uma função exportada (até a próxima declaração no começo da linha). */
function body(source, name) {
  const start = source.search(new RegExp(`export (async )?function ${name}[<(]`));
  assert.ok(start >= 0, `${name} existe`);
  const next = source.slice(start + 1).search(/\n(export |function |async function |const |\/\*\*)/);
  return source.slice(start, next < 0 ? undefined : start + 1 + next);
}

const ROUTES = {
  staff: "app/(app)/pacientes/[id]/documentos/[docId]/pdf/route.ts",
  portal: "app/p/[token]/documentos/[docId]/pdf/route.ts",
  previa: "app/(app)/pacientes/[id]/emitir/previa/route.ts",
};

test("emitir: o servidor confere o receituário de novo (dose ___, quantidade, tarja preta, papel misturado)", () => {
  const emit = body(read("lib/actions-documents.ts"), "emitDocumentsAction");
  assert.match(emit, /prescriptionProblem\(medications\)/);
  assert.match(emit, /retry\(`receituario_\$\{problem\}`\)/);
  const messages = read("lib/composer-editor.ts");
  for (const code of ["incompleta", "tarja_preta", "misturada"]) assert.match(messages, new RegExp(`receituario_${code}:`));
});

test("compositor: Pronto, Enviar e Continuar esperam o medicamento pronto", () => {
  const composer = read("components/documents/emit-composer.tsx");
  assert.match(composer, /disabled: !openMedication \|\| !itemReady\(openMedication\)/);
  assert.match(composer, /rxSummary\.docs\.length > 0 && !rxFull && unready\.length === 0/);
  assert.match(composer, /<IncompleteNotice items=\{unready\} \/>/);
  const editor = read("components/documents/prescription-editor.tsx");
  assert.match(editor, /disabled=\{!itemReady\(current\.item\)\}/);
});

test("Duplicar: leva a folha e a receita bilíngue, e não copia receita incompleta", () => {
  const duplicate = body(read("lib/actions-documents.ts"), "duplicateDocumentAction");
  assert.match(duplicate, /folha: stored\.folha/);
  assert.match(duplicate, /bilingue: stored\.bilingue === true/);
  assert.match(duplicate, /prescriptionProblem\(medications\)\) redirect\(`\$\{page\}\?erro=receituario`\)/);
  assert.match(read("app/(app)/pacientes/[id]/documentos/[docId]/page.tsx"), /\r?\n {2}receituario:/);
});

test("PDF: as três rotas usam a mesma conta do receituário e o pé do Controle Especial", () => {
  for (const route of Object.values(ROUTES)) {
    const source = read(route);
    assert.match(source, /pdfPrescription\(parseItems\(/, route);
    assert.match(source, /controlled: rx\?\.controlled/, route);
    assert.doesNotMatch(source, /viasForMedications/, `${route}: as vias saem de pdfPrescription`);
  }
});

test("PDF de documento revogado sai carimbado; o botão diz que é revogado", () => {
  assert.match(read(ROUTES.staff), /revoked: document\.revoked_at \? \{ date: fmtDate\(document\.revoked_at\), reason: document\.revoke_reason \} : null/);
  const pdf = read("lib/pdf/document-pdf.ts");
  assert.match(pdf, /if \(input\.revoked\) \{\r?\n\s+for \(const page of pdf\.getPages\(\)\) revokedStamp\(page, fonts, input\.revoked\);/);
  assert.match(read("app/(app)/pacientes/[id]/documentos/[docId]/page.tsx"), /doc\.revoked_at \? "PDF \(revogado\)" : "Baixar PDF"/);
  // O portal nunca entrega revogado (canPatientSeeDocument) — continua assim.
  assert.match(read(ROUTES.portal), /canPatientSeeDocument\(document, patient\.id\)/);
});

test("impressão HTML: as três folhas mostram o Controle Especial como o PDF", () => {
  const pages = [
    "app/(app)/pacientes/[id]/documentos/[docId]/page.tsx",
    "app/(app)/pacientes/[id]/emitir/imprimir/page.tsx",
    "app/p/[token]/documentos/[docId]/page.tsx",
  ];
  for (const page of pages) assert.match(read(page), /controlled=\{sheets?(\[0\])?\.controlled\}/, page);
  assert.match(read("components/documents/document-sheet.tsx"), /Identificação do comprador/);
});

test("rascunho: o autosave para ao emitir e não recria o que a emissão apagou", () => {
  const hook = read("components/documents/composer/use-draft.ts");
  assert.match(hook, /const halted = \(\) => auto && stoppedRef\.current;/);
  assert.match(hook, /discardDraftAction\(patientId, result\.id\)/);
  assert.match(hook, /setTimeout\(\(\) => void enqueue\(true\), AUTOSAVE_MS\)/);
  assert.match(hook, /const flush = useCallback\(\(\) => enqueue\(false\), \[enqueue\]\)/);
  const composer = read("components/documents/emit-composer.tsx");
  assert.match(composer, /draft\.stop\(\);\r?\n\s+\/\/ O rascunho do navegador vira documento agora/);
  assert.match(composer, /if \(error\) resumeDraft\(\);/);
});

test("protocolo: só os campos gerais, ao salvar e ao aplicar", () => {
  const composer = read("lib/composer.ts");
  assert.match(body(composer, "itemsToProtocol"), /protocolFields\(item\.kind, normalizeFieldValues\(item\.fields\)\)/);
  assert.match(body(composer, "applyProtocol"), /protocolFields\(item\.kind, item\.fields\)/);
});
