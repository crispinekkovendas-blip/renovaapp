import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PDFDocument } from "pdf-lib";
import { RECEIPT_KIND_LABEL } from "./medications.ts";
import { emptyItem, parseItems, prescriptionProblem, renderItem, serializeItems, splitIntoDocuments, whatIsMissing } from "./prescription.ts";
import { ageOn, formatCpf, legalTitle, patientIdentity, pdfControlled, pdfPrescription, sexLabel } from "./document-print.ts";
import { BUYER_FIELDS } from "./controlled-rx.ts";
import { buildDocumentPdf } from "./pdf/document-pdf.ts";

/*
 * O lote "a receita passa em qualquer farmácia" (01/12/2026): o título exato
 * da RDC 1.000/2025, o papel pela lista da ANVISA, no máximo 3 por Receita de
 * Controle Especial, CID e CPF no anabolizante, idade e sexo no receituário e
 * o bloqueio sem CRM ou sem o endereço do consultório.
 */

const rx = (name, tarja, patch = {}) => ({
  ...emptyItem(),
  name,
  tarja,
  quantity: "30 comprimidos",
  posology: "Tomar 1 comprimido ao dia",
  route: "Via oral",
  ...patch,
});

test("o título da Receita de Controle Especial é exatamente o da RDC 1.000/2025", () => {
  assert.equal(RECEIPT_KIND_LABEL.controle_especial, "Receita de Controle Especial");
  assert.equal(RECEIPT_KIND_LABEL.retencao, "Receita sujeita à retenção");
  // Ao reimprimir uma receita gravada com o título antigo, sai o novo.
  assert.equal(legalTitle([rx("Sertralina 50 mg", "vermelha_retida")], "Receituário de Controle Especial"), "Receita de Controle Especial");
  assert.equal(legalTitle([rx("Dipirona 500 mg", "livre")], "Receituário simples"), "Receituário simples");
  assert.equal(legalTitle([], "Receita"), "Receita");
});

test("no máximo 3 substâncias por Receita de Controle Especial: a quarta abre outro papel", () => {
  const four = ["Sertralina 50 mg", "Fluoxetina 20 mg", "Amitriptilina 25 mg", "Escitalopram 10 mg"].map((n) => rx(n, "vermelha_retida"));
  const docs = splitIntoDocuments(four);
  assert.deepEqual(docs.map((d) => [d.kind, d.items.length]), [["controle_especial", 3], ["controle_especial", 1]]);
  assert.match(docs[1].body, /^1\) Escitalopram/);
  // O servidor recusa um papel com 4 (cliente antigo); o compositor já separa.
  assert.equal(prescriptionProblem(four), "excesso");
  assert.equal(prescriptionProblem(four.slice(0, 3)), null);
});

test("antimicrobiano e Controle Especial não dividem papel; retinoide não sai", () => {
  assert.equal(prescriptionProblem([rx("Amoxicilina 500 mg", "vermelha_retida"), rx("Sertralina 50 mg", "vermelha_retida")]), "misturada");
  assert.equal(prescriptionProblem([rx("Isotretinoína 20 mg", "vermelha_retida")]), "notificacao");
  // A antiga tarja_preta virou "notificacao" (inclui retinoide e talidomida).
  assert.equal(prescriptionProblem([rx("Clonazepam 2 mg", "preta")]), "notificacao");
});

test("anabolizante: sem CID não sai; o CID vai na lista, no texto e no PDF", () => {
  const testo = rx("Cipionato de testosterona 200 mg/mL", "vermelha_retida", { route: "Via intramuscular", quantity: "1 ampola" });
  assert.deepEqual(whatIsMissing(testo), ["cid"]);
  assert.equal(prescriptionProblem([testo]), "incompleta");
  const withCid = { ...testo, cid: "E29.1" };
  assert.deepEqual(whatIsMissing(withCid), []);
  const [parsed] = parseItems(serializeItems([{ ...testo, cid: " e29.1 " }]));
  assert.equal(parsed.cid, "E29.1");
  assert.match(renderItem(withCid, 0), /CID-10: E29\.1$/);
  const pdf = pdfPrescription([withCid], "Receituário");
  assert.equal(pdf.anabolic, true);
  assert.equal(pdf.title, "Receita de Controle Especial");
  assert.equal(pdf.medications[0].cid, "E29.1");
  assert.equal(pdf.medications[0].quantity, "1 (uma) ampola");
  // O CPF do prescritor só vai na folha do anabolizante.
  assert.equal(pdfControlled(pdf, { professionalCpf: "41265879001" }).prescriberCpf, "412.658.790-01");
  assert.equal(pdfControlled({ anabolic: false }, { professionalCpf: "41265879001" }).prescriberCpf, null);
});

test("idade na data da receita e sexo por extenso", () => {
  assert.equal(ageOn("1988-03-14", "2026-12-01"), "38 anos");
  assert.equal(ageOn("1988-12-02", "2026-12-01"), "37 anos");
  assert.equal(ageOn("2025-09-10", "2026-12-01"), "1 ano e 2 meses");
  assert.equal(ageOn("2026-04-01", "2026-12-01"), "8 meses");
  assert.equal(ageOn("2026-11-20", "2026-12-01"), "11 dias");
  assert.equal(ageOn(null, "2026-12-01"), null);
  assert.equal(ageOn("2027-01-01", "2026-12-01"), null);
  assert.equal(sexLabel("F"), "Feminino");
  assert.equal(sexLabel("m"), "Masculino");
  assert.equal(sexLabel("Outro"), "Outro");
  assert.deepEqual(patientIdentity(null, null, "2026-12-01"), { age: "—", sex: "—" });
  assert.equal(formatCpf("41265879001"), "412.658.790-01");
});

