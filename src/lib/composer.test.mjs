import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MAX_COMPOSER_ITEMS,
  appendItems,
  applyProtocol,
  buildItem,
  canEditItem,
  itemSummary,
  itemsToProtocol,
  parseItems,
  mergeStacks,
  prescriptionItemsFromFields,
  removeItem,
  renderItemBody,
  replaceItem,
  replaceWithItems,
  resolveTemplateText,
  seedFromDocument,
  seedFromTemplate,
  serializeItems,
  templatesForKind,
} from "./composer.ts";
import { ATESTADO_MOTIVOS, DEFAULT_TEMPLATES, DOCUMENT_CODE_RE, serializeDocumentFields } from "./documents.ts";

function stubRandom(bytes) {
  return {
    getRandomValues(array) {
      for (let i = 0; i < array.length; i += 1) array[i] = bytes[i % bytes.length];
      return array;
    },
  };
}

/** Fonte previsível mas que muda a cada chamada: códigos distintos e reproduzíveis. */
function sequence() {
  let n = 0;
  return {
    getRandomValues(array) {
      n += 1;
      for (let i = 0; i < array.length; i += 1) array[i] = (n * 7 + i) % 256;
      return array;
    },
  };
}

const ctx = {
  patient: { name: "Ana Beatriz Souza", cpf: "412.658.790-01", social_name: null },
  professional: { name: "Dra. Marina Costa", council: "CRM 123456-SP" },
  clinicName: "Plataforma Shinmed",
  date: "2026-09-16",
};

const templates = [
  { id: 1, kind: "atestado", subkind: "medico", name: "Atestado 3 dias", title: null, body: "Atestado de {{dias}} dias para {{paciente}} em {{data}}.", scope: "meu" },
  { id: 2, kind: "atestado", subkind: "comparecimento", name: "Comparecimento curto", title: "Comparecimento", body: "{{paciente}} esteve aqui das {{entrada}} às {{saida}}.", scope: "clinica" },
  { id: 3, kind: "encaminhamento", subkind: null, name: "Encaminho cardio", title: "Encaminhamento ao cardiologista", body: "Encaminho {{paciente}} a {{destino}}. {{historia}}", scope: "clinica" },
  { id: 4, kind: "orientacoes", subkind: null, name: "Pós-op", title: null, body: "Repouso, {{paciente}}.", scope: "outro" },
  {
    id: 9,
    kind: "protocolo",
    subkind: null,
    name: "Pós-consulta padrão",
    title: null,
    body: "",
    scope: "clinica",
    items: [
      { kind: "atestado", subkind: "medico", template_id: 1, title: null, fields: { dias: "2" } },
      { kind: "encaminhamento", subkind: null, template_id: 3, title: "Para o cardio", fields: { destino: "Cardiologia" } },
      { kind: "orientacoes", subkind: null, template_id: 404, title: null, fields: {} },
    ],
  },
];

// ---------- templates ----------

test("templatesForKind picks the models of the active kind and subkind, never protocolos", () => {
  assert.deepEqual(templatesForKind(templates, "atestado", "medico").map((t) => t.id), [1]);
  assert.deepEqual(templatesForKind(templates, "atestado", null).map((t) => t.id), [1]);
  assert.deepEqual(templatesForKind(templates, "atestado", "comparecimento").map((t) => t.id), [2]);
  assert.deepEqual(templatesForKind(templates, "encaminhamento", null).map((t) => t.id), [3]);
  assert.deepEqual(templatesForKind(templates, "laudo", null), []);
});

test("resolveTemplateText mirrors the server: saved model of the same kind, else the default", () => {
  assert.deepEqual(resolveTemplateText(templates, null, "atestado", "medico"), {
    template: DEFAULT_TEMPLATES["atestado.medico"],
    templateId: null,
  });
  const saved = resolveTemplateText(templates, 1, "atestado", "medico");
  assert.equal(saved.templateId, 1);
  assert.equal(saved.template.body, templates[0].body);
  // Sem título no modelo, o título padrão do tipo.
  assert.equal(saved.template.title, "Atestado médico");
  assert.equal(resolveTemplateText(templates, 3, "encaminhamento", null).template.title, "Encaminhamento ao cardiologista");
  // Modelo de outro tipo ou que não existe mais → padrão.
  assert.equal(resolveTemplateText(templates, 3, "atestado", "medico").templateId, null);
  assert.equal(resolveTemplateText(templates, 404, "laudo", null).templateId, null);
  assert.equal(resolveTemplateText(templates, 9, "orientacoes", null).templateId, null);
});

