import { searchKey } from "./normalize.ts";
import { receiptKindFor, type ReceiptKind, type Tarja } from "./medications.ts";
import { formOfItem, type DosageForm } from "./dosage-form.ts";

/**
 * Em que papel o medicamento sai — pela **lista da ANVISA**, não só pela tarja.
 *
 * A tarja vem da CMED (lista de preços), e ela não distingue o que a lei
 * distingue: "vermelha com retenção" vale tanto para a amoxicilina (RDC
 * 471/2021: receita comum em duas vias, retida) quanto para a sertralina
 * (Portaria 344/98, lista C1: Receita de Controle Especial) e para a
 * isotretinoína (lista C2: Notificação de Receita de Retinoides, talão
 * numerado). Imprimir isotretinoína num Controle Especial, ou amoxicilina e
 * sertralina no mesmo papel, é receita recusada no balcão.
 *
 * Por isso a classificação olha o princípio ativo nas listas que mudam o papel
 * (abaixo) e só depois a tarja. O nome do item é o princípio ativo (é o que a
 * busca põe na folha); as marcas mais comuns dos casos críticos também são
 * reconhecidas, para o item digitado à mão.
 *
 * Fontes: Portaria SVS/MS 344/1998 (listas C2, C3, C5) e RDC 1.000/2025
 * (modelos vigentes); RDC 471/2021 (antimicrobianos) e a extensão aos
 * agonistas de GLP-1 (retenção). Conferir com a ANVISA quando as listas
 * mudarem — a regra mora só aqui.
 */

export type SpecialRule = "retinoide" | "talidomida" | "anabolizante" | "antimicrobiano" | "glp1";

/** Lista C2 — retinoides de uso sistêmico: Notificação de Receita Especial (branca, numerada). */
const RETINOIDES = ["isotretinoina", "acitretina", "tretinoina", "alitretinoina", "bexaroteno"];
/** Lista C3 — talidomida: Notificação de Receita de Talidomida, só em programa público. */
const TALIDOMIDA = ["talidomida"];
/**
 * Lista C5 — anabolizantes: Receita de Controle Especial e, pela Lei 9.965/2000,
 * CID da doença, CPF, endereço e telefone do prescritor.
 */
const ANABOLIZANTES = [
  "testosterona",
  "nandrolona",
  "oxandrolona",
  "estanozolol",
  "metandrostenolona",
  "metandienona",
  "oximetolona",
  "mesterolona",
  "trembolona",
  "boldenona",
  "drostanolona",
  "metenolona",
  "fluoximesterona",
  "androstanolona",
  "di hidrotestosterona",
  "dihidrotestosterona",
];
/** Agonistas de GLP-1: retenção da receita, como os antimicrobianos. */
const GLP1 = ["semaglutida", "liraglutida", "dulaglutida", "tirzepatida", "exenatida", "lixisenatida"];
/**
 * Antimicrobianos (RDC 471/2021) pelos radicais e nomes. Só decidem o papel
 * quando a tarja já pede retenção (ou não veio): nenhum anti-infeccioso está
 * na Portaria 344, então "retenção" num deles é sempre a da RDC 471.
 */
const ANTIMICROBIANO_RADICAIS = [
  /cilina\b/, // amoxicilina, ampicilina, penicilina, oxacilina…
  /\bcef/, // cefalexina, ceftriaxona, cefuroxima…
  /micina\b/, // azitromicina, claritromicina, clindamicina, gentamicina…
  /floxacino\b/,
  /ciclina\b/, // doxiciclina, minociclina, tetraciclina
  /penem\b/,
  // Não "sulfa" solto: pegaria o sulfato ferroso.
  /sulfametoxazol/,
  /sulfadiazina/,
  /trimetoprima/,
  /nitrofurantoina/,
  /fosfomicina/,
  /metronidazol/,
  /secnidazol/,
  /tinidazol/,
  /linezolida/,
  /teicoplanina/,
  /aztreonam/,
  /cloranfenicol/,
  /rifampicina/,
  /isoniazida/,
  /pirazinamida/,
  /etambutol/,
  /polimixina/,
  /colistina/,
  /fluconazol/,
  /itraconazol/,
  /voriconazol/,
  /posaconazol/,
  /terbinafina/,
  /griseofulvina/,
  /aciclovir/,
  /oseltamivir/,
];

/** Marcas dos casos que mudam o papel, para o item escrito à mão. */
const BRANDS: Record<string, string> = {
  roacutan: "isotretinoina",
  isotrex: "isotretinoina",
  neotigason: "acitretina",
  durateston: "testosterona",
  deposteron: "testosterona",
  nebido: "testosterona",
  androgel: "testosterona",
  "deca durabolin": "nandrolona",
  ozempic: "semaglutida",
  wegovy: "semaglutida",
  rybelsus: "semaglutida",
  saxenda: "liraglutida",
  victoza: "liraglutida",
  mounjaro: "tirzepatida",
  trulicity: "dulaglutida",
};

