import { transaction } from "./db.ts";
import type { Tx } from "./db.ts";

/**
 * Marcar horário sem marcar dois pacientes no mesmo lugar.
 *
 * Até 30/11/2026 cada caminho de agendamento (a agenda, o /agendar público e
 * a API) conferia se o horário estava livre e só depois gravava, em dois
 * passos soltos: um paciente marcando 10:00 pelo site enquanto a recepção
 * marcava outro às 10:00 viam os dois o horário livre, e os dois entravam.
 * Agora conferir e gravar acontecem numa transação que antes tranca o dia do
 * profissional (pg_advisory_xact_lock, solto sozinho no COMMIT): quem chega
 * depois espera o primeiro terminar e já vê o horário ocupado.
 *
 * A trava é por profissional e dia — não pede tabela nem coluna nova (o papel
 * do app não tem DDL) e funciona no pooler do Supabase, porque vive dentro da
 * transação.
 */

export interface Slot {
  professionalId: number;
  date: string;
  startTime: string;
  endTime: string;
}

export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const TIME_RE = /^\d{2}:\d{2}$/;

/** Data AAAA-MM-DD e horas HH:MM, com o fim depois do começo. */
export function isValidSlot(slot: Slot): boolean {
  return (
    Number.isInteger(slot.professionalId) &&
    slot.professionalId > 0 &&
    DATE_RE.test(slot.date) &&
    TIME_RE.test(slot.startTime) &&
    TIME_RE.test(slot.endTime) &&
    slot.startTime < slot.endTime
  );
}

/** A chave da trava: uma por profissional e dia. */
export function dayLockKey(professionalId: number, date: string): string {
  return `agenda:${professionalId}:${date}`;
}

/** Tranca o dia do profissional até o fim da transação. */
export async function lockDay(tx: Tx, professionalId: number, date: string): Promise<void> {
  await tx`SELECT pg_advisory_xact_lock(hashtextextended(${dayLockKey(professionalId, date)}, 0))`;
}

/**
 * Há consulta ativa (não cancelada nem falta) cruzando o horário? `exceptId`
 * é a própria consulta, quando ela volta para a agenda.
 */
export async function slotTaken(tx: Tx, slot: Slot, exceptId = 0): Promise<boolean> {
  const rows = await tx<{ id: number }[]>`
    SELECT id FROM appointments
    WHERE professional_id = ${slot.professionalId} AND date = ${slot.date}
      AND status NOT IN ('cancelado','faltou')
      AND start_time < ${slot.endTime} AND end_time > ${slot.startTime}
      AND id <> ${exceptId}
    LIMIT 1`;
  return rows.length > 0;
}

/**
 * Tranca o dia, confere o horário e, se está livre, roda `create` na mesma
 * transação (que grava a consulta e o que mais precisar, como a ficha nova do
 * paciente). Devolve o que `create` devolveu, ou `null` se o horário estava
 * ocupado — e aí nada foi gravado.
 */
export async function bookSlot<T>(slot: Slot, create: (tx: Tx) => Promise<T>): Promise<T | null> {
  return transaction(async (tx) => {
    await lockDay(tx, slot.professionalId, slot.date);
    if (await slotTaken(tx, slot)) return null;
    return create(tx);
  });
}
