import { isBilingualDocument, parseDocumentFields } from "./documents.ts";
import type { DocumentKind } from "./documents.ts";
import { RECEIPT_KIND_LABEL, viasFor, type ReceiptKind } from "./medications.ts";
import { needsCid, receiptKindOf } from "./anvisa-lists.ts";
import { itemComplete, parseItems, renderBody, renderItem } from "./prescription.ts";
import type { PrescriptionItem } from "./prescription.ts";
import { BILINGUAL, formulaLines, toSpanish } from "./formulas.ts";
import { quantityInWords } from "./controlled-rx.ts";
import type { PdfControlled, PdfMedication } from "./pdf/document-pdf.ts";

/**
 * As folhas que um documento emitido ocupa na impressão do navegador
 * ("Imprimir", "Imprimir todos") — a mesma regra do PDF, para as duas saídas
 * não divergirem: o Receituário de Controle Especial sai em **duas vias**
 * rotuladas (Portaria SVS/MS 344/98: a farmácia retém a primeira, a segunda
 * fica com o paciente), e o receituário bilíngue leva o título, as posologias
 * e a declaração de uso pessoal também em espanhol.
 */

export const VIA_LABELS = ["1ª via — Farmácia (retenção)", "2ª via — Paciente"] as const;

/** A lista guardada no documento (`fields.medicamentos`); [] se não for receituário estruturado. */
export function documentMedications(fieldsJson: string | null | undefined): PrescriptionItem[] {
  return parseItems(parseDocumentFields(fieldsJson)?.fields.medicamentos);
}

const KIND_WEIGHT: Record<ReceiptKind, number> = { simples: 0, retencao: 1, controle_especial: 2, notificacao: 3 };

/**
 * O papel mais exigente da lista, pela lista da ANVISA (anvisa-lists.ts) —
 * decide o item mais exigente, não o primeiro: uma lista que chegasse
 * misturada (cliente antigo, receita de antes da regra) sairia em uma via só
 * com um medicamento de controle especial dentro.
 */
export function strictestKind(items: readonly PrescriptionItem[]): ReceiptKind {
  let kind: ReceiptKind = "simples";
  for (const item of items) {
    const k = receiptKindOf(item);
    if (KIND_WEIGHT[k] > KIND_WEIGHT[kind]) kind = k;
  }
  return kind;
}

/** Quantas vias a receita precisa: retida (antimicrobiano, Controle Especial) sai em duas. */
export function viasForMedications(items: readonly PrescriptionItem[]): number {
  return viasFor(strictestKind(items));
}

/**
 * A folha segue o modelo da Receita de Controle Especial (endereço e CPF do
 * paciente, identificação do emitente, quantidade por extenso, comprador)?
 * Uma receita antiga com item de Notificação também — foi assim que saiu.
 */
export function isControlled(items: readonly PrescriptionItem[]): boolean {
  const kind = strictestKind(items);
  return kind === "controle_especial" || kind === "notificacao";
}

/**
 * O título no alto da folha. "Receita de Controle Especial" tem de vir
 * exatamente assim (RDC 1.000/2025; sem ele a farmácia recusa): vale também
 * ao reimprimir uma receita antiga, que saiu "Receituário de Controle
 * Especial". O simples fica com o título que foi gravado.
 */
export function legalTitle(items: readonly PrescriptionItem[], stored: string): string {
  if (items.length === 0) return stored;
  const kind = strictestKind(items);
  return kind === "controle_especial" || kind === "retencao" ? RECEIPT_KIND_LABEL[kind] : stored;
}

/** Há anabolizante: a folha leva o CPF do prescritor e o CID (Lei 9.965/2000). */
export function hasAnabolic(items: readonly PrescriptionItem[]): boolean {
  return items.some(needsCid);
}

/* ---------- Idade e sexo (RDC 471/2021: a receita de antimicrobiano os pede) ---------- */

/**
 * A idade na data da receita: "34 anos", "1 ano e 3 meses", "8 meses",
 * "12 dias". Criança pequena em meses, porque é por ela que se confere a dose.
 */
export function ageOn(birth: string | null | undefined, on: string): string | null {
  const b = /^(\d{4})-(\d{2})-(\d{2})/.exec(birth ?? "");
  const d = /^(\d{4})-(\d{2})-(\d{2})/.exec(on);
  if (!b || !d) return null;
  const [by, bm, bd] = b.slice(1).map(Number);
  const [dy, dm, dd] = d.slice(1).map(Number);
  let months = (dy - by) * 12 + (dm - bm);
  if (dd < bd) months -= 1;
  if (months < 0) return null;
  const years = Math.floor(months / 12);
  const rest = months % 12;
  if (years >= 2) return `${years} anos`;
  if (years === 1) return rest > 0 ? `1 ano e ${rest} ${rest === 1 ? "mês" : "meses"}` : "1 ano";
  if (months > 0) return `${months} ${months === 1 ? "mês" : "meses"}`;
  const days = Math.round((Date.UTC(dy, dm - 1, dd) - Date.UTC(by, bm - 1, bd)) / 86_400_000);
  return `${days} ${days === 1 ? "dia" : "dias"}`;
}

/** "F" → "Feminino"; "M" → "Masculino"; outro valor como veio. */
export function sexLabel(sex: string | null | undefined): string | null {
  const value = (sex ?? "").trim();
  if (!value) return null;
  if (value.toUpperCase() === "F") return "Feminino";
  if (value.toUpperCase() === "M") return "Masculino";
  return value;
}

