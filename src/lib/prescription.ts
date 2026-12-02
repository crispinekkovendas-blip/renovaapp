import { type Tarja, type ReceiptKind, groupByReceiptKind, viasFor, RECEIPT_KIND_LABEL, allergyHits } from "./medications.ts";
import { MAX_CONTROLLED_PER_SHEET, needsCid, notificationFor, receiptKindOf } from "./anvisa-lists.ts";
import { isDosageForm, type DosageForm } from "./dosage-form.ts";
import { cleanFormula, formulaLines, formulaSubstances, type Formula } from "./formulas.ts";

/**
 * O receituário: a lista de medicamentos de uma prescrição, e as regras para
 * transformá-la nos documentos que a lei exige.
 *
 * O que distingue o receituário dos outros documentos do Shinmed é que ele não
 * é um texto — é uma **lista estruturada**. O texto impresso é derivado dela,
 * nunca o contrário, senão não dá para separar por tarja, avisar de alergia
 * nem reaproveitar a prescrição numa renovação.
 *
 * A separação por documento não é organização: é exigência legal. Dipirona e
 * amoxicilina numa mesma consulta são **dois papéis** — receituário simples e
 * Receituário de Controle Especial em duas vias (Portaria SVS/MS 344/98).
 */

/** Vias de administração, na ordem de uso. */
export const ROUTES = [
  "Via oral",
  "Via tópica",
  "Via intramuscular",
  "Via intravenosa",
  "Via subcutânea",
  "Via inalatória",
  "Via nasal",
  "Via oftálmica",
  "Via auricular",
  "Via retal",
  "Via vaginal",
] as const;

export type Route = (typeof ROUTES)[number];

export interface PrescriptionItem {
  /** Como sai na receita: substância (ou marca) já com a concentração. */
  name: string;
  /** Guardada à parte para a renovação e para a busca; pode ser null. */
  concentration: string | null;
  tarja: Tarja;
  /** O que a farmácia dispensa: "1 caixa", "30 comprimidos", "1 frasco". */
  quantity: string;
  /** Como tomar: "Tomar 1 comprimido de 8 em 8 horas por 7 dias". */
  posology: string;
  route: Route | "";
  /** Uso contínuo: a receita não "vence" para o paciente que depende dela. */
  continuous: boolean;
  /** Forma farmacêutica da apresentação escolhida na busca (frases e quantidade na unidade certa). */
  form?: DosageForm | null;
  /** Fórmula manipulada: a composição que sai abaixo do nome (formulas.ts). */
  formula?: Formula | null;
  /**
   * Nomes comerciais do que saiu da busca ("Novalgina", "Anador"…), para o
   * médico reconhecer na lista. Só tela: a folha sai com o princípio ativo.
   */
  brands?: string[];
  /** CID-10 da doença: obrigatório na receita de anabolizante (Lei 9.965/2000). */
  cid?: string;
}

export const MAX_PRESCRIPTION_ITEMS = 30;

export function emptyItem(): PrescriptionItem {
  return { name: "", concentration: null, tarja: "desconhecida", quantity: "", posology: "", route: "Via oral", continuous: false };
}

/**
 * A dose ficou em branco: as frases prontas trazem "___" no lugar do número
 * quando a quantidade não foi dada (`applyPhrase`, posology.ts). Até 30/11/2026
 * isso contava como posologia escrita, e a receita saía com "Tomar ___ gotas".
 */
export function hasBlankDose(posology: string): boolean {
  return /_{3,}/.test(posology);
}

/** O papel do item, pela lista da ANVISA (anvisa-lists.ts). */
export function kindOf(item: PrescriptionItem): ReceiptKind {
  return receiptKindOf(item);
}

/**
 * Receita retida (Controle Especial, antimicrobiano, GLP-1) pede a quantidade
 * a dispensar: é o que a farmácia retém e confere. Na receita simples ela
 * ajuda, mas não falta.
 */
export function needsQuantity(item: PrescriptionItem): boolean {
  const kind = kindOf(item);
  return kind === "controle_especial" || kind === "retencao";
}

/**
 * Item que existe na receita: tem nome e posologia. É a regra de tudo o que
 * lê receitas **já emitidas** (impressão, histórico, renovações, os mais
 * receitados) — uma receita antiga não perde item por causa de regra nova.
 */
export function itemComplete(item: PrescriptionItem): boolean {
  return item.name.trim() !== "" && item.posology.trim() !== "";
}

/**
 * Item pronto para **sair numa receita nova**: além de nome e posologia, a
 * dose escrita (sem "___") e, no Controle Especial, a quantidade. É o que
 * libera o "Pronto" do medicamento, o "Continuar" da receita e a emissão no
 * servidor.
 */
export function itemReady(item: PrescriptionItem): boolean {
  return whatIsMissing(item).length === 0;
}

export type MissingPart = "medicamento" | "posologia" | "dose" | "quantidade" | "cid";

