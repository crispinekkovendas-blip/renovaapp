import type { ComponentType } from "react";
import type { PrescriptionDocument, PrescriptionItem } from "@/lib/prescription";
import type { DocumentPreviewProps, SheetCanvas } from "../document-preview";
import type { PreviewPage } from "./preview-viewer";
import { notificationFor } from "@/lib/anvisa-lists";

/**
 * As páginas da prévia, como saem na impressora. No receituário, um papel
 * por tipo de receita e uma página por via — o Controle Especial conta duas,
 * com o selo de cada via como no PDF.
 */

/** Os mesmos selos de `pdf/document-pdf.ts`. */
export const VIA_LABELS = ["1ª via — Farmácia (retenção)", "2ª via — Paciente"];

type SheetProps = Omit<DocumentPreviewProps, "title" | "body" | "medications" | "viaLabel" | "canvas">;

export function prescriptionPages(
  docs: readonly PrescriptionDocument[],
  sheet: SheetProps,
  Sheet: ComponentType<DocumentPreviewProps>,
  /**
   * A folha como parte da montagem (página grande): `indexesFor` diz a posição
   * de cada medicamento do papel na lista do editor.
   */
  canvas?: { indexesFor(doc: PrescriptionDocument): number[] } & Omit<SheetCanvas, "indexes">
): PreviewPage[] {
  if (docs.length === 0) {
    return [
      {
        key: "receituario-vazio",
        label: "Receituário",
        pdfIndex: 0,
        node: <Sheet {...sheet} title="Receituário" body="Os medicamentos aparecem aqui, já separados no papel certo. Busque à esquerda e clique — ou arraste o medicamento para esta folha." />,
      },
    ];
  }
  return docs.flatMap((doc, pdfIndex) =>
    Array.from({ length: doc.vias }, (_, via): PreviewPage => {
      const viaLabel = doc.vias > 1 ? (VIA_LABELS[via] ?? `${via + 1}ª via`) : null;
      const indexes = canvas?.indexesFor(doc);
      return {
        key: `${doc.kind}-${via}`,
        label: viaLabel ? `${doc.label} · ${viaLabel}` : doc.label,
        pdfIndex,
        node: (
          <Sheet {...sheet} title={doc.label} body={doc.body} medications={doc.items} viaLabel={viaLabel} />
        ),
        itemIndexes: indexes,
        canvasNode:
          canvas && indexes ? (
            <Sheet
              {...sheet}
              title={doc.label}
              body={doc.body}
              medications={doc.items}
              viaLabel={viaLabel}
              canvas={{
                indexes,
                highlight: canvas.highlight,
                onSelect: canvas.onSelect,
                onMove: canvas.onMove,
                onRemove: canvas.onRemove,
              }}
            />
          ) : undefined,
      };
    })
  );
}

/**
 * Medicamento que ainda não pode sair (dose "___", sem posologia, controle
 * especial sem quantidade): o "Continuar" espera, e o aviso diz por quê.
 */
export function IncompleteNotice({ items }: { items: readonly { index: number; name: string; missing: string }[] }) {
  if (items.length === 0) return null;
  return (
    <div className="rounded-xl bg-amber-50 px-3.5 py-2.5 text-[12px] leading-snug font-semibold text-amber-900 ring-1 ring-amber-300">
      <p>Complete antes de continuar:</p>
      <ul className="mt-1 space-y-0.5 font-normal">
        {items.map((item) => (
          <li key={item.index}>
            {item.index + 1}) {item.name} — {item.missing}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Tarja preta não sai em papel nenhum daqui: aviso acima da página. */
/**
 * O que não sai neste sistema, com o talão que cada um pede: tarja preta
 * (Notificação A ou B), retinoide sistêmico como a isotretinoína (Notificação
 * Especial para Retinoides) e talidomida.
 */
export function BlockedNotice({ blocked }: { blocked: readonly PrescriptionItem[] }) {
  if (blocked.length === 0) return null;
  return (
    <div className="space-y-1 rounded-xl bg-stone-800 px-3.5 py-2.5 text-[12px] leading-snug font-semibold text-white">
      {blocked.map((item, i) => (
        <p key={`${item.name}-${i}`}>
          {item.name} não sai aqui: exige {notificationFor(item)}.
        </p>
      ))}
    </div>
  );
}
