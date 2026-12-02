import { PDFDocument, degrees, rgb, setCharacterSpacing, type PDFFont, type PDFPage, type PDFImage } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import QRCode from "qrcode";
import { wrapText, linesThatFit } from "./layout.ts";
import { pdflibAddPlaceholder } from "@signpdf/placeholder-pdf-lib";
import { SUBFILTER_ETSI_CADES_DETACHED } from "@signpdf/utils";
import { SIGNATURE_LENGTH } from "./sign.ts";
import { REGULAR_TTF_BASE64 } from "./fonts/regular.ts";
import { BOLD_TTF_BASE64 } from "./fonts/bold.ts";
import { BILINGUAL, toSpanish } from "../formulas.ts";
import { BUYER_FIELDS } from "../controlled-rx.ts";
import { DEFAULT_SHEET_STYLE, LEGACY_SHEET_STYLE, RULE_HEIGHT, SCALE_FACTOR, hexToRgb01, tint, type SheetStyle } from "../sheet-style.ts";

/**
 * A folha dos documentos em PDF.
 *
 * Existe por dois motivos, nessa ordem:
 *
 * 1. **Assinatura ICP-Brasil.** PAdES assina bytes de um PDF; não há como
 *    assinar uma página que só existe quando o Chrome a imprime.
 * 2. É o que o paciente guarda e a farmácia abre — e, no receituário, o que um
 *    farmacêutico lê com pressa. Por isso o desenho não é enfeite: cada
 *    medicamento em bloco próprio existe para dois remédios não se
 *    confundirem numa lista corrida.
 *
 * A aparência segue o modelo da folha (`SheetStyle`, sheet-style.ts): cor,
 * logotipo, alinhamento, letra, blocos ou lista. O conteúdo exigido não muda
 * com o modelo.
 *
 * A fonte é a **Plus Jakarta Sans**, a mesma da tela, embutida (ver `fonts/`).
 * Com fonte própria o PDF deixa de depender do WinAnsi do Helvetica, e acento,
 * travessão e "·" saem como foram escritos.
 */

const A4 = { width: 595.28, height: 841.89 };
const M = 48;
const W = A4.width - M * 2;

const TINTA = rgb(0.17, 0.15, 0.2);
const CINZA = rgb(0.45, 0.42, 0.5);
const LINHA = rgb(0.88, 0.86, 0.92);
const REVOGADO = rgb(0.75, 0.1, 0.1);
const BRANCO = rgb(1, 1, 1);

type Color = ReturnType<typeof rgb>;

/** As cores e medidas que dependem do modelo da folha. */
interface Look {
  style: SheetStyle;
  /** Nome da clínica, régua, texto do selo. */
  accent: Color;
  /** Número e barra dos medicamentos. */
  accentSoft: Color;
  /** Fundo do painel do paciente. */
  panel: Color;
  /** Fundo do selo da via. */
  seal: Color;
  /** Multiplicador da letra do corpo e dos medicamentos. */
  k: number;
  logo: PDFImage | null;
}

function lookFor(style: SheetStyle, logo: PDFImage | null): Look {
  const c = (hex: string) => rgb(...hexToRgb01(hex));
  // O roxo de antes do redesign tem os tons de sempre (lilás, lavanda, selo
  // rosa): documentos antigos saem idênticos. Outra cor ganha tons derivados dela.
  const renova = style.accent === LEGACY_SHEET_STYLE.accent;
  return {
    style,
    accent: c(style.accent),
    accentSoft: renova ? rgb(0.42, 0.24, 0.71) : c(tint(style.accent, 0.22)),
    panel: renova ? rgb(0.972, 0.957, 0.985) : c(tint(style.accent, 0.955)),
    seal: renova ? rgb(1, 0.84, 0.86) : c(tint(style.accent, 0.84)),
    k: SCALE_FACTOR[style.scale],
    logo,
  };
}

export interface PdfClinic {
  name: string;
  /** "Endereço · Telefone · CNPJ", já montada (espelha `ClinicHeader`). */
  line?: string | null;
  cnes?: string | null;
}

export interface PdfPatient {
  name: string;
  cpf?: string | null;
  /**
   * Receituário: idade (na data da receita) e sexo, numa segunda linha do
   * painel — a receita de antimicrobiano os exige (RDC 471/2021). Ausentes,
   * o painel fica como nos outros documentos.
   */
  age?: string | null;
  sex?: string | null;
}

export interface PdfProfessional {
  name: string;
  council: string;
  specialty?: string | null;
  rqe?: string | null;
  /** Assinatura digitalizada (data URL PNG/JPEG), impressa acima da linha. */
  signatureImage?: string | null;
}

