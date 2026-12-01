"use server";

import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { sql, transaction } from "./db";
import type { AppointmentStatus } from "./db";
import { getSession } from "./auth";
import { withFlash } from "./flash.ts";
import { lockDay, slotTaken } from "./agenda-slot";
import { PREVIOUS_STATUS, SLOT_TAKEN_MESSAGE, STALE_STATUS_MESSAGE, revertNeedsFreeSlot } from "./appointment-flow.ts";

function str(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

function optional(formData: FormData, key: string): string | null {
  const value = str(formData, key);
  return value === "" ? null : value;
}

function safeBack(formData: FormData, fallback = "/agenda"): string {
  const back = str(formData, "back");
  return back.startsWith("/") ? back : fallback;
}

async function requireSession() {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}

// ---------- Telemedicina ----------

export async function createTelemedRoomAction(formData: FormData): Promise<void> {
  await requireSession();
  const id = Number(str(formData, "id"));
  const back = safeBack(formData);
  if (!id) redirect(back);

  const room = `renova-${id}-${crypto.randomBytes(4).toString("hex")}`;
  await sql`UPDATE appointments SET telemed_room = ${room} WHERE id = ${id} AND telemed_room IS NULL`;
  revalidatePath("/", "layout");
  redirect(back);
}

// ---------- Voltar um passo no fluxo de status ----------

/**
 * Volta um passo (o fluxo para a frente e o para trás estão em
 * appointment-flow.ts). Retorna mensagem de erro, ou `null` em caso de
 * sucesso — o chamador mostra o erro inline em vez de navegar, igual ao
 * caminho otimista.
 *
 * Concluir uma consulta gera cobrança automática, então desfazer precisa
 * decidir o que fazer com ela: se ainda está pendente, foi efeito colateral da
 * conclusão e sai junto; se já foi paga, o desfazer é recusado — apagar
 * pagamento recebido é pior que o clique errado.
 *
 * Tudo numa transação: reabrir e apagar a cobrança pendente vão juntos (até
 * 30/11/2026 a cobrança podia sair e o status ficar, se outra tela mexesse no
 * meio). Voltar de "cancelado" ou "faltou" devolve a consulta à agenda, então
 * tranca o dia do profissional e confere se o horário ainda está livre.
 */
export async function revertAppointmentStatusAction(formData: FormData): Promise<string | null> {
  await requireSession();
  const id = Number(str(formData, "id"));
  if (!id) return "Agendamento inválido.";

  const [appointment] = await sql<{ status: string; professional_id: number; date: string; start_time: string; end_time: string }>`
    SELECT status, professional_id, date, start_time, end_time FROM appointments WHERE id = ${id}`;
  if (!appointment) return "Agendamento não encontrado.";

  const from = appointment.status;
  const previous = PREVIOUS_STATUS[from as AppointmentStatus];
  if (!previous) return "Este agendamento já está no primeiro estado.";

  const message = await transaction(async (tx): Promise<string | null> => {
    if (revertNeedsFreeSlot(from)) {
      const slot = {
        professionalId: appointment.professional_id,
        date: appointment.date,
        startTime: appointment.start_time,
        endTime: appointment.end_time,
      };
      await lockDay(tx, slot.professionalId, slot.date);
      if (await slotTaken(tx, slot, id)) return SLOT_TAKEN_MESSAGE;
    }

    if (from === "concluido") {
      const payments = await tx<{ id: number; status: string }[]>`
        SELECT id, status FROM payments WHERE appointment_id = ${id} FOR UPDATE`;
      if (payments.some((payment) => payment.status === "pago")) {
        return "Não é possível reabrir: a cobrança desta consulta já foi paga.";
      }
    }

    const moved = await tx`UPDATE appointments SET status = ${previous} WHERE id = ${id} AND status = ${from} RETURNING id`;
    if (moved.length === 0) return STALE_STATUS_MESSAGE;

    if (from === "concluido") {
      await tx`DELETE FROM payments WHERE appointment_id = ${id} AND status = 'pendente'`;
    }
    return null;
  });

  revalidatePath("/", "layout");
  return message;
}

// ---------- Lista de espera ----------

export async function addToWaitlistAction(formData: FormData): Promise<void> {
  await requireSession();
  const back = safeBack(formData);
  const patientId = Number(str(formData, "patient_id")) || null;
  const name = optional(formData, "name");
  if (!patientId && !name) redirect(`${back}${back.includes("?") ? "&" : "?"}erro=espera`);

  await sql`
    INSERT INTO waitlist (patient_id, name, phone, professional_id, notes, status)
    VALUES (${patientId}, ${name}, ${optional(formData, "phone")},
      ${Number(str(formData, "professional_id")) || null}, ${optional(formData, "notes")}, 'aguardando')`;
  revalidatePath("/", "layout");
  redirect(withFlash(back, "espera"));
}

export async function setWaitlistStatusAction(formData: FormData): Promise<void> {
  await requireSession();
  const id = Number(str(formData, "id"));
  const status = str(formData, "status");
  const back = safeBack(formData);
  let removed = false;
  if (id && ["aguardando", "agendado", "removido"].includes(status)) {
    // Remover só tira quem estava aguardando — é o que o "Desfazer" do aviso devolve.
    const rows =
      status === "removido"
        ? await sql`UPDATE waitlist SET status = 'removido' WHERE id = ${id} AND status = 'aguardando' RETURNING id`
        : await sql`UPDATE waitlist SET status = ${status} WHERE id = ${id} RETURNING id`;
    removed = status === "removido" && rows.length > 0;
  }
  revalidatePath("/", "layout");
  redirect(removed ? withFlash(back, "espera_removido", { undo: { kind: "espera", id } }) : back);
}