export function whatIsMissing(item: PrescriptionItem): MissingPart[] {
  const missing: MissingPart[] = [];
  if (!item.name.trim()) missing.push("medicamento");
  if (!item.posology.trim()) missing.push("posologia");
  else if (hasBlankDose(item.posology)) missing.push("dose");
  if (needsQuantity(item) && !item.quantity.trim()) missing.push("quantidade");
  if (needsCid(item) && !item.cid?.trim()) missing.push("cid");
  return missing;
}

const MISSING_TEXT: Record<MissingPart, string> = {
  medicamento: "falta o medicamento",
  posologia: "sem posologia",
  dose: "dose em branco (___)",
  quantidade: "falta a quantidade (receita retida)",
  cid: "falta o CID (anabolizante)",
};

/** "sem posologia", "dose em branco (___)"… — o que a tela mostra no item que não sai. */
export function missingText(item: PrescriptionItem): string {
  return whatIsMissing(item).map((part) => MISSING_TEXT[part]).join(" · ");
}

/**
 * O que o servidor confere num receituário antes de gravar — a mesma regra
 * da tela, porque o que chega pode ser de um cliente antigo, de um rascunho
 * ou de um protocolo de antes: item incompleto, tarja preta (Notificação de
 * Receita não sai aqui) ou dois tipos de receita no mesmo papel.
 */
export function prescriptionProblem(
  items: readonly PrescriptionItem[]
): "incompleta" | "notificacao" | "misturada" | "excesso" | null {
  if (items.some((item) => !itemReady(item))) return "incompleta";
  const kinds = items.map(kindOf);
  if (kinds.includes("notificacao")) return "notificacao";
  if (new Set(kinds).size > 1) return "misturada";
  if (kinds[0] === "controle_especial" && items.length > MAX_CONTROLLED_PER_SHEET) return "excesso";
  return null;
}

/* ---------- Serialização (vai em `fields.medicamentos`) ---------- */

/**
 * A lista viaja como JSON num campo do documento — mesmo caminho dos
 * protocolos. Entrada corrompida devolve [] em vez de derrubar o compositor:
 * perder a lista é ruim, perder a tela inteira é pior.
 */
export function serializeItems(items: readonly PrescriptionItem[]): string {
  return JSON.stringify(items.slice(0, MAX_PRESCRIPTION_ITEMS));
}

const ROUTE_SET = new Set<string>(ROUTES);

export function parseItems(raw: string | null | undefined): PrescriptionItem[] {
  if (!raw) return [];
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];

  return data.slice(0, MAX_PRESCRIPTION_ITEMS).flatMap((row): PrescriptionItem[] => {
    if (!row || typeof row !== "object") return [];
    const r = row as Record<string, unknown>;
    const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
    const name = text(r.name);
    if (!name) return [];
    const route = text(r.route);
    return [
      {
        name,
        concentration: text(r.concentration) || null,
        tarja: isTarja(r.tarja) ? r.tarja : "desconhecida",
        quantity: text(r.quantity),
        posology: text(r.posology),
        route: ROUTE_SET.has(route) ? (route as Route) : "",
        continuous: r.continuous === true || r.continuous === "1",
        ...(isDosageForm(r.form) ? { form: r.form } : {}),
        ...(cleanFormula(r.formula) ? { formula: cleanFormula(r.formula) } : {}),
        ...(cleanBrands(r.brands).length ? { brands: cleanBrands(r.brands) } : {}),
        ...(cleanCid(r.cid) ? { cid: cleanCid(r.cid) } : {}),
      },
    ];
  });
}

/** "e29.1 " → "E29.1"; texto curto, vem do navegador. */
export function cleanCid(value: unknown): string {
  return typeof value === "string" ? value.replace(/\s+/g, "").toUpperCase().slice(0, 8) : "";
}

/** Até 12 nomes, texto curto — vem do navegador, então é conferido. */
export function cleanBrands(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const name of value) {
    if (typeof name !== "string") continue;
    const clean = name.replace(/\s+/g, " ").trim().slice(0, 40);
    if (clean && !out.includes(clean)) out.push(clean);
    if (out.length === 12) break;
  }
  return out;
}

function isTarja(value: unknown): value is Tarja {
  return (
    value === "livre" ||
    value === "vermelha" ||
    value === "vermelha_retida" ||
    value === "preta" ||
    value === "desconhecida"
  );
}

/* ---------- Impressão ---------- */

/**
 * Uma linha de receita, como o farmacêutico espera ler:
 *
 * ```
 * 1) Dipirona 500 mg .......................... 1 caixa
 *    Tomar 1 comprimido de 6/6h se dor. Via oral. Uso contínuo.
 * ```
 *
 * A quantidade fica na mesma linha do nome porque é o que a farmácia
 * confere primeiro; a posologia embaixo, porque é o que o paciente lê.
 */