/** Um medicamento do receituário, para sair em bloco em vez de linha corrida. */
export interface PdfMedication {
  name: string;
  quantity?: string | null;
  posology: string;
  route?: string | null;
  continuous?: boolean;
  /** Fórmula manipulada: as linhas da composição (`formulaLines`). */
  formula?: readonly string[];
  /** Anabolizante: o CID-10 da doença (Lei 9.965/2000). */
  cid?: string | null;
}

/** O que a Receita de Controle Especial leva além da receita simples (ver `controlled`). */
export interface PdfControlled {
  /** Endereço completo do cadastro (migração 2026-12-01); sem ele, linha em branco. */
  patientAddress?: string | null;
  patientCity?: string | null;
  emitterAddress?: string | null;
  emitterPhone?: string | null;
  /** Anabolizante: CPF do prescritor na identificação do emitente (Lei 9.965/2000). */
  prescriberCpf?: string | null;
}

export interface PdfDocumentInput {
  title: string;
  /** Texto pronto. Ignorado quando `medications` vem preenchido. */
  body: string;
  /** dd/mm/aaaa. */
  date: string;
  code: string;
  validateUrl: string;
  clinic: PdfClinic;
  patient: PdfPatient;
  professional: PdfProfessional;
  /** Receituário: a lista estruturada, que rende blocos em vez de texto. */
  medications?: readonly PdfMedication[];
  /**
   * Quantas vias imprimir. O Receituário de Controle Especial exige duas
   * (Portaria SVS/MS 344/98): a farmácia retém uma.
   */
  vias?: number;
  viaLabels?: readonly string[];
  /**
   * Receita bilíngue (para comprar fora do país): rótulos em português e
   * espanhol, a posologia também em espanhol e a declaração de uso pessoal.
   */
  bilingual?: boolean;
  /** Modelo da folha (aparência); sem ele, o padrão Shinmed. */
  style?: SheetStyle | null;
  /** Logotipo do modelo (data URL PNG/JPEG), já lido de `settings`. */
  logoImage?: string | null;
  /**
   * Receita de Controle Especial (modelo da RDC 1.000/2025): CPF ou
   * passaporte e endereço completo do paciente, a identificação do emitente
   * logo abaixo e, no pé de cada via, a identificação do comprador. O que o
   * cadastro não tem sai como linha em branco.
   */
  controlled?: PdfControlled | null;
  /**
   * Documento revogado: "REVOGADO" na diagonal e uma faixa no alto de toda
   * página. Antes o PDF de um documento revogado saía limpo, igual a um
   * válido, e podia ser mandado ao paciente ou à farmácia.
   */
  revoked?: { date: string; reason?: string | null } | null;
  /**
   * Reserva o espaço da assinatura ICP-Brasil (PAdES). Só no documento que vai
   * ser assinado: num PDF de imprimir, o campo vazio aparece como "assinatura
   * inválida" em alguns leitores.
   */
  signaturePlaceholder?: { reason: string; name: string; location?: string; contactInfo?: string };
}

interface Fonts {
  reg: PDFFont;
  bold: PDFFont;
}

/**
 * A fonte embutida cobre latim estendido, mas não tudo. Um glifo ausente faz o
 * pdf-lib lançar no meio da geração, então o que não existe vira equivalente
 * antes de chegar lá — melhor um hífen do que um documento que não sai.
 */
function safe(text: string): string {
  return (text ?? "")
    .replace(/‑/g, "-")
    .replace(/[−‒―]/g, "-")
    .replace(/ /g, " ")
    .replace(/[​-‏﻿]/g, "");
}

/**
 * Só os caracteres que a fonte tem. Para texto livre que ninguém revisou na
 * tela da folha (motivo da revogação, endereço da clínica, cidade): um emoji
 * ali não pode impedir o PDF de sair.
 */
function printable(font: PDFFont, text: string): string {
  const supported = new Set(font.getCharacterSet());
  return [...safe(text)].filter((ch) => supported.has(ch.codePointAt(0) ?? 0)).join("");
}

/** Retângulo de cantos arredondados — pdf-lib não tem, então vai por path SVG. */
function roundedRect(
  page: PDFPage,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  color: Color
) {
  const top = A4.height - (y + h);
  const path =
    `M ${x + r} ${top} H ${x + w - r} Q ${x + w} ${top} ${x + w} ${top + r} ` +
    `V ${top + h - r} Q ${x + w} ${top + h} ${x + w - r} ${top + h} ` +
    `H ${x + r} Q ${x} ${top + h} ${x} ${top + h - r} ` +
    `V ${top + r} Q ${x} ${top} ${x + r} ${top} Z`;
  page.drawSvgPath(path, { x: 0, y: A4.height, color, borderWidth: 0 });
}

