import { test } from "node:test";
import assert from "node:assert/strict";
import { PREVIOUS_STATUS, STATUS_ACTIONS, canMoveStatus, revertNeedsFreeSlot } from "./appointment-flow.ts";
import { APPOINTMENT_STATUSES } from "./db.ts";

test("só os passos dos botões da agenda passam", () => {
  assert.equal(canMoveStatus("agendado", "confirmado"), true);
  assert.equal(canMoveStatus("confirmado", "em_atendimento"), true);
  assert.equal(canMoveStatus("em_atendimento", "concluido"), true);
  // A agenda velha que ainda mostra "confirmado" não marca falta numa consulta concluída:
  // o servidor parte do status gravado, e de "concluido" não há passo para a frente.
  assert.equal(canMoveStatus("concluido", "faltou"), false);
  assert.equal(canMoveStatus("concluido", "em_atendimento"), false);
  assert.equal(canMoveStatus("agendado", "concluido"), false);
  assert.equal(canMoveStatus("cancelado", "agendado"), false);
  assert.equal(canMoveStatus("", "confirmado"), false);
  assert.equal(canMoveStatus("qualquer", "coisa"), false);
});

test("todo status do fluxo existe no banco", () => {
  const known = new Set(APPOINTMENT_STATUSES);
  for (const [from, actions] of Object.entries(STATUS_ACTIONS)) {
    assert.ok(known.has(from), from);
    for (const action of actions) assert.ok(known.has(action.status), action.status);
  }
  for (const [from, to] of Object.entries(PREVIOUS_STATUS)) {
    assert.ok(known.has(from) && known.has(to), `${from} → ${to}`);
  }
});

test("só voltar de cancelado ou faltou pede o horário livre", () => {
  assert.equal(revertNeedsFreeSlot("cancelado"), true);
  assert.equal(revertNeedsFreeSlot("faltou"), true);
  for (const from of ["confirmado", "em_atendimento", "concluido"]) assert.equal(revertNeedsFreeSlot(from), false, from);
});