/** Idade e sexo como a folha do receituário os mostra ("—" quando o cadastro não tem). */
export function patientIdentity(
  birth: string | null | undefined,
  sex: string | null | undefined,
  issuedAt: string
): { age: string; sex: string } {
  return { age: ageOn(birth, issuedAt) ?? "—", sex: sexLabel(sex) ?? "—" };
}

/** "12345678901" → "123.456.789-01"; outro formato como veio. */
export function formatCpf(cpf: string | null | undefined): string | null {
  const digits = (cpf ?? "").replace(/\D/g, "");
  if (digits.length === 11) return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
  return cpf?.trim() || null;
}

/** O que o pé do Controle Especial recebe, das três rotas do PDF. */
export function pdfControlled(
  rx: { anabolic: boolean },
  people: {
    patientAddress?: string | null;
    patientCity?: string | null;
    clinicAddress?: string | null;
    clinicPhone?: string | null;
    professionalCpf?: string | null;
  }
): PdfControlled {
  return {
    patientAddress: people.patientAddress?.trim() || null,
    patientCity: people.patientCity?.trim() || null,
    emitterAddress: people.clinicAddress?.trim() || null,
    emitterPhone: people.clinicPhone?.trim() || null,
    prescriberCpf: rx.anabolic ? formatCpf(people.professionalCpf) : null,
  };
}

/** No Controle Especial a quantidade sai também por extenso ("30 (trinta) comprimidos"). */
export function withQuantityInWords(items: readonly PrescriptionItem[]): PrescriptionItem[] {
  return items.map((item) => (item.quantity ? { ...item, quantity: quantityInWords(item.quantity) } : item));
}

/**
 * O receituário como o PDF o desenha — a mesma conta nas três rotas (a da
 * clínica, a do portal e a prévia): vias e título pelo item mais exigente, um
 * bloco por medicamento (com o CID, no anabolizante) e, no Controle Especial,
 * a quantidade por extenso.
 */
export function pdfPrescription(
  items: readonly PrescriptionItem[],
  storedTitle = ""
): { vias: number; controlled: boolean; anabolic: boolean; title: string; medications: PdfMedication[] } | null {
  if (items.length === 0) return null;
  const controlled = isControlled(items);
  return {
    vias: viasForMedications(items),
    controlled,
    anabolic: hasAnabolic(items),
    title: legalTitle(items, storedTitle),
    medications: (controlled ? withQuantityInWords(items) : [...items]).map((item) => ({
      name: item.name,
      quantity: item.quantity || null,
      posology: item.posology,
      route: item.route || null,
      continuous: item.continuous,
      formula: formulaLines(item.formula),
      cid: item.cid?.trim() || null,
    })),
  };
}

/** O corpo bilíngue: cada posologia seguida da tradução (a mesma do PDF). */
export function bilingualBody(items: readonly PrescriptionItem[]): string {
  return items
    .filter(itemComplete)
    .map((item, i) => {
      const detail = [item.posology.trim(), item.route, item.continuous ? "Uso contínuo" : ""].filter(Boolean).join(". ");
      const sentence = detail.endsWith(".") ? detail : `${detail}.`;
      return `${renderItem(item, i)}\n   ${toSpanish(sentence)}`;
    })
    .join("\n\n");
}

export interface PrintSheet {
  /** O título da folha (`legalTitle`: o Controle Especial com o nome exato da lei). */
  title: string;
  /** "1ª via — Farmácia (retenção)"; null quando o documento sai numa folha só. */
  viaLabel: string | null;
  /** "Receta médica", na receita bilíngue. */
  titleSuffix: string | null;
  body: string;
  /** Linhas acima da assinatura (a declaração de uso pessoal, nas duas línguas). */
  notes: string[];
  /** Controle Especial: endereço e CPF do paciente, emitente e comprador na folha. */
  controlled: boolean;
  /** Anabolizante: o CPF do prescritor na identificação do emitente. */
  anabolic: boolean;
  /** Receituário: idade e sexo saem no paciente. */
  prescription: boolean;
}

export function printSheetsFor(doc: { kind: DocumentKind; title: string; body: string; fields: string | null }): PrintSheet[] {
  if (doc.kind !== "receituario") {
    return [
      { title: doc.title, viaLabel: null, titleSuffix: null, body: doc.body, notes: [], controlled: false, anabolic: false, prescription: false },
    ];
  }
  const stored = documentMedications(doc.fields);
  const bilingual = isBilingualDocument(doc.fields);
  const controlled = stored.length > 0 && isControlled(stored);
  // No Controle Especial o texto é refeito da lista com a quantidade por extenso (vale também
  // para as receitas emitidas antes desta regra).
  const items = controlled ? withQuantityInWords(stored) : stored;
  const body =
    bilingual && items.length > 0 ? bilingualBody(items) : controlled ? renderBody(items) || doc.body : doc.body;
  const vias = items.length > 0 ? viasForMedications(items) : 1;
  const labels: (string | null)[] = vias > 1 ? VIA_LABELS.slice(0, vias) : [null];
  const title = legalTitle(stored, doc.title);
  const anabolic = hasAnabolic(stored);
  return labels.map((viaLabel) => ({
    title,
    viaLabel,
    titleSuffix: bilingual ? BILINGUAL.titleSuffix : null,
    body,
    notes: bilingual ? [...BILINGUAL.declaration] : [],
    controlled,
    anabolic,
    prescription: true,
  }));
}
