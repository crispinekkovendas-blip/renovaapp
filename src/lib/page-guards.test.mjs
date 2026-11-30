import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * O layout não protege a página: numa requisição RSC (`RSC: 1`) o Next manda o
 * que a página renderizou mesmo quando o layout redireciona para o login (foi
 * assim em produção até 29/11/2026: a lista de pacientes saía sem login). Por
 * isso cada página de src/app/(app) confere o acesso sozinha, antes de ler o
 * banco, e o middleware barra quem não tem sessão. Estes testes cobram as duas
 * coisas.
 */

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const APP = path.join(ROOT, "src", "app", "(app)");

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });
}

const rel = (file) => path.relative(APP, file).split(path.sep).join("/");
const pages = walk(APP).filter((file) => path.basename(file) === "page.tsx");

/** Páginas que não renderizam nada (o slot vazio do pop-up). */
const NO_CONTENT = new Set(["@modal/[...catchAll]/page.tsx"]);

const GUARD = /\brequire(?:Session|Role)\(|if \(!session \|\| session\.role !== "admin"\) redirect\(/;
const ROLE_GUARD = /\brequireRole\(|if \(!session \|\| session\.role !== "admin"\) redirect\(/;
/**
 * Consulta ao banco: tem de vir depois da guarda. (A guarda dentro de um
 * Promise.all só com params/searchParams vale: se ela falha, nada é mostrado.)
 */
const DATA = /sql`|sql</;

test("há páginas para conferir (o caminho do teste está certo)", () => {
  assert.ok(pages.length > 30, `só ${pages.length} páginas achadas em ${APP}`);
});

test("toda página do app confere a sessão por conta própria", () => {
  const missing = pages.filter((file) => !NO_CONTENT.has(rel(file)) && !GUARD.test(fs.readFileSync(file, "utf8")));
  assert.deepEqual(missing.map(rel), []);
});

test("a guarda vem antes de qualquer leitura do banco", () => {
  const late = [];
  for (const file of pages) {
    if (NO_CONTENT.has(rel(file))) continue;
    const text = fs.readFileSync(file, "utf8");
    const body = text.slice(text.indexOf("export default"));
    const guard = body.search(GUARD);
    const data = body.search(DATA);
    if (guard >= 0 && data >= 0 && data < guard) late.push(rel(file));
  }
  assert.deepEqual(late, []);
});

test("página de seção com perfil restrito confere o perfil, não só a sessão", () => {
  const wrong = [];
  for (const file of pages) {
    let dir = path.dirname(file);
    let restricted = false;
    while (dir.startsWith(APP) && dir !== APP) {
      const layout = path.join(dir, "layout.tsx");
      if (fs.existsSync(layout) && /\brequireRole\(/.test(fs.readFileSync(layout, "utf8"))) restricted = true;
      dir = path.dirname(dir);
    }
    if (restricted && !ROLE_GUARD.test(fs.readFileSync(file, "utf8"))) wrong.push(rel(file));
  }
  assert.deepEqual(wrong, []);
});

test("o middleware cobre toda seção de src/app/(app)", () => {
  const middleware = fs.readFileSync(path.join(ROOT, "src", "middleware.ts"), "utf8");
  const sections = fs
    .readdirSync(APP, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith("@") && !entry.name.startsWith("("))
    .map((entry) => entry.name);
  assert.ok(sections.includes("pacientes"));
  const missing = sections.filter((name) => !middleware.includes(`"/${name}/:path*"`));
  assert.deepEqual(missing, []);
});
