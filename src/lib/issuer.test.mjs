import { test } from "node:test";
import assert from "node:assert/strict";
import { ISSUER_ERRORS, councilComplete, councilLine, cpfComplete, issuerProblem } from "./issuer.ts";

test("o CRM da folha: o texto livre quando completo, senão os campos da prescrição digital", () => {
  assert.equal(councilLine({ council: "CRM 123456-SP" }), "CRM 123456-SP");
  // Texto livre vazio: valem conselho, número e UF da prescrição digital.
  assert.equal(councilLine({ council: "", board_code: "crm", board_number: "123.456", board_state: "sp" }), "CRM 123456-SP");
  assert.equal(councilLine({ council: "CRM", board_code: "CRM", board_number: "98765", board_state: "MG" }), "CRM 98765-MG");
  // UF inventada não completa nada.
  assert.equal(councilLine({ council: "", board_code: "CRM", board_number: "1234", board_state: "XX" }), "");
});

test("CRM completo tem número e UF", () => {
  for (const ok of ["CRM 123456-SP", "CRM-SP 123456", "CRM/RJ 52.12345-6", "CRM 12.345 / MG"]) assert.equal(councilComplete(ok), true, ok);
  for (const bad of ["", "CRM", "CRM 123456", "123456-SP", null]) assert.equal(councilComplete(bad), false, String(bad));
});

test("a emissão trava sem CRM, sem endereço na receita e, no anabolizante, sem CPF ou telefone", () => {
  const ok = {
    council: "CRM 123456-SP",
    clinicAddress: "Rua A, 10 — Centro, Campinas/SP",
    clinicPhone: "(19) 3333-0000",
    professionalHasCpf: true,
    prescription: true,
    anabolic: true,
  };
  assert.equal(issuerProblem(ok), null);
  assert.equal(issuerProblem({ ...ok, council: "" }), "sem_crm");
  assert.equal(issuerProblem({ ...ok, clinicAddress: " " }), "sem_endereco");
  // Atestado não precisa do endereço do consultório na folha.
  assert.equal(issuerProblem({ ...ok, clinicAddress: "", prescription: false, anabolic: false }), null);
  assert.equal(issuerProblem({ ...ok, professionalHasCpf: false }), "sem_cpf_prescritor");
  assert.equal(issuerProblem({ ...ok, professionalHasCpf: false, anabolic: false }), null);
  assert.equal(issuerProblem({ ...ok, clinicPhone: "" }), "sem_telefone");
  assert.equal(cpfComplete("412.658.790-01"), true);
  assert.equal(cpfComplete("4126587"), false);
  for (const code of ["sem_crm", "sem_endereco", "sem_cpf_prescritor", "sem_telefone"]) {
    assert.match(ISSUER_ERRORS[`emissor_${code}`], /Configurações/);
  }
});
