import { BOARD_CODES, parseCouncil } from "./memed/board.ts";

/**
 * Quem emite, do jeito que a farmácia confere. Puro: a emissão, o Duplicar, o
 * compositor e a folha usam a mesma regra.
 *
 * Toda receita leva nome, número no conselho com a UF e o endereço do
 * consultório (Lei 5.991/1973, art. 35; Perguntas e Respostas da ANVISA sobre
 * a RDC 1.000/2025, 13). Sem isso a farmácia deve recusar — e até 01/12/2026
 * o sistema deixava sair mesmo assim.
 */

/** As colunas de `professionals` que dizem o registro no conselho. */
export interface CouncilFields {
  council?: string | null;
  board_code?: string | null;
  board_number?: string | null;
  board_state?: string | null;
}

const UFS = new Set(
  "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" ")
);

/**
 * O registro como sai na folha. O texto livre do cadastro (`council`, só
 * digitado ao criar o profissional) vale quando já traz número e UF; senão,
 * os campos de "Dados para prescrição digital" (conselho, número, UF), que a
 * tela de Configurações deixa editar a qualquer momento.
 */
export function councilLine(p: CouncilFields): string {
  const text = (p.council ?? "").trim();
  if (councilComplete(text)) return text;
  const code = (p.board_code ?? "").trim().toUpperCase();
  const number = (p.board_number ?? "").replace(/\D/g, "");
  const state = (p.board_state ?? "").trim().toUpperCase();
  if (code && number && UFS.has(state)) return `${code} ${number}-${state}`;
  return text;
}

/** Tem número (3 dígitos ou mais) e uma UF de verdade? "CRM 12.345-SP", "CRM-SP 123456". */
export function councilComplete(line: string | null | undefined): boolean {
  const text = (line ?? "").trim();
  if (!text) return false;
  if (parseCouncil(text)) return true;
  const upper = text.toUpperCase();
  const board = BOARD_CODES.some((code) => new RegExp(`\\b${code}\\b`).test(upper));
  const digits = /\d[\d.]{2,}/.test(text);
  const uf = (upper.match(/\b[A-Z]{2}\b/g) ?? []).some((token) => UFS.has(token));
  return board && digits && uf;
}

export type IssuerProblem = "sem_crm" | "sem_endereco" | "sem_cpf_prescritor" | "sem_telefone";

export interface IssuerCheck {
  /** Já passado por `councilLine`. */
  council: string;
  clinicAddress: string | null | undefined;
  clinicPhone: string | null | undefined;
  /** O profissional tem CPF completo (`cpfComplete`) — o compositor recebe só isto, não o número. */
  professionalHasCpf: boolean;
  /** Há receituário na emissão (o endereço do consultório é obrigatório na receita). */
  prescription: boolean;
  /** Há anabolizante (Lei 9.965/2000: CPF e telefone do prescritor). */
  anabolic: boolean;
}

/** CPF com 11 dígitos. */
export function cpfComplete(cpf: string | null | undefined): boolean {
  return (cpf ?? "").replace(/\D/g, "").length === 11;
}

/** O primeiro motivo para a emissão não sair, ou null. */
export function issuerProblem(check: IssuerCheck): IssuerProblem | null {
  if (!councilComplete(check.council)) return "sem_crm";
  if (check.prescription && !check.clinicAddress?.trim()) return "sem_endereco";
  if (check.anabolic && !check.professionalHasCpf) return "sem_cpf_prescritor";
  if (check.anabolic && !check.clinicPhone?.trim()) return "sem_telefone";
  return null;
}

/** O texto de cada motivo — o mesmo no aviso do compositor e no erro da emissão. */
export const ISSUER_MESSAGE: Record<IssuerProblem, string> = {
  sem_crm:
    "O profissional está sem o CRM com a UF no cadastro, e a farmácia recusa documento sem ele. Preencha em Configurações → Profissionais → Dados para prescrição digital (conselho, número e UF).",
  sem_endereco:
    "A receita precisa do endereço do consultório (Lei 5.991/1973, art. 35), e a clínica está sem endereço. Preencha o endereço completo, com cidade e UF, em Configurações → Dados da clínica.",
  sem_cpf_prescritor:
    "Receita de anabolizante leva o CPF do prescritor (Lei 9.965/2000). Preencha em Configurações → Profissionais → Dados para prescrição digital.",
  sem_telefone:
    "Receita de anabolizante leva o telefone do prescritor (Lei 9.965/2000). Preencha o telefone da clínica em Configurações → Dados da clínica.",
};

/** Os mesmos textos como `?erro=emissor_<motivo>`, para as telas que mostram o erro da emissão. */
export const ISSUER_ERRORS: Record<string, string> = Object.fromEntries(
  Object.entries(ISSUER_MESSAGE).map(([problem, message]) => [`emissor_${problem}`, message])
);