async function drawQr(page: PDFPage, text: string, x: number, y: number, size: number): Promise<void> {
  let matrix: { size: number; get(r: number, c: number): boolean };
  try {
    matrix = QRCode.create(text, { errorCorrectionLevel: "M" }).modules as unknown as {
      size: number;
      get(r: number, c: number): boolean;
    };
  } catch {
    return; // Sem QR o documento continua válido: o código escrito basta.
  }
  const cell = size / matrix.size;
  for (let row = 0; row < matrix.size; row += 1) {
    for (let col = 0; col < matrix.size; col += 1) {
      if (!matrix.get(row, col)) continue;
      page.drawRectangle({
        x: x + col * cell,
        // O PDF cresce de baixo para cima; o QR se lê de cima para baixo.
        y: y + size - (row + 1) * cell,
        width: cell,
        height: cell,
        color: TINTA,
      });
    }
  }
}

/**
 * Rótulo pequeno em caixa alta com espacejamento — os "PACIENTE", "CPF" do
 * painel.
 *
 * O espacejamento vai pelo operador Tc do próprio PDF, e não desenhando letra
 * por letra: cada `drawText` do pdf-lib registra um recurso de fonte na
 * página, e um rótulo de 23 caracteres virava 23 entradas repetidas.
 */
function label(page: PDFPage, fonts: Fonts, text: string, x: number, y: number) {
  page.pushOperators(setCharacterSpacing(0.7));
  page.drawText(safe(text).toUpperCase(), { x, y, size: 6.5, font: fonts.bold, color: CINZA });
  page.pushOperators(setCharacterSpacing(0));
}

