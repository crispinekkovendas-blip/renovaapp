import {
  DOCUMENT_CODE_RE,
  MAX_PROTOCOL_ITEMS,
  buildTemplateVars,
  defaultFieldValues,
  defaultTemplate,
  documentTitle,
  fieldsFor,
  generateDocumentCode,
  isDocumentKind,
  normalizeFieldValues,
  normalizeSubkind,
  parseDocumentFields,
  protocolFields,
  renderTemplate,
} from "./documents.ts";
import type {
  AtestadoSubkind,
  DocumentFieldValues,
  DocumentKind,
  ProtocolItem,
  RandomSource,
  TemplateKind,
  TemplateText,
} from "./documents.ts";
import {
  parseItems as parsePrescriptionItems,
  printableDocuments,
  serializeItems as serializePrescription,
} from "./prescription.ts";
import type { PrescriptionDocument, PrescriptionItem } from "./prescription.ts";

/**
 * A pilha do "Emitir documentos": os itens que o compositor monta no
 * navegador e manda de uma vez para `emitDocumentsAction`. Só funções puras
 * — o estado em React fica em emit-composer.tsx e a persistência (sessionStorage)
 * vem depois. Cada item é serializável como está: `serializeItems` é o JSON
 * que vai no campo `items` do formulário e `parseItems` o lê de volta, no
 * servidor e no navegador, tolerando lixo.
 */

export interface ComposerItem {
  kind: DocumentKind;
  subkind: AtestadoSubkind | null;
  /** Modelo salvo usado; null = padrão do tipo. */
  template_id: number | null;
  title: string;
  body: string;
  /** "1" = o texto segue o modelo (o servidor refaz com a data e o profissional escolhidos); "0" = editado à mão. */
  body_auto: "0" | "1";
  fields: DocumentFieldValues;
  /** RNV-XXXX-XXXX, gerado no navegador desde o primeiro clique; o servidor troca se colidir. */
  code: string;
}

/** Modelo como o compositor o recebe da página (inclusive protocolos, já com os itens lidos). */
export interface ComposerTemplate {
  id: number;
  kind: TemplateKind;
  subkind: string | null;
  name: string;
  title: string | null;
  body: string;
  scope: "clinica" | "meu" | "outro";
  /** Só em protocolos. */
  items?: ProtocolItem[];
  /** Só em protocolos de receituário (kind "receituario"), já lidos no servidor. */
  medications?: PrescriptionItem[];
}

/** O que `renderTemplate` precisa além dos campos: quem, onde e quando. */
export interface RenderContext {
  patient: { name: string; cpf?: string | null; social_name?: string | null };
  professional: { name: string; council?: string | null } | null;
  clinicName: string;
  /** YYYY-MM-DD */
  date: string;
}

export const MAX_COMPOSER_ITEMS = MAX_PROTOCOL_ITEMS;

/** Modelos (não protocolos) que servem ao editor de um tipo/subtipo. */
export function templatesForKind(
  templates: ReadonlyArray<ComposerTemplate>,
  kind: DocumentKind,
  subkind: string | null | undefined
): ComposerTemplate[] {
  const sub = normalizeSubkind(kind, subkind);
  return templates.filter((t) => t.kind === kind && normalizeSubkind(kind, t.subkind) === sub);
}

/** Modelo salvo (se ainda existe e é do mesmo tipo) ou o padrão do tipo — a mesma regra do servidor. */
export function resolveTemplateText(
  templates: ReadonlyArray<ComposerTemplate>,
  templateId: number | null | undefined,
  kind: DocumentKind,
  subkind: string | null | undefined
): { template: TemplateText; templateId: number | null } {
  const fallback = defaultTemplate(kind, subkind);
  if (!templateId) return { template: fallback, templateId: null };
  const saved = templates.find((t) => t.id === templateId);
  if (!saved || saved.kind !== kind) return { template: fallback, templateId: null };
  return { template: { title: saved.title?.trim() || fallback.title, body: saved.body }, templateId: saved.id };
}

export function renderItemBody(
  kind: DocumentKind,
  templateBody: string,
  fields: DocumentFieldValues,
  ctx: RenderContext
): string {
  return renderTemplate(
    templateBody,
    buildTemplateVars({
      patient: ctx.patient,
      professional: ctx.professional,
      clinicName: ctx.clinicName,
      date: ctx.date,
      fields,
      kind,
    })
  );
}

