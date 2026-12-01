// O conteúdo privado do Renova (guias licenciados e o trabalho clínico da
// clínica) mora no Supabase, tabela private_files — nunca no GitHub, que é
// público. A lista está em files.json (os mesmos caminhos estão no .gitignore).
//
//   node scripts/content/sync.mjs pull     grava no disco o que mudou no banco (roda antes de todo build)
//   node scripts/content/sync.mjs push     envia ao banco o que mudou no disco
//   node scripts/content/sync.mjs status   compara disco e banco, sem mexer
//   … --force                              pull: o banco vence; push: o disco vence
//
// Nenhum lado apaga edição do outro sem querer (plan.mjs): .content-sync.json
// guarda a sha da última versão em comum de cada arquivo, e só é sobrescrito
// quem não mudou desde ela. Edição local não enviada fica no disco (o build
// usa ela e avisa); banco mais novo que o disco recusa o push. Antes de
// sobrescrever, a versão de antes vai para .content-backup/<data-hora>/.
// Os dois ficam fora do git.
//
// Banco: CONTENT_DATABASE_URL, senão DATABASE_URL, senão o do .env.local. Sem
// banco, o pull aceita os arquivos que já estão no disco (máquina de quem edita).
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";
import { describeState, planPull, planPush } from "./plan.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const FILES = JSON.parse(readFileSync(join(ROOT, "scripts/content/files.json"), "utf8"));
const STATE_FILE = join(ROOT, ".content-sync.json");
const mode = process.argv[2] ?? "status";
const force = process.argv.includes("--force");
// No build da Vercel e no CI o banco é a fonte: o disco não tem edição de ninguém.
const trustDb = Boolean(process.env.VERCEL || process.env.CI);
if (!["pull", "push", "status"].includes(mode)) {
  console.error("uso: node scripts/content/sync.mjs pull|push|status [--force]");
  process.exit(1);
}

function databaseUrl() {
  const fromEnv = process.env.CONTENT_DATABASE_URL?.trim() || process.env.DATABASE_URL?.trim();
  if (fromEnv) return fromEnv;
  const file = join(ROOT, ".env.local");
  if (!existsSync(file)) return null;
  const m = /^(?:CONTENT_DATABASE_URL|DATABASE_URL)=(.*)$/m.exec(readFileSync(file, "utf8"));
  return m ? m[1].trim().replace(/^["']|["']$/g, "") : null;
}

const sha = (text) => createHash("sha256").update(text, "utf8").digest("hex");
const local = (path) => (existsSync(join(ROOT, path)) ? readFileSync(join(ROOT, path), "utf8") : null);

function readState() {
  try {
    const parsed = JSON.parse(readFileSync(STATE_FILE, "utf8"));
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

// Uma pasta por execução: .content-backup/2026-11-30T14-05-09/{disco|banco}/<caminho>.
const stamp = new Date().toISOString().slice(0, 19).replace(/:/g, "-");
function backup(side, path, content) {
  const target = join(ROOT, ".content-backup", stamp, side, path);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, content);
}

const url = databaseUrl();
if (!url) {
  const missing = FILES.filter((p) => local(p) === null);
  if (mode === "pull" && !missing.length) {
    console.log("conteúdo privado: sem banco configurado; usando os arquivos do disco.");
    process.exit(0);
  }
  console.error(`conteúdo privado: defina CONTENT_DATABASE_URL (ou DATABASE_URL).${missing.length ? ` Faltam: ${missing.join(", ")}` : ""}`);
  process.exit(1);
}

const state = readState();
const sql = postgres(url, { ssl: "require", prepare: false, max: 1, connect_timeout: 15 });
let failed = false;
try {
  const rows = await sql`SELECT path, content, sha256 FROM private_files WHERE path = ANY(${FILES})`;
  const remote = new Map(rows.map((r) => [r.path, r]));
  const changed = [];
  const report = (level, path, note) => {
    if (level === "erro") failed = true;
    const line = `${level}: ${path} — ${note}`;
    if (level === "info") console.log(line);
    else console.warn(line);
  };

  for (const path of FILES) {
    const disk = local(path);
    const row = remote.get(path);
    const shas = { disk: disk === null ? null : sha(disk), db: row ? row.sha256 : null, base: state[path] ?? null };

    if (mode === "status") {
      console.log(`${describeState(shas).padEnd(12)} ${path}`);
      if (shas.disk !== null && shas.disk === shas.db) state[path] = shas.db;
      continue;
    }

    const plan = mode === "pull" ? planPull({ ...shas, force, trustDb }) : planPush({ ...shas, force });
    if (plan.note) report(plan.level ?? "info", path, plan.note);

    if (mode === "pull" && plan.action === "write") {
      if (disk !== null) backup("disco", path, disk);
      mkdirSync(dirname(join(ROOT, path)), { recursive: true });
      writeFileSync(join(ROOT, path), row.content);
      changed.push(path);
    } else if (plan.action === "insert") {
      const done = await sql`INSERT INTO private_files (path, content, sha256, updated_at) VALUES (${path}, ${disk}, ${shas.disk}, now())
        ON CONFLICT (path) DO NOTHING RETURNING path`;
      if (!done.length) {
        report("erro", path, "outra pessoa enviou este arquivo agora há pouco: nada foi enviado (rode content:status)");
        continue;
      }
      changed.push(path);
    } else if (plan.action === "update") {
      // Só grava se o banco ainda está na versão em comum: ninguém enviou nada no meio.
      backup("banco", path, row.content);
      const done = await sql`UPDATE private_files SET content = ${disk}, sha256 = ${shas.disk}, updated_at = now()
        WHERE path = ${path} AND sha256 = ${shas.base} RETURNING path`;
      if (!done.length) {
        report("erro", path, "o banco mudou durante o envio: nada foi enviado (rode content:status)");
        continue;
      }
      changed.push(path);
    } else if (plan.action === "overwrite") {
      backup("banco", path, row.content);
      await sql`INSERT INTO private_files (path, content, sha256, updated_at) VALUES (${path}, ${disk}, ${shas.disk}, now())
        ON CONFLICT (path) DO UPDATE SET content = EXCLUDED.content, sha256 = EXCLUDED.sha256, updated_at = now()`;
      changed.push(path);
    } else if (plan.action === "error") {
      throw new Error(`${path} ${plan.note}`);
    }
    if (plan.base) state[path] = plan.base;
  }
  if (mode !== "status") console.log(`conteúdo privado (${mode}): ${changed.length ? changed.join(", ") : "nada mudou"}`);
} finally {
  await sql.end({ timeout: 5 });
  // Fora do try: o que já sincronizou fica registrado mesmo se um arquivo falhou.
  writeFileSync(STATE_FILE, `${JSON.stringify(state, null, 2)}\n`);
}
if (failed) process.exit(1);