function header(page: PDFPage, fonts: Fonts, input: PdfDocumentInput, viaLabel: string | null, look: Look): number {
  const { style } = look;
  const centered = style.align === "center";
  /** x de um texto alinhado conforme o modelo. */
  const at = (text: string, size: number, font: PDFFont) =>
    centered ? (A4.width - font.widthOfTextAtSize(text, size)) / 2 : M;
  let y = A4.height - M;

  // Logotipo: até 120 × 40, ao lado do nome (à esquerda) ou acima dele (centralizado).
  let nameX: number | null = null;
  if (look.logo) {
    const scale = Math.min(120 / look.logo.width, 40 / look.logo.height, 1);
    const w = look.logo.width * scale;
    const h = look.logo.height * scale;
    if (centered) {
      page.drawImage(look.logo, { x: (A4.width - w) / 2, y: y - h, width: w, height: h });
      y -= h + 8;
    } else {
      page.drawImage(look.logo, { x: M, y: y - h, width: w, height: h });
      nameX = M + w + 12;
      y -= Math.max(0, (h - 17) / 2);
    }
  }

  const name = safe(input.clinic.name);
  page.drawText(name, { x: nameX ?? at(name, 17, fonts.bold), y: y - 17, size: 17, font: fonts.bold, color: look.accent });
  y -= 17;

  const small = (text: string) => {
    const t = safe(text);
    page.drawText(t, { x: nameX ?? at(t, 8, fonts.reg), y, size: 8, font: fonts.reg, color: CINZA });
  };
  if (style.headerNote) {
    y -= 13;
    small(style.headerNote);
  }
  if (style.showClinicLine && input.clinic.line) {
    y -= style.headerNote ? 11 : 13;
    small(input.clinic.line);
  }
  if (style.showCnes && input.clinic.cnes) {
    y -= 11;
    small(`CNES ${input.clinic.cnes}`);
  }
  if (look.logo && !centered) {
    // O texto ao lado do logotipo não pode subir para dentro da régua.
    const logoBottom = A4.height - M - Math.min(40, look.logo.height * Math.min(120 / look.logo.width, 40 / look.logo.height, 1));
    y = Math.min(y, logoBottom);
  }

  // Régua: dá peso ao cabeçalho sem o traço preto de formulário.
  y -= 13;
  const rule = RULE_HEIGHT[style.rule];
  if (rule > 0) page.drawRectangle({ x: M, y, width: W, height: rule, color: look.accent });

  // Título à esquerda e a via como selo, onde o balconista procura.
  y -= 31;
  page.drawText(safe(input.title), { x: M, y, size: 16, font: fonts.bold, color: TINTA });
  if (viaLabel) {
    const text = safe(viaLabel);
    const w = fonts.bold.widthOfTextAtSize(text, 8) + 18;
    roundedRect(page, A4.width - M - w, y - 4, w, 18, 9, look.seal);
    page.drawText(text, { x: A4.width - M - w + 9, y: y + 1, size: 8, font: fonts.bold, color: look.accent });
  }

  // Receita bilíngue: o título em espanhol logo abaixo, menor (ao lado, bateria no selo da via).
  if (input.bilingual) {
    y -= 14;
    page.drawText(safe(BILINGUAL.titleSuffix), { x: M, y, size: 10, font: fonts.reg, color: CINZA });
  }

  // Painel do paciente: rótulo pequeno em cima, valor com peso embaixo. O nome do paciente
  // nunca é cortado (na receita de controle especial ele vai por inteiro): se não cabe na
  // primeira coluna, ganha uma linha só dele, quebrando se preciso, e CPF, data e código descem.
  y -= 22;
  const pad = style.patientPanel === "faixa" ? 16 : 0;
  // O código do documento cabe inteiro (com 446 saía "RNV-…"): é o que a farmácia confere.
  const cols = [M + pad, M + 204, M + 300, M + 376];
  const patientName = safe(input.patient.name);
  const nameFits = fonts.bold.widthOfTextAtSize(patientName, 10) <= cols[1] - cols[0] - 10;
  const nameLines = nameFits
    ? [patientName]
    : wrapText(patientName, W - 2 * pad - 8, (t) => fonts.bold.widthOfTextAtSize(t, 10));
  const nameRow = nameFits ? 0 : 34 + (nameLines.length - 1) * 12;
  // Receituário: idade e sexo numa segunda linha do painel.
  const identity = input.patient.age != null || input.patient.sex != null;
  const h = 50 + nameRow + (identity ? 34 : 0);
  if (style.patientPanel === "faixa") {
    roundedRect(page, M, y - h, W, h, 8, look.panel);
  } else {
    page.drawRectangle({ x: M, y, width: W, height: 0.8, color: LINHA });
    page.drawRectangle({ x: M, y: y - h, width: W, height: 0.8, color: LINHA });
  }
  const rot = (text: string) => (input.bilingual ? BILINGUAL.labels[text as keyof typeof BILINGUAL.labels] ?? text : text);
  const row = (campos: [string, string][], xs: number[], top: number) =>
    campos.forEach(([name, val], i) => {
      label(page, fonts, rot(name), xs[i], top - 19);
      const max = (xs[i + 1] ?? A4.width - M - 8) - xs[i] - 10;
      let text = safe(val);
      while (text.length > 4 && fonts.bold.widthOfTextAtSize(text, 10) > max) text = `${text.slice(0, -2)}…`;
      page.drawText(text, { x: xs[i], y: top - 34, size: 10, font: fonts.bold, color: TINTA });
    });
  // Controle Especial: o modelo pede "CPF ou passaporte"; sem ele, linha para escrever (ou "não possui").
  const cpfMissing = Boolean(input.controlled) && !input.patient.cpf?.trim();
  const rest: [string, string][] = [
    [input.controlled ? "CPF ou passaporte" : "CPF", input.patient.cpf || (cpfMissing ? "" : "—")],
    ["Data", input.date],
    ["Documento", input.code],
  ];
  const restXs = nameFits ? cols.slice(1) : [M + pad, M + pad + 170, M + pad + 300];
  if (nameFits) {
    row([["Paciente", input.patient.name], ...rest], cols, y);
  } else {
    label(page, fonts, rot("Paciente"), cols[0], y - 19);
    nameLines.forEach((line, i) => {
      page.drawText(line, { x: cols[0], y: y - 34 - i * 12, size: 10, font: fonts.bold, color: TINTA });
    });
    row(rest, restXs, y - nameRow);
  }
  if (cpfMissing) blankLine(page, restXs[0], y - nameRow - 36, restXs[1] - restXs[0] - 14);
  if (identity) {
    row(
      [
        ["Idade", input.patient.age || "—"],
        ["Sexo", input.patient.sex || "—"],
      ],
      [M + pad, M + pad + 120],
      y - nameRow - 34
    );
  }

  if (!input.controlled) return y - h - 28;
  return controlledRows(page, fonts, input, input.controlled, y - h - 18) - 22;
}

/** Linha para preencher à mão, com o rótulo em cima. */
function blankLine(page: PDFPage, x: number, y: number, w: number) {
  page.drawRectangle({ x, y, width: w, height: 0.6, color: CINZA });
}

/**
 * Controle Especial, logo abaixo do paciente: o endereço completo do
 * paciente (do cadastro, ou linha em branco) e a identificação do emitente —
 * nome, registro com UF, endereço e telefone (e o CPF, no anabolizante).
 */