export interface NewItemInput {
  kind: DocumentKind;
  subkind?: string | null;
  templateId?: number | null;
  templates: ReadonlyArray<ComposerTemplate>;
  /** Campos como estão (sem misturar defaults): o que o item guarda é o que o servidor recebe. */
  fields?: DocumentFieldValues | null;
  /** Título fixado; vazio = o do modelo. */
  title?: string | null;
  /** Texto editado à mão (`body_auto = "0"`); vazio = o texto do modelo com os campos. */
  body?: string | null;
  ctx: RenderContext;
  random?: RandomSource;
}

/** Um item pronto para a pilha, com código novo. */
export function buildItem(input: NewItemInput): ComposerItem {
  const kind = input.kind;
  const subkind = normalizeSubkind(kind, input.subkind);
  const { template, templateId } = resolveTemplateText(input.templates, input.templateId ?? null, kind, subkind);
  const fields = normalizeFieldValues(input.fields ?? {});
  const manual = input.body?.trim() ? input.body.trim() : null;
  const body = manual ?? renderItemBody(kind, template.body, fields, input.ctx);
  const title = input.title?.trim().slice(0, 120) || template.title || documentTitle(kind, subkind);
  return {
    kind,
    subkind,
    template_id: templateId,
    title,
    body,
    body_auto: manual ? "0" : "1",
    fields,
    code: generateDocumentCode(input.random),
  };
}

/* ---------- Receituário na pilha ---------- */

/**
 * O receituário vira **vários** itens: a Portaria SVS/MS 344/98 não deixa
 * dipirona e amoxicilina no mesmo papel, e a tarja preta nem entra
 * (`printableDocuments` já a exclui). Cada documento ganha o seu código.
 */
export function prescriptionToItems(
  docs: ReadonlyArray<PrescriptionDocument>,
  newCode: () => string
): ComposerItem[] {
  return docs.map((doc): ComposerItem => ({
    kind: "receituario",
    subkind: null,
    template_id: null,
    title: doc.label,
    body: doc.body,
    // O corpo é derivado da lista; o servidor não deve refazê-lo por modelo.
    body_auto: "0",
    fields: { medicamentos: serializePrescription(doc.items) },
    code: newCode(),
  }));
}

/** A lista de medicamentos guardada num item ou documento de receituário ([] se não houver). */
export function prescriptionOf(fields: DocumentFieldValues | null | undefined): PrescriptionItem[] {
  return parsePrescriptionItems(fields?.medicamentos);
}

/**
 * O receituário é uma lista, não um texto: renovar ou aplicar um protocolo
 * refaz os papéis a partir de `fields.medicamentos`, com a separação legal
 * (simples × controle especial) feita de novo. Sem lista legível, [].
 */
export function prescriptionItemsFromFields(
  fields: DocumentFieldValues | null | undefined,
  random?: RandomSource
): ComposerItem[] {
  return prescriptionToItems(printableDocuments(prescriptionOf(fields)), () => generateDocumentCode(random));
}

/** "Editar" só existe onde há o que editar: um receituário sem a lista (antigo) não abre vazio. */
export function canEditItem(item: Pick<ComposerItem, "kind" | "fields">): boolean {
  return item.kind !== "receituario" || prescriptionOf(item.fields).length > 0;
}

/**
 * "Renovar": o mesmo documento de novo, com a data de hoje. Se o original
 * guardou modelo e campos, o texto é refeito (o modelo se ainda existir,
 * senão o padrão do tipo); senão o texto vai como está. O título é mantido.
 * O receituário volta da lista de medicamentos — um papel por tipo de
 * receita —, não de um modelo (receituário não tem modelo de texto).
 */
export function seedFromDocument(
  doc: { kind: DocumentKind; subkind: string | null; title: string; body: string; fields: string | null },
  templates: ReadonlyArray<ComposerTemplate>,
  ctx: RenderContext,
  random?: RandomSource
): ComposerItem[] {
  const stored = parseDocumentFields(doc.fields);
  if (doc.kind === "receituario") {
    const fromList = prescriptionItemsFromFields(stored?.fields, random);
    if (fromList.length > 0) return fromList;
    // Receituário antigo, sem a lista: o texto vai como estava.
    return [buildItem({ kind: doc.kind, subkind: doc.subkind, templates, title: doc.title, body: doc.body, ctx, random })];
  }
  if (stored) {
    return [
      buildItem({
        kind: doc.kind,
        subkind: doc.subkind,
        templateId: stored.template_id,
        templates,
        fields: stored.fields,
        title: doc.title,
        ctx,
        random,
      }),
    ];
  }
  return [buildItem({ kind: doc.kind, subkind: doc.subkind, templates, title: doc.title, body: doc.body, ctx, random })];
}