test("comprador nos campos do modelo oficial: CPF, não RG; o fornecedor saiu da frente", () => {
  const fields = BUYER_FIELDS.flat();
  assert.ok(fields.includes("CPF ou passaporte"));
  assert.ok(!fields.includes("RG"));
  assert.deepEqual(fields, ["Nome completo", "CPF ou passaporte", "Telefone", "Endereço completo", "Cidade", "UF"]);
});

test("PDF da Receita de Controle Especial com tudo que o modelo pede, e sem nada do cadastro", async () => {
  const base = {
    title: "Receita de Controle Especial",
    body: "",
    date: "01/12/2026",
    code: "RNV-ABCD-EFGH",
    validateUrl: "https://renovaapp.vercel.app/validar/RNV-ABCD-EFGH",
    clinic: { name: "Plataforma Shinmed", line: "Rua A, 10", cnes: "" },
    professional: { name: "Dra. Marina Costa", council: "CRM 123456-SP", specialty: "Clínica Médica", rqe: null },
    vias: 2,
    medications: [{ name: "TESTOSTERONA 200 MG/ML", quantity: "1 (uma) ampola", posology: "Aplicar 1 ampola", route: "Via intramuscular", cid: "E29.1" }],
  };
  const full = await buildDocumentPdf({
    ...base,
    patient: { name: "Ana Souza", cpf: "412.658.790-01", age: "38 anos", sex: "Feminino" },
    controlled: pdfControlled(
      { anabolic: true },
      { patientAddress: "Rua das Flores, 12 — Centro", patientCity: "Campinas", clinicAddress: "Rua A, 10 — Campinas/SP", clinicPhone: "(19) 3333-0000", professionalCpf: "41265879001" }
    ),
  });
  assert.equal((await PDFDocument.load(full)).getPageCount(), 2);
  // Sem CPF, endereço, idade nem endereço da clínica: linhas em branco, e sai do mesmo jeito.
  const empty = await buildDocumentPdf({ ...base, patient: { name: "Ana Souza", cpf: null, age: "—", sex: "—" }, controlled: {} });
  assert.equal((await PDFDocument.load(empty)).getPageCount(), 2);
});

/* ---------- Guardas: quem tirar uma proteção destas faz o teste falhar ---------- */

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(SRC, rel), "utf8");

test("as três emissões conferem o emissor antes de gravar", () => {
  const actions = read("lib/actions-documents.ts");
  assert.equal((actions.match(/issuerProblem\(\{/g) ?? []).length, 3, "criar, emitir e duplicar");
  assert.match(actions, /redirect\(retry\(`emissor_\$\{issuer\}`\)\)/);
  assert.match(actions, /redirect\(`\$\{page\}\?erro=emissor_\$\{issuer\}`\)/);
  assert.match(actions, /title = legalTitle\(medications, title\)/);
  assert.match(actions, /council: councilLine\(professional\)/);
  const messages = read("lib/composer-editor.ts");
  for (const code of ["notificacao", "excesso", "misturada", "incompleta"]) assert.match(messages, new RegExp(`receituario_${code}:`));
  assert.match(messages, /\.\.\.ISSUER_ERRORS/);
});

test("o compositor trava o Emitir com o mesmo motivo do servidor", () => {
  const composer = read("components/documents/emit-composer.tsx");
  assert.match(composer, /label: "Emitir e enviar", submit: true, disabled: issuer !== null/);
  assert.match(composer, /issuerProblem\(\{/);
  assert.match(read("components/documents/composer/review-step.tsx"), /ISSUER_MESSAGE\[issuer\]/);
});

test("as três rotas do PDF imprimem título da lei, idade e sexo, endereço e CPF do anabolizante", () => {
  for (const route of [
    "app/(app)/pacientes/[id]/documentos/[docId]/pdf/route.ts",
    "app/p/[token]/documentos/[docId]/pdf/route.ts",
    "app/(app)/pacientes/[id]/emitir/previa/route.ts",
  ]) {
    const source = read(route);
    assert.match(source, /title: rx\?\.title \?\? /, route);
    assert.match(source, /pdfControlled\(rx, \{/, route);
    assert.match(source, /patientIdentity\(/, route);
  }
});

test("as folhas HTML usam o título da lei e mostram idade e sexo", () => {
  for (const page of [
    "app/(app)/pacientes/[id]/documentos/[docId]/page.tsx",
    "app/(app)/pacientes/[id]/emitir/imprimir/page.tsx",
    "app/p/[token]/documentos/[docId]/page.tsx",
  ]) {
    const source = read(page);
    assert.match(source, /title: sheets?(\[0\])?\.title \}\}/, page);
    assert.match(source, /prescription=\{sheets?(\[0\])?\.prescription\}/, page);
    assert.match(source, /address: doc\.patient_address/, page);
  }
});
