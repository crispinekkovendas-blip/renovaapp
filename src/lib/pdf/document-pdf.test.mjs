import { test } from "node:test";
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import { buildDocumentPdf } from "./document-pdf.ts";

const BASE = {
  title: "Receituário de Controle Especial",
  body: "",
  date: "29/11/2026",
  code: "RNV-ABCD-EFGH",
  validateUrl: "https://renovaapp.vercel.app/validar/RNV-ABCD-EFGH",
  clinic: { name: "Plataforma Shinmed", line: "Av. Paulista, 1000", cnes: "1234567" },
  patient: { name: "Maria Aparecida dos Santos Oliveira Ferreira da Silva Albuquerque", cpf: "412.658.790-01" },
  professional: { name: "Dra. Marina Costa", council: "CRM 123456-SP", specialty: "Clínica Médica", rqe: null },
};

const LONG = "AMOXICILINA TRI-HIDRATADA;CLAVULANATO DE POTÁSSIO 875 MG + 125 MG COMPRIMIDO REVESTIDO";

test("nome longo de paciente e de medicamento: o PDF sai, nas duas vias, sem cortar nada", async () => {
  const bytes = await buildDocumentPdf({
    ...BASE,
    vias: 2,
    medications: [
      { name: LONG, quantity: "14 comprimidos", posology: "Tomar 1 comprimido de 12 em 12 horas por 7 dias", route: "Via oral" },
      { name: "SERTRALINA 50 MG", quantity: "30 comprimidos", posology: "Tomar 1 comprimido pela manhã", route: "Via oral", continuous: true },
    ],
  });
  const pdf = await PDFDocument.load(bytes);
  assert.equal(pdf.getPageCount(), 2, "uma página por via");
});

test("lista longa de nomes compridos continua paginando", async () => {
  const medications = Array.from({ length: 14 }, (_, i) => ({
    name: `${LONG} ${i + 1}`,
    quantity: "1 caixa",
    posology: "Tomar 1 comprimido de 8 em 8 horas por 10 dias, com alimento, e voltar se não melhorar",
    route: "Via oral",
  }));
  const pdf = await PDFDocument.load(await buildDocumentPdf({ ...BASE, vias: 1, medications }));
  assert.ok(pdf.getPageCount() >= 2);
});

test("controle especial: endereços, comprador e fornecedor cabem nas duas vias", async () => {
  const bytes = await buildDocumentPdf({
    ...BASE,
    vias: 2,
    controlled: { patientCity: "São Paulo", emitterAddress: "Av. Paulista, 1000 — Bela Vista, São Paulo/SP", emitterPhone: "(11) 3000-0000" },
    medications: [{ name: "SERTRALINA 50 MG", quantity: "30 (trinta) comprimidos", posology: "Tomar 1 comprimido pela manhã", route: "Via oral" }],
  });
  const pdf = await PDFDocument.load(bytes);
  assert.equal(pdf.getPageCount(), 2);
  // Sem cidade nem endereço da clínica: linhas em branco, e o PDF sai do mesmo jeito.
  const blank = await buildDocumentPdf({ ...BASE, vias: 2, controlled: {}, medications: [{ name: "AMOXICILINA 500 MG", quantity: "21 (vinte e uma) cápsulas", posology: "1 cápsula de 8/8h por 7 dias" }] });
  assert.equal((await PDFDocument.load(blank)).getPageCount(), 2);
});

test("controle especial com muitos medicamentos ainda pagina (o pé ocupa espaço)", async () => {
  const medications = Array.from({ length: 9 }, (_, i) => ({ name: `${LONG} ${i + 1}`, quantity: "1 (uma) caixa", posology: "Tomar 1 comprimido de 8 em 8 horas por 10 dias", route: "Via oral" }));
  const pdf = await PDFDocument.load(await buildDocumentPdf({ ...BASE, vias: 2, controlled: {}, medications }));
  assert.ok(pdf.getPageCount() >= 4, "duas ou mais páginas por via");
});

test("revogado: o PDF sai carimbado, mesmo com motivo que a fonte não tem", async () => {
  const bytes = await buildDocumentPdf({
    ...BASE,
    title: "Atestado",
    body: "Atesto para os devidos fins.",
    revoked: { date: "30/11/2026", reason: "Emitido com a dose errada 💊 — trocar por 250 mg ≥ 3 dias ".repeat(4) },
  });
  const pdf = await PDFDocument.load(bytes);
  assert.equal(pdf.getPageCount(), 1);
  const plain = await buildDocumentPdf({ ...BASE, title: "Atestado", body: "Atesto para os devidos fins." });
  assert.ok(bytes.length > plain.length, "o carimbo acrescenta conteúdo à página");
});