function controlledRows(page: PDFPage, fonts: Fonts, input: PdfDocumentInput, info: PdfControlled, top: number): number {
  const cityX = M + W - 150;
  label(page, fonts, "Endereço completo do paciente", M, top - 8);
  const address = info.patientAddress ? printable(fonts.reg, info.patientAddress).trim() : "";
  if (address) {
    let text = address;
    while (text.length > 4 && fonts.reg.widthOfTextAtSize(text, 9) > cityX - M - 14) text = `${text.slice(0, -2)}…`;
    page.drawText(text, { x: M, y: top - 21, size: 9, font: fonts.reg, color: TINTA });
  } else {
    blankLine(page, M, top - 24, cityX - M - 14);
  }
  label(page, fonts, "Cidade", cityX, top - 8);
  const city = info.patientCity ? printable(fonts.reg, info.patientCity).trim() : "";
  if (city) {
    page.drawText(city, { x: cityX, y: top - 21, size: 9, font: fonts.reg, color: TINTA });
  } else {
    blankLine(page, cityX, top - 24, W - (cityX - M));
  }

  const y = top - 38;
  label(page, fonts, "Identificação do emitente", M, y - 8);
  const emitter = printable(
    fonts.reg,
    [
      input.professional.name,
      input.professional.council,
      info.prescriberCpf ? `CPF ${info.prescriberCpf}` : null,
      info.emitterAddress,
      info.emitterPhone ? `Tel. ${info.emitterPhone}` : null,
    ]
      .filter(Boolean)
      .join(" · ")
  ).trim();
  const lines = wrapText(emitter, W, (t) => fonts.reg.widthOfTextAtSize(t, 9)).slice(0, 2);
  lines.forEach((line, i) => page.drawText(line, { x: M, y: y - 21 - i * 11, size: 9, font: fonts.reg, color: TINTA }));
  if (info.emitterAddress) return y - 24 - (lines.length - 1) * 11;
  // Sem o endereço do consultório (receita antiga): linha para escrever à mão.
  const below = y - 24 - (lines.length - 1) * 11 - 8;
  label(page, fonts, "Endereço do emitente", M, below - 8);
  blankLine(page, M, below - 24, W);
  return below - 24;
}

/** Altura do bloco de comprador e fornecedor, no pé de cada via do Controle Especial. */
const CONTROLLED_BLOCK_H = 96;

/**
 * O pé do Controle Especial, acima da assinatura: a identificação do
 * comprador, nos campos do modelo oficial (impressão opcional — a farmácia
 * também pode carimbar no verso). Produto dispensado e estabelecimento vão no
 * verso, pela farmácia.
 */
function controlledBlock(page: PDFPage, fonts: Fonts, bottom: number) {
  const top = bottom + CONTROLLED_BLOCK_H;
  page.drawRectangle({ x: M, y: bottom, width: W, height: CONTROLLED_BLOCK_H, borderColor: LINHA, borderWidth: 0.8 });
  page.drawText("IDENTIFICAÇÃO DO COMPRADOR", { x: M + 8, y: top - 13, size: 7.5, font: fonts.bold, color: TINTA });
  const hint = safe("preenchido na farmácia");
  page.drawText(hint, { x: M + W - 8 - fonts.reg.widthOfTextAtSize(hint, 7), y: top - 13, size: 7, font: fonts.reg, color: CINZA });

  // Cada linha divide a largura entre os seus campos (a UF é curta).
  const inner = W - 16;
  BUYER_FIELDS.forEach((fields, row) => {
    const y = top - 30 - row * 17;
    const widths = fields.length === 2 ? (fields[1] === "UF" ? [0.82, 0.18] : [0.62, 0.38]) : [1];
    let x = M + 8;
    fields.forEach((field, i) => {
      const w = inner * widths[i];
      const text = safe(field);
      page.drawText(text, { x, y, size: 7, font: fonts.reg, color: CINZA });
      const start = x + fonts.reg.widthOfTextAtSize(text, 7) + 4;
      blankLine(page, start, y - 1, Math.max(10, x + w - start - 8));
      x += w;
    });
  });

}

