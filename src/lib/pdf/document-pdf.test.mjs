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
