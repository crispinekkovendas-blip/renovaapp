import type { Document } from "@/lib/documents";
import { validationHost } from "@/lib/documents";
import { fmtDate, fmtDateLong } from "@/lib/format";
import { FitWidth } from "@/components/fit-width";
import { BUYER_FIELDS } from "@/lib/controlled-rx";
import { formatCpf, patientIdentity } from "@/lib/document-print";

/** 210mm em px CSS (96 dpi): a largura natural da folha, que o FitWidth encolhe no celular. */
const SHEET_PX = (210 / 25.4) * 96;

/**
 * A folha A4 de um documento (atestado, encaminhamento, laudo, orientações,
 * receituário — este uma folha por via, ver src/lib/document-print.ts):
 * cabeçalho da clínica, título, paciente, texto, assinatura e, no rodapé, o
 * bloco de validação (QR para /validar/<code> + o código). Server Component
 * sem busca de dados — o prontuário e o portal do paciente passam tudo por
 * props. Na impressão só a folha (.print-area) aparece.
 *
 * Nome social: quando há, é o que aparece em "Paciente"; o nome civil vem
 * logo abaixo, menor. Assinatura digitalizada: impressa acima da linha, com
 * o carimbo (nome, especialidade, conselho e RQE) — sem ela, a linha fica em
 * branco para assinar à mão.
 */

export type SheetDocument = Pick<Document, "title" | "body" | "issued_at" | "code" | "revoked_at" | "revoke_reason">;

export interface SheetPatient {
  name: string;
  cpf: string | null;
  social_name?: string | null;
  /** Só o Controle Especial mostra cidade e endereço (sem endereço, linha para escrever à mão). */
  city?: string | null;
  address?: string | null;
  /** Receituário: idade (na data do documento) e sexo. */
  birth_date?: string | null;
  sex?: string | null;
}

export interface SheetProfessional {
  name: string;
  council: string;
  specialty: string;
  rqe?: string | null;
  /** data URL (PNG/JPEG) de `professionals.signature_image`. */
  signature_image?: string | null;
  /** Anabolizante: o CPF do prescritor vai na identificação do emitente. */
  cpf?: string | null;
}

export interface DocumentSheetProps {
  document: SheetDocument;
  patient: SheetPatient;
  professional: SheetProfessional;
  clinic: { name: string; line: string; address?: string; phone?: string };
  /** `https://<host>/validar/<code>` — vai no QR e, como host, no texto. */
  validationUrl: string;
  /** SVG inline de `qrSvg(validationUrl)`; null mostra só o código. */
  qrSvg: string | null;
  /**
   * "single" (padrão): a folha injeta PRINT_STYLE e é a única coisa impressa.
   * "multi": várias folhas na mesma página ("Imprimir todos") — cada uma vira
   * `.print-sheet`, sem estilo próprio; a página injeta PRINT_STYLE_MULTI uma vez.
   */
  printMode?: "single" | "multi";
  /** Uma das vias do Controle Especial ("1ª via — Farmácia (retenção)"), em destaque abaixo do título. */
  viaLabel?: string | null;
  /** Receita bilíngue: o título em espanhol, logo abaixo. */
  titleSuffix?: string | null;
  /** Linhas acima da assinatura (a declaração de uso pessoal da receita bilíngue). */
  notes?: readonly string[];
  /**
   * Receita de Controle Especial (modelo da RDC 1.000/2025): CPF ou
   * passaporte e endereço completo do paciente, identificação do emitente e,
   * no pé, o comprador — o mesmo do PDF (src/lib/controlled-rx.ts).
   */
  controlled?: boolean;
  /** Receituário: idade e sexo no paciente (a receita de antimicrobiano os exige). */
  prescription?: boolean;
  /** Anabolizante: CPF do prescritor na identificação do emitente (Lei 9.965/2000). */
  anabolic?: boolean;
}

/** Uma linha para preencher à mão, com o rótulo à esquerda. */
function FillLine({ label, value, className = "" }: { label: string; value?: string | null; className?: string }) {
  return (
    <p className={`flex items-end gap-1.5 ${className}`}>
      <span className="shrink-0 text-[11px] text-pine-900/60">{label}:</span>
      {value ? (
        <span className="min-w-0 flex-1 border-b border-transparent text-sm">{value}</span>
      ) : (
        <span className="min-w-0 flex-1 border-b border-pine-900/40">&nbsp;</span>
      )}
    </p>
  );
}