/** "REVOGADO" na diagonal e a faixa do alto, por cima de tudo, em toda página. */
function revokedStamp(page: PDFPage, fonts: Fonts, revoked: NonNullable<PdfDocumentInput["revoked"]>) {
  const mark = "REVOGADO";
  const size = 96;
  const w = fonts.bold.widthOfTextAtSize(mark, size);
  const k = Math.SQRT1_2;
  page.drawText(mark, {
    x: A4.width / 2 - (w / 2) * k + (size / 2) * k,
    y: A4.height / 2 - (w / 2) * k - (size / 2) * k,
    size,
    font: fonts.bold,
    color: REVOGADO,
    opacity: 0.16,
    rotate: degrees(45),
  });
  const reason = revoked.reason ? printable(fonts.bold, revoked.reason).trim() : "";
  const banner = safe(
    `Documento REVOGADO em ${revoked.date}${reason ? ` — ${reason}` : ""}. Não vale como documento: confira o código.`
  );
  const lines = wrapText(banner, A4.width - 2 * 24, (t) => fonts.bold.widthOfTextAtSize(t, 8.5)).slice(0, 2);
  lines.forEach((line, i) => {
    page.drawText(line, {
      x: (A4.width - fonts.bold.widthOfTextAtSize(line, 8.5)) / 2,
      y: A4.height - 16 - i * 11,
      size: 8.5,
      font: fonts.bold,
      color: REVOGADO,
    });
  });
}