test("renderItemBody applies the CID rule through kind", () => {
  const body = "CID: {{cid}}";
  assert.equal(renderItemBody("atestado", body, { cid: "J03.9" }, ctx), "");
  assert.equal(renderItemBody("atestado", body, { cid: "J03.9", cid_consent: "1" }, ctx), "CID: J03.9");
  assert.equal(renderItemBody("encaminhamento", body, { cid: "J03.9" }, ctx), "CID: J03.9");
});

// ---------- items ----------

test("buildItem renders the model with the fields and context and stamps a code", () => {
  const item = buildItem({
    kind: "atestado",
    subkind: "medico",
    templateId: 1,
    templates,
    fields: { dias: " 3 ", cid: "" },
    ctx,
    random: stubRandom([0, 1, 2, 3, 4, 5, 6, 7]),
  });
  assert.deepEqual(item, {
    kind: "atestado",
    subkind: "medico",
    template_id: 1,
    title: "Atestado médico",
    body: "Atestado de 3 dias para Ana Beatriz Souza em 16/09/2026.",
    body_auto: "1",
    fields: { dias: "3" },
    code: "RNV-ABCD-EFGH",
  });
});

test("buildItem with a hand-written body keeps it and marks body_auto = 0; title falls back to the kind", () => {
  const item = buildItem({ kind: "laudo", templates, body: "  Texto meu.  ", ctx });
  assert.equal(item.body, "Texto meu.");
  assert.equal(item.body_auto, "0");
  assert.equal(item.title, "Relatório médico");
  assert.equal(item.subkind, null);
  assert.match(item.code, DOCUMENT_CODE_RE);
  // Título explícito vence, aparado e limitado.
  assert.equal(buildItem({ kind: "laudo", templates, title: `  ${"x".repeat(200)}  `, ctx }).title.length, 120);
});

test("seedFromDocument re-renders from the stored model with today's date and keeps the title", () => {
  const doc = {
    kind: "atestado",
    subkind: "medico",
    title: "Atestado — gripe",
    body: "Atestado de 3 dias para Ana Beatriz Souza em 01/01/2026.",
    fields: serializeDocumentFields({ template_id: 1, fields: { dias: "3" } }),
  };
  const [item, ...rest] = seedFromDocument(doc, templates, ctx, stubRandom([8, 9, 10, 11, 12, 13, 14, 15]));
  assert.equal(rest.length, 0);
  assert.equal(item.body, "Atestado de 3 dias para Ana Beatriz Souza em 16/09/2026.");
  assert.equal(item.title, "Atestado — gripe");
  assert.equal(item.template_id, 1);
  assert.equal(item.body_auto, "1");
  assert.deepEqual(item.fields, { dias: "3" });
  assert.equal(item.code, "RNV-JKLM-NPQR");
});

test("seedFromDocument falls back to the default model when the stored one is gone, and copies free text as is", () => {
  const [gone] = seedFromDocument(
    { kind: "atestado", subkind: "comparecimento", title: "Declaração", body: "velho", fields: serializeDocumentFields({ template_id: 404, fields: { entrada: "08:00", saida: "09:00" } }) },
    templates,
    ctx
  );
  assert.equal(gone.template_id, null);
  assert.match(gone.body, /compareceu a este serviço em 16\/09\/2026, das 08:00 às 09:00/);

  const [free] = seedFromDocument(
    { kind: "laudo", subkind: null, title: "Laudo de ontem", body: "Texto escrito à mão.", fields: null },
    templates,
    ctx
  );
  assert.equal(free.body, "Texto escrito à mão.");
  assert.equal(free.body_auto, "0");
  assert.equal(free.title, "Laudo de ontem");
  assert.equal(free.template_id, null);
});

