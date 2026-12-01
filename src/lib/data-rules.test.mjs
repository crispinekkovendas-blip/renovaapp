import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { dayLockKey, isValidSlot } from "./agenda-slot.ts";

/*
 * Regras de dados da revisão de 29/11/2026 que não dá para exercitar sem o
 * banco: o teste lê o código e cobra que cada uma continua lá. Se um destes
 * falhar, alguém tirou uma proteção — confira antes de ajustar.
 */

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(SRC, rel), "utf8");

function sourceFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return /\.(ts|tsx)$/.test(name) && !name.endsWith(".d.ts") ? [full] : [];
  });
}

/** O corpo de uma função exportada (até a próxima declaração no começo da linha). */
function body(source, name) {
  const start = source.search(new RegExp(`export async function ${name}[<(]`));
  assert.ok(start >= 0, `${name} existe`);
  const next = source.slice(start + 1).search(/\n(export |function |async function |const |\/\*\*)/);
  return source.slice(start, next < 0 ? undefined : start + 1 + next);
}

test("todo agendamento novo passa pela trava do dia (bookSlot): nenhum INSERT solto em appointments", () => {
  const writers = [];
  for (const file of sourceFiles(SRC)) {
    const rel = relative(SRC, file).replace(/\\/g, "/");
    if (rel === "lib/db.ts") continue; // o seed da base de demonstração
    const source = readFileSync(file, "utf8");
    if (!/INSERT INTO appointments/.test(source)) continue;
    writers.push(rel);
    // Cada INSERT está dentro do callback do bookSlot, gravando com `tx`.
    for (const match of source.matchAll(/INSERT INTO appointments/g)) {
      const before = source.slice(0, match.index);
      const opened = before.lastIndexOf("bookSlot(");
      assert.ok(opened >= 0, `${rel}: INSERT INTO appointments fora do bookSlot`);
      assert.match(before.slice(before.lastIndexOf("\n", before.lastIndexOf("`"))), /tx(<[^`]*>)?`/, `${rel}: INSERT sem tx`);
    }
  }
  assert.deepEqual(writers.sort(), ["app/api/v1/appointments/route.ts", "lib/actions-booking.ts", "lib/actions.ts"]);
});

test("a trava e a conferência do horário estão na mesma transação", () => {
  const slot = read("lib/agenda-slot.ts");
  assert.match(slot, /pg_advisory_xact_lock\(hashtextextended/);
  const book = body(slot, "bookSlot");
  assert.match(book, /transaction\(async \(tx\)/);
  assert.ok(book.indexOf("lockDay(tx") < book.indexOf("slotTaken(tx"), "trava antes de conferir");
  assert.match(body(slot, "slotTaken"), /status NOT IN \('cancelado','faltou'\)/);
});

test("chave da trava por profissional e dia; horário validado antes de gravar", () => {
  assert.equal(dayLockKey(3, "2026-12-01"), "agenda:3:2026-12-01");
  assert.notEqual(dayLockKey(3, "2026-12-01"), dayLockKey(3, "2026-12-02"));
  assert.equal(isValidSlot({ professionalId: 1, date: "2026-12-01", startTime: "10:00", endTime: "10:30" }), true);
  assert.equal(isValidSlot({ professionalId: 1, date: "01/12/2026", startTime: "10:00", endTime: "10:30" }), false);
  assert.equal(isValidSlot({ professionalId: 1, date: "2026-12-01", startTime: "10", endTime: "10:30" }), false);
  assert.equal(isValidSlot({ professionalId: 1, date: "2026-12-01", startTime: "10:30", endTime: "10:00" }), false);
  assert.equal(isValidSlot({ professionalId: 0, date: "2026-12-01", startTime: "10:00", endTime: "10:30" }), false);
  assert.match(body(read("lib/actions.ts"), "createAppointmentAction"), /isValidSlot\(slot\)/);
});

test("status da agenda: só passos conhecidos, e só a partir do status que o botão viu", () => {
  const action = body(read("lib/actions.ts"), "setAppointmentStatusAction");
  assert.match(action, /canMoveStatus\(from, status\)/);
  assert.match(action, /WHERE id = \$\{id\} AND status = \$\{from\} RETURNING id/);
  assert.match(action, /transaction\(/);
  assert.match(action, /chargeConcluded\(tx, id\)/);
  const buttons = read("components/agenda/appointment-status-buttons.tsx");
  assert.match(buttons, /formData\.set\("from", optimisticStatus\)/);
});

test("cobrança: trava por consulta, na transação de quem concluiu", () => {
  const charge = read("lib/appointment-charge.ts");
  assert.match(charge, /export async function chargeConcluded\(tx: Tx, appointmentId: number\)/);
  assert.match(charge, /pg_advisory_xact_lock\(hashtextextended\(\$\{`cobranca:\$\{appointmentId\}`\}/);
  assert.doesNotMatch(charge, /\bsql`/);
  const finish = body(read("lib/actions-visit.ts"), "finishVisitAction");
  assert.match(finish, /transaction\(async \(tx\)/);
  assert.match(finish, /chargeConcluded\(tx, id\)/);
});

test("voltar um passo: transação, horário livre ao sair de cancelado/faltou, cobrança só sai com o status", () => {
  const revert = body(read("lib/actions-agenda.ts"), "revertAppointmentStatusAction");
  assert.match(revert, /transaction\(async \(tx\)/);
  assert.match(revert, /revertNeedsFreeSlot\(from\)/);
  assert.match(revert, /slotTaken\(tx, slot, id\)/);
  const moved = revert.indexOf("UPDATE appointments SET status");
  const deleted = revert.indexOf("DELETE FROM payments");
  assert.ok(moved > 0 && deleted > moved, "o status muda antes de a cobrança sair");
});

test("agendamento online: ficha reaproveitada só com nome e telefone batendo", () => {
  const booking = body(read("lib/actions-booking.ts"), "createPublicBookingAction");
  assert.match(booking, /pickBooker\(name, samePhone\)/);
  assert.match(booking, /SHARED_PHONE_NOTE/);
  assert.doesNotMatch(booking, /ORDER BY id LIMIT 1`/);
});

test("prontuário: sem as colunas novas, sinais vitais e CID vão como texto e o médico é avisado", () => {
  const encounter = body(read("lib/actions.ts"), "createEncounterAction");
  assert.match(encounter, /foldVitalsIntoText\(exam, diagnosis, vitals, cid\)/);
  assert.match(encounter, /asText\.exam/);
  assert.match(encounter, /erro=migracao_vitais/);
  assert.match(read("components/pacientes/chart/chart-model.ts"), /migracao_vitais:/);
  assert.match(body(read("lib/actions-whatsapp.ts"), "saveWhatsappEncounterAction"), /foldVitalsIntoText\(null, fields\.diagnosis, \{\}, cid\)/);
});

test("anexos: foto grande é reduzida no navegador e o 413 da Vercel vira mensagem clara", () => {
  const panel = read("components/pacientes/attachments-panel.tsx");
  assert.match(panel, /shrinkImage\(file\)/);
  assert.match(panel, /response\.status === 413/);
});