async function footer(
  page: PDFPage,
  fonts: Fonts,
  input: PdfDocumentInput,
  signature: PDFImage | null,
  pagina: number,
  total: number,
  look: Look
): Promise<void> {
  // Linhas acima do rodapé, de baixo para cima: nota do modelo e, na receita
  // bilíngue, a declaração de uso pessoal nas duas línguas.
  const notes = [...(input.bilingual ? BILINGUAL.declaration : []), look.style.footerNote].filter(Boolean).reverse();
  notes.forEach((note, i) => {
    const t = safe(note);
    const x = look.style.align === "center" ? (A4.width - fonts.reg.widthOfTextAtSize(t, 8)) / 2 : M;
    page.drawText(t, { x, y: M + 106 + i * 11, size: 8, font: fonts.reg, color: CINZA });
  });
  page.drawRectangle({ x: M, y: M + 100, width: W, height: 0.8, color: LINHA });
  if (input.controlled) controlledBlock(page, fonts, M + 106 + notes.length * 11 + 4);

  // ── Autenticidade, à esquerda
  const qr = 54;
  await drawQr(page, input.validateUrl, M, M + 24, qr);
  const x = M + qr + 13;
  label(page, fonts, "Confira a autenticidade", x, M + 24 + qr - 9);
  page.drawText(safe(input.code), { x, y: M + 24 + qr - 30, size: 14, font: fonts.bold, color: look.accent });
  page.drawText(safe(input.validateUrl.replace(/^https?:\/\//, "")), {
    x,
    y: M + 24 + qr - 42,
    size: 7.5,
    font: fonts.reg,
    color: CINZA,
  });

  // ── Assinatura, à direita, com espaço livre acima da linha para assinar à mão
  const sw = 232;
  const sx = A4.width - M - sw;
  const lineY = M + 52;

  if (signature) {
    const maxH = 40;
    const scale = Math.min(sw / signature.width, maxH / signature.height, 1);
    const w = signature.width * scale;
    const h = signature.height * scale;
    page.drawImage(signature, { x: sx + (sw - w) / 2, y: lineY + 4, width: w, height: h });
  }

  page.drawRectangle({ x: sx, y: lineY, width: sw, height: 0.8, color: TINTA });

  const stamp = [
    input.professional.name,
    input.professional.specialty || null,
    [input.professional.council, input.professional.rqe ? `RQE ${input.professional.rqe}` : null]
      .filter(Boolean)
      .join(" · "),
  ].filter(Boolean) as string[];

  let y = lineY - 12;
  for (const line of stamp) {
    const text = safe(line);
    const w = fonts.reg.widthOfTextAtSize(text, 8);
    page.drawText(text, { x: sx + (sw - w) / 2, y, size: 8, font: fonts.reg, color: CINZA });
    y -= 10;
  }

  // "Página 1 de 2": o Controle Especial sai em duas vias, e sem isto não há
  // como saber que falta folha.
  const pag = `Página ${pagina} de ${total}`;
  page.drawText(pag, {
    x: A4.width - M - fonts.reg.widthOfTextAtSize(pag, 7.5),
    y: M,
    size: 7.5,
    font: fonts.reg,
    color: CINZA,
  });
}

/** Altura do bloco de um medicamento — precisa ser sabida antes de desenhar. */
/** Uma linha do bloco: composição da fórmula, posologia, ou a tradução (mais clara). */
interface MedLine {
  text: string;
  muted: boolean;
}

function medicationHeight(
  fonts: Fonts,
  item: PdfMedication,
  look: Look,
  bilingual = false
): { height: number; lines: MedLine[]; nameLines: string[] } {
  const detail = [item.posology.trim(), item.route || "", item.continuous ? "Uso contínuo" : ""]
    .filter(Boolean)
    .join(". ");
  const sentence = detail.endsWith(".") ? detail : `${detail}.`;
  const size = 9.5 * look.k;
  const wrap = (text: string, muted: boolean) =>
    wrapText(text, W - 62, (t) => fonts.reg.widthOfTextAtSize(safe(t), size)).map((t) => ({ text: t, muted }));
  const lines = [
    ...(item.formula ?? []).flatMap((line) => wrap(line, false)),
    ...wrap(sentence, false),
    ...(item.cid ? wrap(`CID-10: ${item.cid}`, false) : []),
    ...(bilingual ? wrap(toSpanish(sentence), true) : []),
  ];
  const lead = 13 * look.k;
  const nameLines = medicationNameLines(fonts, item, look);
  // Em lista não há caixa: menos respiro em volta.
  return {
    height: (look.style.meds === "lista" ? 20 : 32) * look.k + lines.length * lead + (nameLines.length - 1) * NAME_LEAD * look.k,
    lines,
    nameLines,
  };
}

/** Espaço entre as linhas do nome do medicamento, quando ele quebra. */
const NAME_LEAD = 14;

/**
 * O nome do medicamento quebra antes da quantidade, que fica na primeira
 * linha, à direita. Nomes do catálogo chegam a 85 letras em caixa alta
 * ("AMOXICILINA TRI-HIDRATADA;CLAVULANATO DE POTÁSSIO 875 MG + 125 MG"):
 * numa linha só eles passavam por cima da quantidade e saíam do papel.
 */
function medicationNameLines(fonts: Fonts, item: PdfMedication, look: Look): string[] {
  const k = look.k;
  const list = look.style.meds === "lista";
  const nameX = (list ? M : M + 15) + 19 * k;
  const right = A4.width - M - (list ? 0 : 15);
  const quantity = item.quantity ? safe(item.quantity) : "";
  const quantityWidth = quantity ? fonts.reg.widthOfTextAtSize(quantity, 9 * k) + 12 : 0;
  const max = Math.max(150, right - nameX - quantityWidth);
  return wrapText(safe(item.name), max, (t) => fonts.bold.widthOfTextAtSize(t, 11 * k));
}

/**
 * Um medicamento por bloco: número, nome com peso, quantidade à direita e
 * posologia abaixo, com uma barra na lateral. Numa lista corrida dois
 * medicamentos se confundem — e quem lê com pressa é uma farmácia. No modelo
 * "lista", o mesmo desenho sem a caixa, com um fio separando os itens.
 */
function drawMedication(
  page: PDFPage,
  fonts: Fonts,
  item: PdfMedication,
  index: number,
  y: number,
  h: number,
  lines: MedLine[],
  look: Look,
  nameLines: string[] = [safe(item.name)]
) {
  const k = look.k;
  const list = look.style.meds === "lista";
  if (!list) {
    roundedRect(page, M, y - h, W, h, 6, BRANCO);
    page.drawRectangle({ x: M, y: y - h, width: W, height: h, borderColor: LINHA, borderWidth: 0.8 });
    page.drawRectangle({ x: M + 0.4, y: y - h + 0.4, width: 3, height: h - 0.8, color: look.accentSoft });
  } else if (index > 0) {
    page.drawRectangle({ x: M, y: y + 4, width: W, height: 0.6, color: LINHA });
  }

  const left = list ? M : M + 15;
  const top = list ? y - 12 * k : y - 21 * k;
  page.drawText(list ? `${index + 1})` : String(index + 1), {
    x: left,
    y: top,
    size: 12 * k,
    font: fonts.bold,
    color: look.accentSoft,
  });
  nameLines.forEach((line, i) => {
    page.drawText(line, { x: left + 19 * k, y: top - i * NAME_LEAD * k, size: 11 * k, font: fonts.bold, color: TINTA });
  });

  if (item.quantity) {
    const q = safe(item.quantity);
    page.drawText(q, {
      x: A4.width - M - (list ? 0 : 15) - fonts.reg.widthOfTextAtSize(q, 9 * k),
      y: top,
      size: 9 * k,
      font: fonts.reg,
      color: CINZA,
    });
  }

  let ly = top - 16 * k - (nameLines.length - 1) * NAME_LEAD * k;
  for (const line of lines) {
    page.drawText(safe(line.text), { x: left + 19 * k, y: ly, size: 9.5 * k, font: fonts.reg, color: line.muted ? CINZA : TINTA });
    ly -= 13 * k;
  }
}

async function embedSignature(pdf: PDFDocument, dataUrl: string | null | undefined): Promise<PDFImage | null> {
  if (!dataUrl?.startsWith("data:image/")) return null;
  try {
    const bytes = Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64");
    return dataUrl.includes("image/png") ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes);
  } catch {
    // Assinatura ilegível não pode impedir a emissão do documento.
    return null;
  }
}

