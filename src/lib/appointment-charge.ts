import type { Appointment, Tx } from "./db";

/**
 * A cobrança automática de uma consulta concluída: se ela tem valor e ainda não
 * tem lançamento, cria um pendente no Financeiro. Devolve o valor lançado
 * agora, em centavos (0 = sem valor, ou a cobrança já existia).
 *
 * Fora dos arquivos "use server" porque quem conclui são duas ações — o botão
 * de status da agenda e o "Concluir atendimento" da ficha — e a regra é uma só.
 *
 * Roda dentro da transação de quem concluiu (`tx`), junto com a mudança de
 * status: ou as duas coisas ficam gravadas, ou nenhuma. A trava por consulta
 * impede a cobrança em dobro quando o médico conclui na ficha e a recepção na
 * agenda ao mesmo tempo (até 30/11/2026 as duas viam "sem lançamento" e as
 * duas lançavam).
 */
export async function chargeConcluded(tx: Tx, appointmentId: number): Promise<number> {
  await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`cobranca:${appointmentId}`}, 0))`;
  const [appt] = await tx<(Pick<Appointment, "patient_id" | "procedure" | "price_cents" | "date"> & { patient_name: string })[]>`
    SELECT a.patient_id, a.procedure, a.price_cents, a.date, p.name AS patient_name FROM appointments a
    JOIN patients p ON p.id = a.patient_id WHERE a.id = ${appointmentId}`;
  if (!appt || appt.price_cents <= 0) return 0;
  const [existing] = await tx`SELECT id FROM payments WHERE appointment_id = ${appointmentId} LIMIT 1`;
  if (existing) return 0;
  await tx`
    INSERT INTO payments (patient_id, appointment_id, description, amount_cents, status, due_date)
    VALUES (${appt.patient_id}, ${appointmentId}, ${`${appt.procedure} — ${appt.patient_name}`}, ${appt.price_cents}, 'pendente', ${appt.date})`;
  return appt.price_cents;
}