export function renderItem(item: PrescriptionItem, index: number): string {
  const head = item.quantity.trim() ? `${item.name} — ${item.quantity.trim()}` : item.name;
  const details = [item.posology.trim(), item.route, item.continuous ? "Uso contínuo" : ""]
    .filter(Boolean)
    .join(". ");
  const composition = formulaLines(item.formula).map((line) => `   ${line}\n`).join("");
  // Anabolizante: o CID vai na receita (Lei 9.965/2000).
  const cid = item.cid?.trim() ? `\n   CID-10: ${item.cid.trim()}` : "";
  return `${index + 1}) ${head}\n${composition}   ${details}${details.endsWith(".") ? "" : "."}${cid}`;
}

/** O corpo de um receituário. Sem itens, string vazia — quem chama decide. */
export function renderBody(items: readonly PrescriptionItem[]): string {
  return items.filter(itemComplete).map(renderItem).join("\n\n");
}

/* ---------- Separação legal ---------- */

export interface PrescriptionDocument {
  kind: ReceiptKind;
  label: string;
  /** Quantas vias o papel precisa ter. */
  vias: number;
  items: PrescriptionItem[];
  body: string;
}

/**
 * Divide a prescrição nos documentos que a lei exige. Uma consulta com
 * dipirona e amoxicilina sai em dois papéis, não num só.
 *
 * A Notificação de Receita (tarja preta) aparece aqui como um grupo para que a
 * interface possa **avisar**, não para ser impressa: o formulário é numerado e
 * fornecido pela vigilância sanitária. Ver `blockedItems`.
 */
export function splitIntoDocuments(items: readonly PrescriptionItem[]): PrescriptionDocument[] {
  const usable = items.filter(itemComplete);
  return groupByReceiptKind(usable, kindOf).flatMap((group) =>
    // Receita de Controle Especial: no máximo 3 substâncias por papel; a quarta abre outro.
    chunk(group.items, group.kind === "controle_especial" ? MAX_CONTROLLED_PER_SHEET : group.items.length).map((part) => ({
      kind: group.kind,
      label: RECEIPT_KIND_LABEL[group.kind],
      vias: viasFor(group.kind),
      items: part,
      body: renderBody(part),
    }))
  );
}

function chunk<T>(list: T[], size: number): T[][] {
  const step = Math.max(1, size);
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += step) out.push(list.slice(i, i + step));
  return out;
}

/**
 * Os itens que o sistema **não pode** imprimir: tarja preta exige Notificação
 * de Receita, formulário numerado que não se gera em impressora comum.
 */
export function blockedItems(items: readonly PrescriptionItem[]): PrescriptionItem[] {
  return items.filter(itemComplete).filter((item) => kindOf(item) === "notificacao");
}

/** Os documentos que serão realmente emitidos (sem a Notificação de Receita). */
export function printableDocuments(items: readonly PrescriptionItem[]): PrescriptionDocument[] {
  return splitIntoDocuments(items).filter((doc) => doc.kind !== "notificacao");
}

/* ---------- Segurança ---------- */

export interface PrescriptionWarning {
  item: string;
  kind: "alergia" | "duplicado" | "bloqueado";
  message: string;
}

/**
 * O que a tela precisa mostrar antes de o médico assinar. Três checagens, cada
 * uma por um motivo concreto:
 *
 * - **alergia**: o cadastro já tem a alergia; não avisar seria ter a
 *   informação e guardá-la;
 * - **duplicado**: o mesmo princípio ativo duas vezes na mesma receita é o
 *   erro de dose mais comum quando se prescreve por marca e por genérico;
 * - **bloqueado**: tarja preta não sai neste papel.
 *
 * Tudo é aviso, nunca bloqueio: quem decide é quem assina.
 */
export function prescriptionWarnings(
  items: readonly PrescriptionItem[],
  allergies: string | null | undefined
): PrescriptionWarning[] {
  const usable = items.filter(itemComplete);
  const warnings: PrescriptionWarning[] = [];

  for (const item of usable) {
    // Fórmula: o alerta olha cada componente, não só o nome que o médico deu.
    const hits = [...new Set([item.name, ...formulaSubstances(item.formula)].flatMap((name) => allergyHits(name, allergies)))];
    if (hits.length > 0) {
      warnings.push({
        item: item.name,
        kind: "alergia",
        message: `${item.name} — o cadastro registra alergia a ${hits.join(", ")}.`,
      });
    }
  }

  const seen = new Map<string, number>();
  for (const item of usable) {
    const key = item.name.toLowerCase().trim();
    seen.set(key, (seen.get(key) ?? 0) + 1);
  }
  for (const [key, count] of seen) {
    if (count > 1) {
      const name = usable.find((i) => i.name.toLowerCase().trim() === key)!.name;
      warnings.push({ item: name, kind: "duplicado", message: `${name} aparece ${count} vezes nesta receita.` });
    }
  }

  for (const item of blockedItems(items)) {
    warnings.push({
      item: item.name,
      kind: "bloqueado",
      message: `${item.name} exige ${notificationFor(item)} e não pode sair neste receituário.`,
    });
  }

  return warnings;
}