test("applyProtocol turns each protocol item into a stack item with its own code", () => {
  const items = applyProtocol(templates[4].items, templates, ctx, sequence());
  assert.equal(items.length, 3);
  assert.deepEqual(
    items.map((i) => [i.kind, i.template_id, i.title]),
    [
      ["atestado", 1, "Atestado médico"],
      ["encaminhamento", 3, "Para o cardio"],
      // Modelo 404 não existe mais → padrão do tipo.
      ["orientacoes", null, "Orientações"],
    ]
  );
  assert.equal(items[0].body, "Atestado de 2 dias para Ana Beatriz Souza em 16/09/2026.");
  assert.equal(items[1].body, "Encaminho Ana Beatriz Souza a Cardiologia.");
  assert.match(items[2].body, /^Orientações para Ana Beatriz Souza/);
  assert.equal(new Set(items.map((i) => i.code)).size, 3);
  for (const item of items) assert.match(item.code, DOCUMENT_CODE_RE);
});

test("seedFromTemplate: a plain model seeds one item with the default fields; a protocolo seeds several", () => {
  const [single] = seedFromTemplate(templates[0], templates, ctx);
  assert.equal(single.template_id, 1);
  assert.deepEqual(single.fields, { dias: "1", motivo: ATESTADO_MOTIVOS[0] });
  assert.equal(single.body, "Atestado de 1 dias para Ana Beatriz Souza em 16/09/2026.");
  assert.equal(seedFromTemplate(templates[4], templates, ctx).length, 3);
  assert.deepEqual(seedFromTemplate({ ...templates[4], items: undefined }, templates, ctx), []);
});

test("appendItems respects the limit and never repeats a code", () => {
  const base = buildItem({ kind: "laudo", templates, ctx, random: stubRandom([0, 1, 2, 3, 4, 5, 6, 7]) });
  const clash = buildItem({ kind: "orientacoes", templates, ctx, random: stubRandom([0, 1, 2, 3, 4, 5, 6, 7]) });
  assert.equal(base.code, clash.code);
  const stack = appendItems([base], [clash], stubRandom([8, 9, 10, 11, 12, 13, 14, 15]));
  assert.equal(stack.length, 2);
  assert.equal(stack[1].code, "RNV-JKLM-NPQR");
  assert.equal(stack[1].kind, "orientacoes");

  const many = Array.from({ length: MAX_COMPOSER_ITEMS + 3 }, () => buildItem({ kind: "laudo", templates, ctx }));
  assert.equal(appendItems([], many).length, MAX_COMPOSER_ITEMS);
  assert.equal(appendItems(many.slice(0, MAX_COMPOSER_ITEMS), [base]).length, MAX_COMPOSER_ITEMS);
});

test("replaceItem and removeItem work by code and leave the rest untouched", () => {
  const a = buildItem({ kind: "laudo", templates, ctx, random: stubRandom([0, 1, 2, 3, 4, 5, 6, 7]) });
  const b = buildItem({ kind: "orientacoes", templates, ctx, random: stubRandom([8, 9, 10, 11, 12, 13, 14, 15]) });
  const edited = { ...a, title: "Outro título" };
  assert.deepEqual(replaceItem([a, b], a.code, edited), [edited, b]);
  assert.deepEqual(removeItem([a, b], a.code), [b]);
  assert.deepEqual(removeItem([a, b], "RNV-ZZZZ-ZZZZ"), [a, b]);
});

// ---------- serialization ----------

test("serializeItems/parseItems round-trip the posted shape exactly", () => {
  const item = buildItem({
    kind: "encaminhamento",
    templateId: 3,
    templates,
    fields: { destino: "Cardiologia", cid: "I10", bogus: "x" },
    ctx,
    random: stubRandom([0, 1, 2, 3, 4, 5, 6, 7]),
  });
  const json = serializeItems([item]);
  assert.deepEqual(JSON.parse(json), [
    {
      kind: "encaminhamento",
      subkind: null,
      template_id: 3,
      title: "Encaminhamento ao cardiologista",
      body: "Encaminho Ana Beatriz Souza a Cardiologia.",
      body_auto: "1",
      fields: { destino: "Cardiologia", cid: "I10" },
      code: "RNV-ABCD-EFGH",
    },
  ]);
  assert.deepEqual(parseItems(json), [item]);
});

