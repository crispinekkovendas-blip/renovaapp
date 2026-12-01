import type { AppointmentStatus } from "./db";

/**
 * O fluxo de status da agenda, num lugar só: os botões da agenda (cliente) e
 * as ações do servidor leem daqui. Puro, sem banco.
 *
 * Até 30/11/2026 o servidor aceitava qualquer status vindo do botão, por cima
 * do que estivesse gravado: uma agenda aberta desde cedo, ainda mostrando
 * "confirmado", marcava "Faltou" numa consulta que o médico já tinha
 * concluído e cobrado. Agora o botão diz de onde parte, o servidor só aceita
 * os passos abaixo e só grava se a consulta ainda estiver onde o botão viu.
 */

/** Os passos para a frente, com o rótulo do botão. */
export const STATUS_ACTIONS: Partial<Record<AppointmentStatus, ReadonlyArray<{ status: AppointmentStatus; label: string }>>> = {
  agendado: [
    { status: "confirmado", label: "Confirmar" },
    { status: "faltou", label: "Faltou" },
    { status: "cancelado", label: "Cancelar" },
  ],
  confirmado: [
    { status: "em_atendimento", label: "Iniciar" },
    { status: "faltou", label: "Faltou" },
    { status: "cancelado", label: "Cancelar" },
  ],
  em_atendimento: [{ status: "concluido", label: "Concluir" }],
};

/** O passo para trás ("← Voltar"), que desfaz um clique errado. */
export const PREVIOUS_STATUS: Partial<Record<AppointmentStatus, AppointmentStatus>> = {
  confirmado: "agendado",
  em_atendimento: "confirmado",
  concluido: "em_atendimento",
  faltou: "agendado",
  cancelado: "agendado",
};

/** O passo `from → to` é um dos botões da agenda? */
export function canMoveStatus(from: string, to: string): boolean {
  return (STATUS_ACTIONS[from as AppointmentStatus] ?? []).some((action) => action.status === to);
}

/**
 * Voltar de "cancelado" ou "faltou" devolve a consulta à agenda: o horário
 * precisa estar livre de novo (alguém pode ter marcado outro paciente nele).
 */
export function revertNeedsFreeSlot(from: string): boolean {
  return from === "cancelado" || from === "faltou";
}

/** A mensagem quando a consulta mudou em outra tela entre ver e clicar. */
export const STALE_STATUS_MESSAGE = "Esta consulta mudou em outra tela. A agenda foi atualizada: confira e tente de novo.";

/** A mensagem quando o horário de uma consulta desmarcada já foi ocupado. */
export const SLOT_TAKEN_MESSAGE =
  "Esse horário já foi ocupado por outro agendamento. Para atender este paciente, marque um novo horário.";