/**
 * Cada item do protocolo vira um item da pilha, com o modelo de então (ou o
 * padrão) e código novo; um receituário do protocolo volta da sua lista.
 */
export function applyProtocol(
  items: ReadonlyArray<ProtocolItem>,
  templates: ReadonlyArray<ComposerTemplate>,
  ctx: RenderContext,
  random?: RandomSource
): ComposerItem[] {
  return items
    .flatMap((item): ComposerItem[] => {
      if (item.kind === "receituario") {
        const fromList = prescriptionItemsFromFields(item.fields, random);
        if (fromList.length > 0) return fromList;
      }
      return [
        buildItem({
          kind: item.kind,
          subkind: item.subkind,
          templateId: item.template_id,
          templates,
          // Os campos padrão do tipo, e por cima só os gerais do protocolo: um protocolo
          // salvo antes de 01/12/2026 pode trazer a história ou o CID de outro paciente.
          fields: { ...defaultFieldValues(fieldsFor(item.kind, item.subkind)), ...protocolFields(item.kind, item.fields) },
          title: item.title,
          ctx,
          random,
        }),
      ];
    })
    .slice(0, MAX_COMPOSER_ITEMS);
}

/** Um modelo comum vira um item com os campos padrão; um protocolo, vários. */
export function seedFromTemplate(
  template: ComposerTemplate,
  templates: ReadonlyArray<ComposerTemplate>,
  ctx: RenderContext,
  random?: RandomSource
): ComposerItem[] {
  if (template.kind === "protocolo") return applyProtocol(template.items ?? [], templates, ctx, random);
  const kind = template.kind;
  const subkind = normalizeSubkind(kind, template.subkind);
  return [
    buildItem({
      kind,
      subkind,
      templateId: template.id,
      templates,
      fields: defaultFieldValues(fieldsFor(kind, subkind)),
      ctx,
      random,
    }),
  ];
}

/** Acrescenta à pilha respeitando o limite e sem repetir código (um repetido ganha outro). */
export function appendItems(
  stack: ReadonlyArray<ComposerItem>,
  additions: ReadonlyArray<ComposerItem>,
  random?: RandomSource
): ComposerItem[] {
  const out = [...stack];
  const seen = new Set(stack.map((item) => item.code));
  for (const item of additions) {
    if (out.length >= MAX_COMPOSER_ITEMS) break;
    let code = item.code;
    while (seen.has(code)) code = generateDocumentCode(random);
    seen.add(code);
    out.push(code === item.code ? item : { ...item, code });
  }
  return out;
}

/**
 * Junta uma pilha guardada (rascunho, sessionStorage) com a que já está na
 * tela: o que tem o mesmo código é o mesmo documento e entra uma vez só.
 * Sem isso, reabrir um rascunho depois de um F5 dobrava a pilha.
 */
export function mergeStacks(
  base: ReadonlyArray<ComposerItem>,
  current: ReadonlyArray<ComposerItem>,
  random?: RandomSource
): ComposerItem[] {
  const known = new Set(base.map((item) => item.code));
  return appendItems(
    base,
    current.filter((item) => !known.has(item.code)),
    random
  );
}

export function replaceItem(
  stack: ReadonlyArray<ComposerItem>,
  code: string,
  next: ComposerItem
): ComposerItem[] {
  return stack.map((item) => (item.code === code ? next : item));
}

/**
 * "Editar" de um receituário: os papéis refeitos tomam o lugar do item, na
 * mesma posição — podem ser dois, se entrou um medicamento de controle
 * especial. O primeiro herda o código que o médico já via. Sem o item na
 * pilha (foi removido no meio), acrescenta. Nunca tira outro documento para
 * caber: o que passa do limite fica de fora (a tela não deixa chegar aqui).
 */
