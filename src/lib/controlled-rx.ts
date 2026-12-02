import { numeroPorExtenso } from "./extenso.ts";

/**
 * O que a Receita de Controle Especial pede além da receita simples (modelo
 * da RDC 1.000/2025, versão de 13/03/2026, que substituiu o Anexo XVII da
 * Portaria SVS/MS 344/98): o título exato "Receita de Controle Especial";
 * nome, endereço completo e CPF (ou passaporte) do paciente; nome, registro
 * no conselho com UF e endereço do emitente; a quantidade também por extenso
 * — o que impede trocar "1" por "4" à caneta — e, no pé de cada via, a
 * identificação do comprador, de impressão opcional (a farmácia pode
 * carimbar no verso). Os dados do produto dispensado e do estabelecimento vão
 * no verso, pela farmácia: não saem na frente.
 *
 * O que o cadastro não tem sai como linha em branco, para escrever à mão.
 */

/** Rótulos do bloco do comprador, na ordem do modelo oficial (CPF, não RG). */
export const BUYER_FIELDS = [["Nome completo"], ["CPF ou passaporte", "Telefone"], ["Endereço completo"], ["Cidade", "UF"]] as const;

/** Substantivos femininos comuns na quantidade ("uma caixa", "duas ampolas"); o resto é masculino. */
const FEMININE = new Set([
  "caixa",
  "ampola",
  "capsula",
  "gota",
  "dragea",
  "bisnaga",
  "unidade",
  "seringa",
  "pastilha",
  "bolsa",
  "cartela",
  "caneta",
  "lata",
  "embalagem",
  "agulha",
  "fita",
  "tira",
  "lanceta",
  "bomba",
  "colher",
]);

function stem(word: string): string {
  const plain = word
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
  if (plain.endsWith("ns")) return `${plain.slice(0, -2)}m`; // embalagens → embalagem
  return plain.endsWith("s") ? plain.slice(0, -1) : plain;
}

/**
 * "30 comprimidos" → "30 (trinta) comprimidos"; "1 caixa" → "1 (uma) caixa";
 * "2 frascos de 100 mL" → "2 (dois) frascos de 100 mL". Só o primeiro número,
 * que é a quantidade a dispensar. Sem número no começo, ou já com o extenso,
 * volta como veio.
 */
export function quantityInWords(quantity: string): string {
  const match = quantity.match(/^\s*(\d{1,6})(?![\d.,]\d)(?=\s|$)\s*([\s\S]*)$/);
  if (!match) return quantity;
  const [, digits, rest] = match;
  if (rest.trim().startsWith("(")) return quantity;
  const noun = rest.match(/^[\p{L}-]+/u)?.[0] ?? "";
  const words = numeroPorExtenso(Number(digits), FEMININE.has(stem(noun.split("-")[0])) ? "f" : "m");
  if (!words) return quantity;
  return `${digits} (${words})${rest.trim() ? ` ${rest.trim()}` : ""}`;
}
