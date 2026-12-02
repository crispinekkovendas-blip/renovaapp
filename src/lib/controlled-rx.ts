import { numeroPorExtenso } from "./extenso.ts";

/**
 * O que o Receituário de Controle Especial pede além da receita simples
 * (modelo do Anexo XVII da Portaria SVS/MS 344/98): endereço do paciente,
 * endereço e telefone do emitente, a quantidade também por extenso — o que
 * impede trocar "1" por "4" à caneta — e, no pé de cada via, a
 * identificação do comprador e do fornecedor, que a farmácia preenche.
 *
 * O cadastro do paciente não tem endereço (só cidade): a linha sai em branco
 * para escrever à mão, como os balcões já aceitam. Esta saída ainda precisa
 * do olhar do farmacêutico ou do médico da clínica.
 */

/** Rótulos do bloco do pé de cada via, na ordem do modelo. */
export const BUYER_FIELDS = [["Nome"], ["RG", "Órgão emissor"], ["Endereço"], ["Cidade", "UF", "Telefone"]] as const;
export const SUPPLIER_FIELDS = ["Assinatura do farmacêutico", "Data"] as const;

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