export function replaceWithItems(
  stack: ReadonlyArray<ComposerItem>,
  code: string | null,
  next: ReadonlyArray<ComposerItem>,
  random?: RandomSource
): ComposerItem[] {
  const at = code ? stack.findIndex((item) => item.code === code) : -1;
  if (at < 0) return appendItems(stack, next, random);
  const others = stack.filter((_, i) => i !== at);
  const seen = new Set(others.map((item) => item.code));
  const fresh: ComposerItem[] = [];
  next.slice(0, Math.max(0, MAX_COMPOSER_ITEMS - others.length)).forEach((item, i) => {
    let itemCode = i === 0 ? stack[at].code : item.code;
    while (seen.has(itemCode)) itemCode = generateDocumentCode(random);
    seen.add(itemCode);
    fresh.push(itemCode === item.code ? item : { ...item, code: itemCode });
  });
  return [...stack.slice(0, at), ...fresh, ...stack.slice(at + 1)];
}

export function removeItem(stack: ReadonlyArray<ComposerItem>, code: string): ComposerItem[] {
  return stack.filter((item) => item.code !== code);
}

function positiveInt(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : null;
}

function parseItem(raw: unknown): Omit<ComposerItem, "code"> & { code: string | null } | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (!isDocumentKind(obj.kind)) return null;
  const kind = obj.kind;
  const subkind = normalizeSubkind(kind, obj.subkind);
  const title = typeof obj.title === "string" ? obj.title.trim().slice(0, 120) : "";
  const body = typeof obj.body === "string" ? obj.body.replace(/\r\n?/g, "\n").trim() : "";
  const code = typeof obj.code === "string" && DOCUMENT_CODE_RE.test(obj.code) ? obj.code : null;
  return {
    kind,
    subkind,
    template_id: positiveInt(obj.template_id),
    title: title || documentTitle(kind, subkind),
    body,
    body_auto: obj.body_auto === "0" ? "0" : "1",
    fields: normalizeFieldValues(obj.fields as Record<string, unknown> | undefined),
    code,
  };
}

/** O JSON do campo `items` do formulário — exatamente o formato de `ComposerItem`. */
export function serializeItems(items: ReadonlyArray<ComposerItem>): string {
  return JSON.stringify(
    items.slice(0, MAX_COMPOSER_ITEMS).map((item) => ({
      kind: item.kind,
      subkind: item.subkind,
      template_id: item.template_id,
      title: item.title,
      body: item.body,
      body_auto: item.body_auto,
      fields: normalizeFieldValues(item.fields),
      code: item.code,
    }))
  );
}

/**
 * Lê a pilha de volta (servidor e navegador). Tolerante: lixo → [], item sem
 * tipo válido é pulado, excesso é cortado, código inválido ou repetido ganha
 * um novo. O texto pode vir vazio (`body_auto = "1"` refaz no servidor).
 */
export function parseItems(json: string | null | undefined, random?: RandomSource): ComposerItem[] {
  if (!json) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return [];
  }
  const list = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object" && Array.isArray((parsed as { items?: unknown }).items)
      ? (parsed as { items: unknown[] }).items
      : [];
  const seen = new Set<string>();
  const out: ComposerItem[] = [];
  for (const raw of list) {
    if (out.length >= MAX_COMPOSER_ITEMS) break;
    const item = parseItem(raw);
    if (!item) continue;
    let code = item.code;
    while (!code || seen.has(code)) code = generateDocumentCode(random);
    seen.add(code);
    out.push({ ...item, code });
  }
  return out;
}

/**
 * O que "Salvar como protocolo" guarda de cada item: tipo, modelo, título e
 * os campos gerais (`protocolFields`) — nunca o texto, o código nem o que é
 * do paciente de hoje.
 */
export function itemsToProtocol(items: ReadonlyArray<ComposerItem>): ProtocolItem[] {
  return items.slice(0, MAX_PROTOCOL_ITEMS).map((item) => ({
    kind: item.kind,
    subkind: item.subkind,
    template_id: item.template_id,
    title: item.title.trim() || null,
    fields: protocolFields(item.kind, normalizeFieldValues(item.fields)),
  }));
}

/** Primeira linha do texto, curta, para a pilha ("Atesto, para os devidos fins, que…"). */
export function itemSummary(body: string, max = 90): string {
  const flat = body.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}
