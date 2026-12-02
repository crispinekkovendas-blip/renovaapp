import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import type { Patient } from "@/lib/db";
import { getSessionSecret } from "@/lib/auth";
import { verifyPatientToken } from "@/lib/patient-token";
import { portalLocked } from "@/lib/hub";
import { getDocument, getClinicHeader } from "@/lib/documents-db";
import { canPatientSeeDocument, patientDisplayName } from "@/lib/documents";
import { buildDocumentPdf } from "@/lib/pdf/document-pdf";
import { styleFromDocumentFields } from "@/lib/sheet-style";
import { isBilingualDocument } from "@/lib/documents";
import { logoFor } from "@/lib/sheet-templates-db";
import { parseItems } from "@/lib/prescription";
import { patientIdentity, pdfControlled, pdfPrescription } from "@/lib/document-print";
import { fmtDate, todayISO } from "@/lib/format";
import { publicBaseUrl } from "@/lib/marketing-stats";

/**
 * O PDF do documento para o **paciente**: `/p/<token>/documentos/12/pdf`.
 *
 * Mesma geração da rota da clínica, guardas completamente diferentes: aqui não
 * há sessão, e sim o token do portal, o PIN (quando ligado) e a regra de
 * visibilidade do documento. Um documento escondido do portal ou revogado não
 * vira PDF — seria contornar o botão "Esconder do portal" por URL.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ token: string; docId: string }> }
) {
  const { token, docId } = await params;
  const today = todayISO();
  const secret = getSessionSecret();

  const verified = verifyPatientToken(token, secret, today);
  if (!verified) return notAllowed();

  const [patient] = await sql<Patient>`SELECT * FROM patients WHERE id = ${verified.patientId}`;
  if (!patient) return notAllowed();

  // Com o código de acesso ligado, o PDF segue a mesma trava da página.
  if (await portalLocked(patient, secret, today)) return notAllowed();

  const document = await getDocument(Number(docId));
  if (!document || !canPatientSeeDocument(document, patient.id)) return notAllowed();

  const [clinic, base] = await Promise.all([getClinicHeader(), publicBaseUrl()]);

  // Receituário: a lista estruturada decide quantas vias o papel precisa (o item mais
  // exigente), se o corpo sai em blocos de medicamento e se leva o pé do Controle Especial.
  const rx = document.kind === "receituario" ? pdfPrescription(parseItems(safeFields(document.fields).medicamentos), document.title) : null;

  // A folha sai com o modelo da emissão (cópia guardada no documento).
  const style = styleFromDocumentFields(document.fields);
  const logoImage = await logoFor(style);

  const bytes = await buildDocumentPdf({
    bilingual: document.kind === "receituario" && isBilingualDocument(document.fields),
    style,
    logoImage,
    // Receituário: o título da lei ("Receita de Controle Especial"), também ao reimprimir uma antiga.
    title: rx?.title ?? document.title,
    body: document.body,
    date: fmtDate(document.issued_at),
    code: document.code,
    validateUrl: `${base.replace(/\/$/, "")}/validar/${document.code}`,
    vias: rx?.vias ?? 1,
    medications: rx?.medications,
    controlled: rx?.controlled
      ? pdfControlled(rx, {
          patientAddress: document.patient_address,
          patientCity: document.patient_city,
          clinicAddress: clinic.address,
          clinicPhone: clinic.phone,
          professionalCpf: document.professional_cpf,
        })
      : null,
    clinic: { name: clinic.name, line: clinic.line, cnes: clinic.cnes },
    patient: {
      name: patientDisplayName({ name: document.patient_name, social_name: document.patient_social_name }),
      cpf: document.patient_cpf,
      // Receituário: idade (na data da receita) e sexo — a de antimicrobiano os exige.
      ...(document.kind === "receituario"
        ? patientIdentity(document.patient_birth_date, document.patient_sex, document.issued_at)
        : {}),
    },
    professional: {
      name: document.professional_name,
      council: document.professional_council,
      specialty: document.professional_specialty,
      rqe: document.professional_rqe ?? null,
      signatureImage: document.professional_signature_image ?? null,
    },
  });

  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${slug(document.title)}-${document.code}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}

/** Sempre a mesma resposta: não revela se o documento existe. */
function notAllowed(): NextResponse {
  return new NextResponse("Documento indisponível.", { status: 404 });
}

function safeFields(raw: string | null): Record<string, string> {
  try {
    const fields = JSON.parse(raw ?? "{}")?.fields;
    return fields && typeof fields === "object" ? fields : {};
  } catch {
    return {};
  }
}

function slug(text: string): string {
  return (
    text
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .replace(/[^a-zA-Z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .toLowerCase() || "documento"
  );
}
