import { isBilingualDocument, parseDocumentFields } from "./documents.ts";
import type { DocumentKind } from "./documents.ts";
import { receiptKindFor, viasFor } from "./medications.ts";
import { itemComplete, parseItems, renderBody, renderItem } from "./prescription.ts";
import type { PrescriptionItem } from "./prescription.ts";
import { BILINGUAL, formulaLines, toSpanish } from "./formulas.ts";
import { quantityInWords } from "./controlled-rx.ts";
import type { PdfMedication } from "./pdf/document-pdf.ts";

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

/**
 * Quantas vias a receita precisa: decide o item mais exigente, não o
 * primeiro — uma lista que chegasse misturada (cliente antigo, rascunho de
 * antes) sairia em uma via só com um medicamento de controle especial dentro.
 */
export function viasForMedications(items: readonly PrescriptionItem[]): number {
  return items.reduce((vias, item) => Math.max(vias, viasFor(receiptKindFor(item.tarja))), 1);
}

/** A receita leva o Receituário de Controle Especial (duas vias, comprador e fornecedor)? */
export function isControlled(items: readonly PrescriptionItem[]): boolean {
  return viasForMedications(items) > 1;
}

/** No Controle Especial a quantidade sai também por extenso ("30 (trinta) comprimidos"). */
export function withQuantityInWords(items: readonly PrescriptionItem[]): PrescriptionItem[] {
  return items.map((item) => (item.quantity ? { ...item, quantity: quantityInWords(item.quantity) } : item));
}

/**
 * O receituário como o PDF o desenha — a mesma conta nas três rotas (a da
 * clínica, a do portal e a prévia): vias pelo item mais exigente, um bloco
 * por medicamento e, no Controle Especial, a quantidade por extenso.
 */
export function pdfPrescription(
  items: readonly PrescriptionItem[]
): { vias: number; controlled: boolean; medications: PdfMedication[] } | null {
  if (items.length === 0) return null;
  const controlled = isControlled(items);
  return {
    vias: viasForMedications(items),
    controlled,
    medications: (controlled ? withQuantityInWords(items) : [...items]).map((item) => ({
      name: item.name,
      quantity: item.quantity || null,
      posology: item.posology,
      route: item.route || null,
      continuous: item.continuous,
      formula: formulaLines(item.formula),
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
  /** "1ª via — Farmácia (retenção)"; null quando o documento sai numa folha só. */
  viaLabel: string | null;
  /** "Receta médica", na receita bilíngue. */
  titleSuffix: string | null;
  body: string;
  /** Linhas acima da assinatura (a declaração de uso pessoal, nas duas línguas). */
  notes: string[];
  /** Controle Especial: endereços, comprador e fornecedor na folha. */
  controlled: boolean;
}

export function printSheetsFor(doc: { kind: DocumentKind; body: string; fields: string | null }): PrintSheet[] {
  if (doc.kind !== "receituario") return [{ viaLabel: null, titleSuffix: null, body: doc.body, notes: [], controlled: false }];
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
  return labels.map((viaLabel) => ({
    viaLabel,
    titleSuffix: bilingual ? BILINGUAL.titleSuffix : null,
    body,
    notes: bilingual ? [...BILINGUAL.declaration] : [],
    controlled,
  }));
}