/**
 * Várias folhas em sequência, uma por página, sem posicionamento absoluto:
 * o que não é `.print-sheet` some, e cada folha quebra a página depois de si.
 * O shell do app (rail e barra) já some com `print:hidden`.
 */
export const PRINT_STYLE_MULTI = `
  @page { size: A4; margin: 8mm; }
  @media print {
    body { background: #fff !important; }
    body * { visibility: hidden; }
    .print-sheet, .print-sheet * { visibility: visible; }
    .print-sheet {
      break-after: page;
      page-break-after: always;
      break-inside: avoid;
      min-height: 0 !important;
      margin: 0 auto !important;
      box-shadow: none !important;
      border: none !important;
      border-radius: 0 !important;
    }
    .print-sheet:last-of-type { break-after: auto; page-break-after: auto; }
    .no-print { display: none !important; }
  }
`;

export const PRINT_STYLE = `
  @media print {
    body { background: #fff !important; }
    body * { visibility: hidden; }
    .print-area, .print-area * { visibility: visible; }
    .print-area {
      position: absolute;
      inset: 0;
      margin: 0 !important;
      box-shadow: none !important;
      border: none !important;
      border-radius: 0 !important;
    }
  }
`;

/** Linha do carimbo: "Especialidade · CRM 123456-SP · RQE 12345" (só o que existe). */
export function stampLine(professional: Pick<SheetProfessional, "specialty" | "council" | "rqe">): string {
  const rqe = professional.rqe?.trim();
  return [professional.specialty, professional.council, rqe ? `RQE ${rqe}` : null].filter(Boolean).join(" · ");
}