test("parseItems tolerates garbage, skips unknown kinds, fixes codes and caps the list", () => {
  assert.deepEqual(parseItems(""), []);
  assert.deepEqual(parseItems(null), []);
  assert.deepEqual(parseItems("{nope"), []);
  assert.deepEqual(parseItems("42"), []);
  assert.deepEqual(parseItems(JSON.stringify([{ kind: "receita", title: "x" }])), []);

  const fixed = parseItems(
    JSON.stringify({
      items: [
        { kind: "atestado", subkind: "qualquer", body: "  a  ", body_auto: "0", fields: { cid_consent: "on" }, code: "RNV-ABC0-EFGH" },
        { kind: "laudo", title: "", body: "b", code: "RNV-ABCD-EFGH", template_id: 0 },
        { kind: "laudo", body: "c", code: "RNV-ABCD-EFGH", template_id: 5, body_auto: "sim" },
      ],
    }),
    sequence()
  );
  assert.equal(fixed.length, 3);
  assert.equal(fixed[0].subkind, "medico");
  assert.equal(fixed[0].body, "a");
  assert.equal(fixed[0].body_auto, "0");
  assert.deepEqual(fixed[0].fields, { cid_consent: "1" });
  assert.match(fixed[0].code, DOCUMENT_CODE_RE);
  assert.notEqual(fixed[0].code, "RNV-ABC0-EFGH");
  assert.equal(fixed[1].title, "Relatório médico");
  assert.equal(fixed[1].code, "RNV-ABCD-EFGH");
  assert.equal(fixed[1].template_id, null);
  // Código repetido: o segundo ganha outro.
  assert.notEqual(fixed[2].code, "RNV-ABCD-EFGH");
  assert.equal(fixed[2].template_id, 5);
  assert.equal(fixed[2].body_auto, "1");

  const tooMany = Array.from({ length: MAX_COMPOSER_ITEMS + 5 }, () => ({ kind: "laudo", body: "x" }));
  assert.equal(parseItems(JSON.stringify(tooMany)).length, MAX_COMPOSER_ITEMS);
});

test("itemsToProtocol keeps kind, model, title and fields — never body or code", () => {
  const item = buildItem({ kind: "atestado", templateId: 1, templates, fields: { dias: "2" }, ctx });
  assert.deepEqual(itemsToProtocol([item, { ...item, title: "  " }]), [
    { kind: "atestado", subkind: "medico", template_id: 1, title: "Atestado médico", fields: { dias: "2" } },
    { kind: "atestado", subkind: "medico", template_id: 1, title: null, fields: { dias: "2" } },
  ]);
});

test("itemSummary flattens whitespace and cuts at a word boundary", () => {
  assert.equal(itemSummary("Curto.\n\nMesmo."), "Curto. Mesmo.");
  const long = "Atesto, para os devidos fins, que Ana Beatriz Souza esteve sob meus cuidados nesta data e precisa de repouso.";
  const summary = itemSummary(long, 60);
  assert.ok(summary.length <= 61, summary);
  assert.ok(summary.endsWith("…"));
  assert.doesNotMatch(summary, / …$/);
  assert.equal(itemSummary("x".repeat(100), 20), `${"x".repeat(20)}…`);
});

/* ---------- Receituário: Renovar, protocolo, Editar e rascunho (revisão de 29/11/2026) ---------- */

const amoxicilina = {
  name: "Amoxicilina 500 mg",
  concentration: "500 mg",
  tarja: "vermelha_retida",
  quantity: "21 cápsulas",
  posology: "Tomar 1 cápsula de 8 em 8 horas por 7 dias",
  route: "Via oral",
  continuous: false,
};
const dipirona = {
  name: "Dipirona 500 mg",
  concentration: "500 mg",
  tarja: "livre",
  quantity: "1 caixa",
  posology: "Tomar 1 comprimido de 6 em 6 horas se dor",
  route: "Via oral",
  continuous: false,
};
const rxFields = (...items) => ({ medicamentos: JSON.stringify(items) });

