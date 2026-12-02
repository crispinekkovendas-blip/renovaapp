import { NextResponse } from "next/server";
import { PDFDocument, StandardFonts, degrees, rgb } from "pdf-lib";
import { sql } from "@/lib/db";
import type { Patient } from "@/lib/db";
import { requireSession } from "@/lib/auth";
import { canIssueDocuments, issuerProfessionalId } from "@/lib/document-permissions";
import { getClinicHeader } from "@/lib/documents-db";
import { buildDocumentPdf } from "@/lib/pdf/document-pdf";
import { normalizeSheetStyle } from "@/lib/sheet-style";
import { logoFor } from "@/lib/sheet-templates-db";
import { parseItems } from "@/lib/prescription";
import { patientIdentity, pdfControlled, pdfPrescription } from "@/lib/document-print";
import { patientDisplayName } from "@/lib/documents";
import { fmtDate, todayISO } from "@/lib/format";
import { councilLine } from "@/lib/issuer";

/**
 * O PDF de um documento que **ainda não foi emitido**.
 *
 * A prévia ao lado do editor é uma cópia em HTML, instantânea; este endpoint é
 * o "Ver o PDF real" — gera o arquivo de verdade a partir do rascunho, para o
 * médico conferir antes de assinar. **Não grava nada**: nem documento, nem
 * código, nem histórico. O código que aparece é o que o compositor sorteou no
 * navegador, e só vira definitivo quando o documento for emitido.
 *
 * Desde 29/11/2026: só quem pode emitir pede a prévia, sempre em nome de quem
 * assinaria (o profissional, o próprio; o admin, o escolhido — a mesma regra
 * da emissão), e toda página sai com a marca "PRÉVIA — SEM VALIDADE". Antes,
 * qualquer perfil tirava um PDF com a assinatura de qualquer médico e um
 * código que /validar não conhece.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await requireSession();
  if (!canIssueDocuments(session)) {
    return new NextResponse("Documento médico é emitido pelo profissional ou pelo administrador.", { status: 403 });
  }
  const { id } = await params;
  const patientId = Number(id);
  if (!Number.isInteger(patientId) || patientId <= 0) {
    return new NextResponse("Paciente inválido.", { status: 400 });
  }

  let draft: {
    title?: string;
    body?: string;
    code?: string;
    kind?: string;
    professionalId?: number;
    medicamentos?: string;
    /** Modelo da folha escolhido na revisão. */
    style?: unknown;
    /** Receituário bilíngue (português/espanhol). */
    bilingual?: boolean;
  };
  try {
    draft = await request.json();
  } catch {
    return new NextResponse("Rascunho ilegível.", { status: 400 });
  }
  const professionalId = issuerProfessionalId(session, Number(draft.professionalId) || 0);
  if (!professionalId) return new NextResponse("Escolha o profissional.", { status: 400 });

  // Três leituras independentes: de uma vez.
  const [[patient], [professional], clinic] = await Promise.all([
    sql<Patient>`SELECT * FROM patients WHERE id = ${patientId}`,
    sql<{
      name: string;
      council: string;
      specialty: string;
      rqe: string | null;
      signature_image: string | null;
      cpf: string | null;
      board_code: string | null;
      board_number: string | null;
      board_state: string | null;
    }>`SELECT * FROM professionals WHERE id = ${professionalId}`,
    getClinicHeader(),
  ]);
  if (!patient) return new NextResponse("Paciente não encontrado.", { status: 404 });

  const title = (draft.title ?? "").trim() || "Documento";
  const rx = draft.kind === "receituario" ? pdfPrescription(parseItems(draft.medicamentos ?? null), title) : null;
  const today = todayISO();

  const style = draft.style ? normalizeSheetStyle(draft.style) : null;
  const logoImage = await logoFor(style);

  const bytes = await buildDocumentPdf({
    bilingual: draft.kind === "receituario" && draft.bilingual === true,
    style,
    logoImage,
    title: rx?.title ?? title,
    body: draft.body ?? "",
    medications: rx?.medications,
    vias: rx?.vias ?? 1,
    controlled: rx?.controlled
      ? pdfControlled(rx, {
          patientAddress: patient.address,
          patientCity: patient.city,
          clinicAddress: clinic.address,
          clinicPhone: clinic.phone,
          professionalCpf: professional?.cpf,
        })
      : null,
    date: fmtDate(today),
    code: (draft.code ?? "").trim() || "RNV-PREVIA",
    validateUrl: `${base()}/validar/${(draft.code ?? "").trim()}`,
    clinic: { name: clinic.name, line: clinic.line, cnes: clinic.cnes },
    patient: {
      name: patientDisplayName(patient),
      cpf: patient.cpf,
      ...(draft.kind === "receituario" ? patientIdentity(patient.birth_date, patient.sex, today) : {}),
    },
    professional: {
      name: professional?.name ?? "—",
      council: professional ? councilLine(professional) : "",
      specialty: professional?.specialty ?? null,
      rqe: professional?.rqe ?? null,
      signatureImage: professional?.signature_image ?? null,
    },
  });

  return new NextResponse(Buffer.from(await stampPreview(bytes)), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": "inline; filename=\"previa.pdf\"",
      // Rascunho não se guarda em cache nenhum.
      "Cache-Control": "no-store",
    },
  });
}

/** "PRÉVIA — SEM VALIDADE" na diagonal de toda página, e uma faixa no alto. */
async function stampPreview(bytes: Uint8Array): Promise<Uint8Array> {
  const pdf = await PDFDocument.load(bytes);
  const font = await pdf.embedFont(StandardFonts.HelveticaBold);
  const color = rgb(0.75, 0.1, 0.1);
  const mark = "PRÉVIA — SEM VALIDADE";
  const top = "Prévia para conferir — não é documento emitido. Emita para valer.";
  for (const page of pdf.getPages()) {
    const { width, height } = page.getSize();
    const size = Math.min(width, height) / 11;
    const w = font.widthOfTextAtSize(mark, size);
    // Centro da página, a 45°: o texto começa meio comprimento antes do centro.
    const k = Math.SQRT1_2;
    page.drawText(mark, {
      x: width / 2 - (w / 2) * k + (size / 2) * k,
      y: height / 2 - (w / 2) * k - (size / 2) * k,
      size,
      font,
      color,
      opacity: 0.18,
      rotate: degrees(45),
    });
    const topSize = 9;
    page.drawText(top, {
      x: (width - font.widthOfTextAtSize(top, topSize)) / 2,
      y: height - 14,
      size: topSize,
      font,
      color,
      opacity: 0.85,
    });
  }
  return pdf.save();
}

function base(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || "https://renovaapp.vercel.app").replace(/\/$/, "");
}