export function DocumentSheet({
  document,
  patient,
  professional,
  clinic,
  validationUrl,
  qrSvg,
  printMode = "single",
  viaLabel = null,
  titleSuffix = null,
  notes = [],
  controlled = false,
  prescription = false,
  anabolic = false,
}: DocumentSheetProps) {
  const host = validationHost(validationUrl);
  const socialName = patient.social_name?.trim() || null;
  const signature = professional.signature_image?.trim() || null;
  const multi = printMode === "multi";
  const identity = prescription ? patientIdentity(patient.birth_date, patient.sex, document.issued_at) : null;
  const emitter = [
    professional.name,
    professional.council,
    anabolic && professional.cpf ? `CPF ${formatCpf(professional.cpf)}` : null,
    clinic.address,
    clinic.phone ? `Tel. ${clinic.phone}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const sheet = (
    <article
      className={`theme-paper ${multi ? "print-sheet" : "print-area"} mx-auto flex min-h-[280mm] w-full max-w-[210mm] flex-col bg-white p-[18mm] text-ink shadow-[0_2px_16px_rgba(22,51,43,0.12)]`}
    >
      {document.revoked_at ? (
        <div
          role="status"
          className="mb-6 rounded-lg border-2 border-rose-600 bg-rose-50 px-4 py-3 text-center text-sm font-bold uppercase tracking-[0.15em] text-rose-700"
        >
          Revogado em {fmtDate(document.revoked_at)}
          {document.revoke_reason ? <span className="normal-case tracking-normal"> — {document.revoke_reason}</span> : null}
        </div>
      ) : null}

      <header className="border-b-2 border-pine-900 pb-4">
        <p className="font-display text-2xl font-semibold text-pine-950">{clinic.name}</p>
        {clinic.line ? <p className="mt-1 text-xs text-pine-900/60">{clinic.line}</p> : null}
      </header>

      <h1 className="mt-10 text-center font-display text-xl font-semibold uppercase tracking-[0.2em] text-pine-950">
        {document.title}
      </h1>
      {titleSuffix ? <p className="mt-1 text-center text-sm text-pine-900/60">{titleSuffix}</p> : null}
      {viaLabel ? (
        <p className="mt-3 text-center">
          <span className="inline-block rounded-full border border-pine-900/30 px-3 py-1 text-xs font-bold uppercase tracking-[0.12em] text-pine-950">
            {viaLabel}
          </span>
        </p>
      ) : null}

      <div className="mt-8 space-y-1 text-sm">
        <p>
          <span className="font-bold">Paciente:</span> {socialName ?? patient.name}
        </p>
        {socialName ? (
          <p className="text-xs text-pine-900/70">
            <span className="font-bold">Nome civil:</span> {patient.name}
          </p>
        ) : null}
        {controlled ? (
          // O modelo pede "CPF ou passaporte": sem ele, linha para escrever (ou "não possui").
          <FillLine label="CPF ou passaporte" value={patient.cpf} className="max-w-sm text-sm" />
        ) : patient.cpf ? (
          <p>
            <span className="font-bold">CPF:</span> {patient.cpf}
          </p>
        ) : null}
        {identity ? (
          <p>
            <span className="font-bold">Idade:</span> {identity.age}
            <span className="ml-6 font-bold">Sexo:</span> {identity.sex}
          </p>
        ) : null}
        <p>
          <span className="font-bold">Data:</span> {fmtDateLong(document.issued_at)}
        </p>
        {controlled ? (
          <div className="space-y-2 pt-2">
            <div className="flex gap-4">
              <FillLine label="Endereço completo do paciente" value={patient.address} className="flex-1" />
              <FillLine label="Cidade" value={patient.city} className="w-48" />
            </div>
            <FillLine label="Identificação do emitente" value={emitter} />
            {clinic.address ? null : <FillLine label="Endereço do emitente" />}
          </div>
        ) : null}
      </div>

      <div className="mt-10 flex-1">
        <p className="whitespace-pre-line text-justify text-base leading-8">{document.body}</p>
      </div>

      {notes.length > 0 ? (
        <div className="mt-10 space-y-1 text-xs text-pine-900/70">
          {notes.map((note) => (
            <p key={note}>{note}</p>
          ))}
        </div>
      ) : null}

      {controlled ? (
        <div className="mt-8 space-y-2 rounded border border-pine-900/25 p-3 text-xs">
          <p className="flex justify-between text-[11px] font-bold uppercase tracking-[0.08em]">
            Identificação do comprador
            <span className="font-normal normal-case tracking-normal text-pine-900/55">preenchido na farmácia</span>
          </p>
          {BUYER_FIELDS.map((fields) => (
            <div key={fields.join()} className="flex gap-3">
              {fields.map((field) => (
                <FillLine key={field} label={field} className={field === "UF" ? "w-20" : "flex-1"} />
              ))}
            </div>
          ))}
        </div>
      ) : null}

      <footer className="mt-16 flex flex-col items-center gap-1 pb-2 text-center text-sm">
        {signature ? (
          // Data URL vinda do banco: <img> mesmo — o next/image não faz sentido aqui.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={signature} alt="" className="mx-auto mb-1 h-[16mm] w-auto max-w-[60mm] object-contain" />
        ) : null}
        <div className="w-72 border-t border-ink pt-2">
          <p className="font-bold">{professional.name}</p>
          <p className="text-xs text-pine-900/70">{stampLine(professional)}</p>
        </div>
      </footer>

      <div className="mt-10 flex items-center gap-4 border-t border-pine-900/15 pt-4">
        {qrSvg ? (
          <div
            role="img"
            aria-label={`QR code para validar o documento em ${host}`}
            className="h-[24mm] w-[24mm] shrink-0 [&>svg]:block [&>svg]:h-full [&>svg]:w-full"
            dangerouslySetInnerHTML={{ __html: qrSvg }}
          />
        ) : null}
        <div className="min-w-0 text-xs text-pine-900/70">
          <p className="text-[10px] font-bold uppercase tracking-[0.15em] text-pine-900/50">Código de autenticidade</p>
          <p className="mt-0.5 font-mono text-base font-bold tracking-wider text-pine-950">{document.code}</p>
          <p className="mt-1">
            Confira a autenticidade em <span className="font-semibold text-pine-950">{host}</span>
          </p>
        </div>
      </div>
    </article>
  );

  // "multi": quem monta a pilha de folhas já encolhe cada uma (e cuida das quebras
  // de página). "single": no celular a folha é encolhida aqui para caber na largura
  // — A4 não refaz linhas; o FitWidth desfaz tudo com `print:`, e a impressão sai igual.
  if (multi) return sheet;
  return (
    <>
      <style>{PRINT_STYLE}</style>
      <FitWidth width={SHEET_PX}>{sheet}</FitWidth>
    </>
  );
}