const has = (key: string, words: readonly string[]) => words.some((word) => new RegExp(`\\b${word}\\b`).test(key));

/** A regra especial do princípio ativo do item, se houver. */
export function specialRule(name: string): SpecialRule | null {
  let key = searchKey(name);
  for (const [brand, substance] of Object.entries(BRANDS)) {
    if (new RegExp(`\\b${brand}\\b`).test(key)) key = `${key} ${substance}`;
  }
  if (has(key, TALIDOMIDA)) return "talidomida";
  if (has(key, RETINOIDES)) return "retinoide";
  if (has(key, ANABOLIZANTES)) return "anabolizante";
  if (has(key, GLP1)) return "glp1";
  if (ANTIMICROBIANO_RADICAIS.some((re) => re.test(key))) return "antimicrobiano";
  return null;
}

const TOPICAL_FORMS: ReadonlySet<DosageForm> = new Set(["topico", "colirio", "nasal", "ovulo"]);
const TOPICAL_ROUTES = new Set(["Via tópica", "Via oftálmica", "Via auricular", "Via nasal", "Via vaginal"]);

/** Creme, gel, colírio, óvulo…: o uso local fica fora das listas que pedem talão (a tretinoína em creme é receita comum). */
function isTopical(item: ClassifiedItem): boolean {
  const form = formOfItem({ form: item.form ?? null, name: item.name, quantity: item.quantity ?? "", posology: item.posology ?? "" });
  return (form !== null && TOPICAL_FORMS.has(form)) || TOPICAL_ROUTES.has(item.route ?? "");
}

export interface ClassifiedItem {
  name: string;
  tarja: Tarja;
  route?: string;
  form?: DosageForm | null;
  quantity?: string;
  posology?: string;
}

/**
 * O papel de um item:
 *
 * - **notificacao** — tarja preta (listas A e B), retinoide sistêmico (C2) e
 *   talidomida (C3): talão numerado, não sai deste sistema;
 * - **controle_especial** — Receita de Controle Especial (C1, C5 e adendos);
 * - **retencao** — receita comum em duas vias, retida (antimicrobianos, GLP-1);
 * - **simples** — o resto.
 */
export function receiptKindOf(item: ClassifiedItem): ReceiptKind {
  const base = receiptKindFor(item.tarja);
  if (base === "notificacao") return "notificacao";
  const rule = specialRule(item.name);
  if (rule === "talidomida") return "notificacao";
  // Retinoide e anabolizante de uso local seguem a tarja (tretinoína creme é receita comum).
  const restricted = item.tarja === "vermelha_retida" || item.tarja === "desconhecida";
  if (rule === "retinoide" && restricted && !isTopical(item)) return "notificacao";
  if (rule === "anabolizante" && restricted && !isTopical(item)) return "controle_especial";
  if ((rule === "antimicrobiano" || rule === "glp1") && restricted && !isTopical(item)) return "retencao";
  return base;
}

/** O item precisa do CID na receita (anabolizante, Lei 9.965/2000)? */
export function needsCid(item: ClassifiedItem): boolean {
  return specialRule(item.name) === "anabolizante" && receiptKindOf(item) === "controle_especial";
}

/** Por que um item de Notificação não sai aqui — o texto diz que talão pedir. */
export function notificationFor(item: ClassifiedItem): string {
  const rule = specialRule(item.name);
  if (rule === "retinoide") return "Notificação de Receita Especial para Retinoides (talão numerado, branco)";
  if (rule === "talidomida") return "Notificação de Receita de Talidomida (programa público)";
  return "Notificação de Receita A ou B (talão numerado da vigilância sanitária)";
}

/** Receita de Controle Especial: no máximo 3 substâncias por papel (Portaria 344/98). */
export const MAX_CONTROLLED_PER_SHEET = 3;

/** O aviso ao lado do medicamento na busca e na lista: o que muda no papel por causa dele. */
export function itemWarning(item: ClassifiedItem): string | null {
  const kind = receiptKindOf(item);
  if (kind === "notificacao") return `Exige ${notificationFor(item)} — não pode sair neste receituário.`;
  if (needsCid(item)) return "Anabolizante: a Receita de Controle Especial leva o CID da doença e o CPF do prescritor (Lei 9.965/2000).";
  if (kind === "retencao") return "Receita retida em duas vias, válida por 10 dias; sai em papel separado.";
  if (item.tarja === "desconhecida") return "Tarja não informada pela ANVISA: confira o receituário exigido antes de imprimir.";
  return null;
}