test("Renovar um receituário refaz o papel a partir da lista, com texto (antes saía vazio e a emissão recusava)", () => {
  const doc = {
    kind: "receituario",
    subkind: null,
    title: "Receituário de Controle Especial",
    body: "1) Amoxicilina 500 mg — 21 cápsulas",
    fields: serializeDocumentFields({ template_id: null, fields: rxFields(amoxicilina) }),
  };
  const items = seedFromDocument(doc, templates, ctx, sequence());
  assert.equal(items.length, 1);
  const [item] = items;
  assert.equal(item.kind, "receituario");
  // Antimicrobiano não é Controle Especial (RDC 471/2021): o Renovar corrige o papel antigo.
  assert.equal(item.title, "Receita sujeita à retenção");
  assert.equal(item.body_auto, "0");
  assert.equal(item.body, "1) Amoxicilina 500 mg — 21 cápsulas\n   Tomar 1 cápsula de 8 em 8 horas por 7 dias. Via oral.");
  assert.equal(JSON.parse(item.fields.medicamentos)[0].name, "Amoxicilina 500 mg");
  assert.match(item.code, DOCUMENT_CODE_RE);
});

test("Renovar refaz a separação legal: uma lista misturada volta em dois papéis", () => {
  const doc = {
    kind: "receituario",
    subkind: null,
    title: "Receituário",
    body: "",
    fields: serializeDocumentFields({ template_id: null, fields: rxFields(amoxicilina, dipirona) }),
  };
  const items = seedFromDocument(doc, templates, ctx, sequence());
  assert.deepEqual(items.map((i) => i.title), ["Receituário simples", "Receita sujeita à retenção"]);
  assert.equal(new Set(items.map((i) => i.code)).size, 2);
});

test("receituário antigo, sem lista, renova com o texto que tinha", () => {
  const [item] = seedFromDocument(
    { kind: "receituario", subkind: null, title: "Receituário", body: "Dipirona 500 mg, 1 cp 6/6 h.", fields: null },
    templates,
    ctx
  );
  assert.equal(item.body, "Dipirona 500 mg, 1 cp 6/6 h.");
  assert.equal(item.body_auto, "0");
  assert.equal(canEditItem(item), false, "sem lista não há o que abrir no Editar");
});

test("protocolo com receituário: o item volta da lista, com texto", () => {
  const items = applyProtocol(
    [
      { kind: "atestado", subkind: "medico", template_id: 1, title: null, fields: { dias: "2" } },
      { kind: "receituario", subkind: null, template_id: null, title: "Receituário simples", fields: rxFields(dipirona) },
    ],
    templates,
    ctx,
    sequence()
  );
  assert.equal(items.length, 2);
  assert.equal(items[1].kind, "receituario");
  assert.match(items[1].body, /Dipirona 500 mg — 1 caixa/);
  assert.equal(items[1].body_auto, "0");
});

test("prescriptionItemsFromFields: sem lista legível, nada", () => {
  assert.deepEqual(prescriptionItemsFromFields({}), []);
  assert.deepEqual(prescriptionItemsFromFields({ medicamentos: "lixo" }), []);
  assert.equal(canEditItem({ kind: "receituario", fields: rxFields(dipirona) }), true);
  assert.equal(canEditItem({ kind: "atestado", fields: {} }), true);
});