export async function buildDocumentPdf(input: PdfDocumentInput): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  pdf.setTitle(`${input.title} — ${input.patient.name}`);
  pdf.setProducer("Shinmed");
  pdf.setCreator("Shinmed");

  const fonts: Fonts = {
    reg: await pdf.embedFont(Buffer.from(REGULAR_TTF_BASE64, "base64"), { subset: true }),
    bold: await pdf.embedFont(Buffer.from(BOLD_TTF_BASE64, "base64"), { subset: true }),
  };

  const signature = await embedSignature(pdf, input.professional.signatureImage);
  const look = lookFor(input.style ?? DEFAULT_SHEET_STYLE, await embedSignature(pdf, input.logoImage));
  const bodySize = 10.5 * look.k;
  const bodyLead = 17 * look.k;
  const vias = Math.max(1, input.vias ?? 1);
  const labels = input.viaLabels ?? (vias === 2 ? ["1ª via — Farmácia (retenção)", "2ª via — Paciente"] : []);
  // Cada linha a mais acima do rodapé (declaração bilíngue, nota do modelo) sobe o fim do corpo.
  const noteLines = (input.bilingual ? BILINGUAL.declaration.length : 0) + (look.style.footerNote ? 1 : 0);
  // O Controle Especial guarda, acima das notas, o bloco do comprador e do fornecedor.
  const bodyBottom =
    M + 118 + Math.max(0, noteLines - 1) * 11 + (input.controlled ? CONTROLLED_BLOCK_H + 4 + (noteLines > 0 ? 11 : 0) + 10 : 0);

  const meds = input.medications?.length
    ? input.medications.map((m) => ({ item: m, ...medicationHeight(fonts, m, look, input.bilingual) }))
    : null;
  const textLines = meds ? [] : wrapText(input.body, W, (t) => fonts.reg.widthOfTextAtSize(safe(t), bodySize));

  for (let via = 0; via < vias; via += 1) {
    const viaLabel = labels[via] ?? null;
    // As páginas desta via são guardadas para o rodapé saber o total.
    const pages: PDFPage[] = [];

    let page = pdf.addPage([A4.width, A4.height]);
    pages.push(page);
    let y = header(page, fonts, input, viaLabel, look);

    if (meds) {
      for (let i = 0; i < meds.length; i += 1) {
        const { item, height, lines, nameLines } = meds[i];
        if (y - height < bodyBottom) {
          page = pdf.addPage([A4.width, A4.height]);
          pages.push(page);
          y = header(page, fonts, input, viaLabel, look);
        }
        drawMedication(page, fonts, item, i, y, height, lines, look, nameLines);
        y -= height + (look.style.meds === "lista" ? 8 : 10);
      }
    } else {
      let remaining = linesThatFit(y - bodyBottom, bodyLead);
      for (const line of textLines) {
        if (remaining <= 0) {
          page = pdf.addPage([A4.width, A4.height]);
          pages.push(page);
          y = header(page, fonts, input, viaLabel, look);
          remaining = linesThatFit(y - bodyBottom, bodyLead);
        }
        if (line !== "") page.drawText(safe(line), { x: M, y, size: bodySize, font: fonts.reg, color: TINTA });
        y -= bodyLead;
        remaining -= 1;
      }
    }

    for (let i = 0; i < pages.length; i += 1) {
      await footer(pages[i], fonts, input, signature, i + 1, pages.length, look);
    }
  }

  if (input.revoked) {
    for (const page of pdf.getPages()) revokedStamp(page, fonts, input.revoked);
  }

  if (input.signaturePlaceholder) {
    // ETSI.CAdES.detached é o subfilter do PAdES — o que a ICP-Brasil espera.
    pdflibAddPlaceholder({
      pdfDoc: pdf,
      reason: input.signaturePlaceholder.reason,
      name: input.signaturePlaceholder.name,
      location: input.signaturePlaceholder.location ?? "",
      contactInfo: input.signaturePlaceholder.contactInfo ?? "",
      signatureLength: SIGNATURE_LENGTH,
      subFilter: SUBFILTER_ETSI_CADES_DETACHED,
    });
    // `useObjectStreams` desligado: o ByteRange precisa dos offsets estáveis
    // que o fluxo comprimido embaralha.
    return pdf.save({ useObjectStreams: false });
  }

  return pdf.save();
}