test("Editar um receituário troca o item no mesmo lugar, mesmo que agora saia em dois papéis", () => {
  const random = sequence();
  const atestado = buildItem({ kind: "atestado", subkind: "medico", templateId: 1, templates, fields: { dias: "1" }, ctx, random });
  const [receita] = prescriptionItemsFromFields(rxFields(dipirona), random);
  const laudo = buildItem({ kind: "laudo", templates, body: "Laudo.", ctx, random });
  const stack = [atestado, receita, laudo];

  const refeitos = prescriptionItemsFromFields(rxFields(dipirona, amoxicilina), random);
  const next = replaceWithItems(stack, receita.code, refeitos, random);
  assert.deepEqual(next.map((i) => i.kind), ["atestado", "receituario", "receituario", "laudo"]);
  assert.equal(next[1].code, receita.code, "o primeiro papel herda o código que o médico via");
  assert.equal(new Set(next.map((i) => i.code)).size, 4);
  assert.equal(next.filter((i) => i.title === "Receituário simples").length, 1, "nada de receita duplicada");

  // O item saiu da pilha no meio da edição: os papéis entram no fim.
  const semReceita = replaceWithItems([atestado, laudo], receita.code, refeitos, random);
  assert.equal(semReceita.length, 4);
  // Nunca tira outro documento para caber.
  const cheia = Array.from({ length: MAX_COMPOSER_ITEMS }, (_, i) => (i === 3 ? receita : { ...laudo, code: `RNV-AAAA-AA${"23456789ABCD"[i]}${"23456789ABCD"[i]}` }));
  const trocada = replaceWithItems(cheia, receita.code, refeitos, random);
  assert.equal(trocada.length, MAX_COMPOSER_ITEMS);
  assert.equal(trocada.filter((i) => i.kind === "laudo").length, MAX_COMPOSER_ITEMS - 1);
});

test("mergeStacks: reabrir um rascunho depois de um F5 não dobra a pilha", () => {
  const random = sequence();
  const a = buildItem({ kind: "laudo", templates, body: "A.", ctx, random });
  const b = buildItem({ kind: "laudo", templates, body: "B.", ctx, random });
  const seed = buildItem({ kind: "laudo", templates, body: "Semente.", ctx, random });
  // Primeira abertura: a pilha da tela só tem a semente da URL.
  assert.deepEqual(mergeStacks([a, b], [seed]).map((i) => i.body), ["A.", "B.", "Semente."]);
  // Depois do F5 a pilha guardada já tem os itens do rascunho: entram uma vez só.
  assert.deepEqual(mergeStacks([a, b], [a, b, seed]).map((i) => i.body), ["A.", "B.", "Semente."]);
});

test("protocolo não leva o que é do paciente de hoje — nem ao salvar, nem ao aplicar um antigo", () => {
  const encaminhamento = buildItem({
    kind: "encaminhamento",
    templateId: 3,
    templates,
    fields: { destino: "Infectologia", cid: "B24", motivo: "Seguimento", historia: "HIV em TARV desde 2019", conduta: "TARV" },
    ctx,
  });
  const atestado = buildItem({ kind: "atestado", templateId: 1, templates, fields: { dias: "3", motivo: ATESTADO_MOTIVOS[1], cid: "J11" }, ctx });
  const acompanhante = buildItem({ kind: "atestado", subkind: "acompanhante", templates, fields: { acompanhante: "João", entrada: "08:00" }, ctx });
  const saved = itemsToProtocol([encaminhamento, atestado, acompanhante]);
  assert.deepEqual(saved.map((item) => item.fields), [
    { destino: "Infectologia" },
    { dias: "3", motivo: ATESTADO_MOTIVOS[1] },
    {},
  ]);
  // Motivo escrito à mão (o "Outro") é do paciente: fica de fora.
  const outro = buildItem({ kind: "atestado", templateId: 1, templates, fields: { dias: "1", motivo: "Crise de ansiedade" }, ctx });
  assert.deepEqual(itemsToProtocol([outro])[0].fields, { dias: "1" });

  // Um protocolo guardado antes da regra ainda traz a história: aplicar não a repassa.
  const old = [{ kind: "encaminhamento", subkind: null, template_id: 3, title: null, fields: { destino: "Cardiologia", historia: "Dor torácica de outro paciente", cid: "I20" } }];
  const [applied] = applyProtocol(old, templates, ctx, sequence());
  assert.equal(applied.fields.historia, undefined);
  assert.equal(applied.fields.cid, undefined);
  assert.equal(applied.fields.destino, "Cardiologia");
  assert.doesNotMatch(applied.body, /outro paciente/);
});
