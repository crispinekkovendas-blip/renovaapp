"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import bcrypt from "bcryptjs";
import { DUMMY_PASSWORD_HASH, lockMinutes, loginFailed, loginLockedFor, loginSucceeded } from "./login-throttle.ts";
import { issuerProfessionalId } from "./document-permissions.ts";
import { isAppointmentStatus, isRole, sql, transaction } from "./db";
import { bookSlot, isValidSlot } from "./agenda-slot";
import { STALE_STATUS_MESSAGE, canMoveStatus } from "./appointment-flow.ts";
import type { User } from "./db";
import { createSession, destroySession, requireRole, requireSession } from "./auth";
import type { Session } from "./auth";
import { addMinutesHHMM, parseMoneyBR, todayISO } from "./format";
import { normalizeInsurances } from "./clinic-public";
import { appendLines, parsePreConsultAnswers } from "./hub-forms.ts";
import { parseReturnDays, returnDueFor } from "./recall.ts";
import { lines, optional, safeBack, safePath, str, withQuery } from "./form-fields.ts";
import { withFlash } from "./flash.ts";
import { chargeConcluded } from "./appointment-charge";
import { readPatientForm, socialNameFrom } from "./patient-form.ts";
import { firstWithColumns, isMissingColumn } from "./pg-errors.ts";
import { HISTORY_SECTIONS, VITALS, foldVitalsIntoText, readVitals, serializeHistory, serializeVitals } from "./clinical-history.ts";
import type { ClinicalHistory, VitalKey } from "./clinical-history.ts";

/*
 * Colunas novas (42703 = coluna ausente): a migração 2026-09-09-documentos
 * (alergias, medicamentos, retorno) ou a 2026-09-16-emitir (nome social, RQE,
 * assinatura) pode ainda não ter rodado. As ações que gravam essas colunas
 * tentam com elas e, sem elas, gravam do jeito antigo (`firstWithColumns`).
 */

/** Configurações é só do admin; os outros perfis voltam para a própria página, como sempre. */
async function requireAdmin(): Promise<Session> {
  const session = await requireSession();
  if (session.role !== "admin") redirect("/configuracoes");
  return session;
}

/** Financeiro: os mesmos perfis que o layout de /financeiro deixa entrar. */
function requireFinance(): Promise<Session> {
  return requireRole("admin", "recepcao");
}

async function upsertSettings(entries: ReadonlyArray<readonly [string, string]>): Promise<void> {
  // Um statement só: grava tudo ou nada, numa ida ao banco.
  await sql`
    INSERT INTO settings (key, value)
    SELECT * FROM unnest(${entries.map(([key]) => key)}::text[], ${entries.map(([, value]) => value)}::text[])
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`;
}

// ---------- Autenticação ----------

/** Erros seguidos vindos de um mesmo IP antes de travar (a clínica toda sai pelo mesmo IP). */
const LOGIN_IP_MAX_FAILURES = 20;

/**
 * Login do site. O mesmo freio do app (login-throttle.ts): 5 senhas erradas
 * para um e-mail em 15 minutos travam aquele e-mail (contando as do app); 20
 * de um mesmo IP travam o IP. Conta inexistente também passa pelo bcrypt.
 */
export async function loginAction(formData: FormData): Promise<void> {
  const email = str(formData, "email").toLowerCase().slice(0, 200);
  const password = String(formData.get("password") ?? "");
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const ipKey = `ip:${ip}`;

  const locked = Math.max(loginLockedFor(email), loginLockedFor(ipKey, Date.now(), LOGIN_IP_MAX_FAILURES));
  if (locked > 0) redirect(`/login?erro=bloqueado&min=${lockMinutes(locked)}`);

  const [user] = await sql<Pick<User, "id" | "password_hash">>`
    SELECT id, password_hash FROM users WHERE email = ${email} AND active = 1`;
  const ok = bcrypt.compareSync(password, user?.password_hash ?? DUMMY_PASSWORD_HASH);
  if (!user || !ok) {
    loginFailed(email);
    loginFailed(ipKey);
    redirect("/login?erro=1");
  }
  loginSucceeded(email);
  await createSession(user);
  redirect("/dashboard");
}

export async function logoutAction(): Promise<void> {
  await destroySession();
  redirect("/login");
}

// ---------- Pacientes ----------

export async function createPatientAction(formData: FormData): Promise<void> {
  await requireSession();
  const p = readPatientForm(formData);
  if (!p.name) redirect("/pacientes/novo?erro=nome");

  // Sem a migração 2026-12-01 o endereço não tem onde ficar: o resto é gravado e a tela avisa.
  let addressSaved = true;
  const [row] = await firstWithColumns([
    () => sql<{ id: number }>`
      INSERT INTO patients (name, cpf, birth_date, sex, phone, email, insurance, insurance_number, city, notes,
        allergies, medications, social_name, address)
      VALUES (${p.name}, ${p.cpf}, ${p.birthDate}, ${p.sex}, ${p.phone}, ${p.email}, ${p.insurance}, ${p.insuranceNumber},
        ${p.city}, ${p.notes}, ${p.allergies}, ${p.medications}, ${p.socialName}, ${p.address})
      RETURNING id`,
    () => {
      addressSaved = false;
      return sql<{ id: number }>`
        INSERT INTO patients (name, cpf, birth_date, sex, phone, email, insurance, insurance_number, city, notes,
          allergies, medications, social_name)
        VALUES (${p.name}, ${p.cpf}, ${p.birthDate}, ${p.sex}, ${p.phone}, ${p.email}, ${p.insurance}, ${p.insuranceNumber},
          ${p.city}, ${p.notes}, ${p.allergies}, ${p.medications}, ${p.socialName})
        RETURNING id`;
    },
    // Sem a migração 2026-09-16: cadastro sem nome social.
    () => sql<{ id: number }>`
      INSERT INTO patients (name, cpf, birth_date, sex, phone, email, insurance, insurance_number, city, notes,
        allergies, medications)
      VALUES (${p.name}, ${p.cpf}, ${p.birthDate}, ${p.sex}, ${p.phone}, ${p.email}, ${p.insurance}, ${p.insuranceNumber},
        ${p.city}, ${p.notes}, ${p.allergies}, ${p.medications})
      RETURNING id`,
    // Sem a 2026-09-09 também: cadastro sem alergias/medicamentos.
    () => sql<{ id: number }>`
      INSERT INTO patients (name, cpf, birth_date, sex, phone, email, insurance, insurance_number, city, notes)
      VALUES (${p.name}, ${p.cpf}, ${p.birthDate}, ${p.sex}, ${p.phone}, ${p.email}, ${p.insurance}, ${p.insuranceNumber},
        ${p.city}, ${p.notes})
      RETURNING id`,
  ]);
  revalidatePath("/", "layout");
  redirect(`/pacientes/${row.id}?ok=${p.address && !addressSaved ? "paciente_sem_endereco" : "paciente_novo"}`);
}

export async function updatePatientAction(formData: FormData): Promise<void> {
  await requireSession();
  const id = Number(str(formData, "id"));
  const p = readPatientForm(formData);
  if (!id || !p.name) redirect("/pacientes");

  let addressSaved = true;
  await firstWithColumns([
    () => sql`
      UPDATE patients SET name = ${p.name}, cpf = ${p.cpf}, birth_date = ${p.birthDate}, sex = ${p.sex},
        phone = ${p.phone}, email = ${p.email}, insurance = ${p.insurance}, insurance_number = ${p.insuranceNumber},
        city = ${p.city}, notes = ${p.notes}, allergies = ${p.allergies}, medications = ${p.medications},
        social_name = ${p.socialName}, address = ${p.address}
      WHERE id = ${id}`,
    // Sem a migração 2026-12-01: sem o endereço (a tela avisa).
    () => {
      addressSaved = false;
      return sql`
        UPDATE patients SET name = ${p.name}, cpf = ${p.cpf}, birth_date = ${p.birthDate}, sex = ${p.sex},
          phone = ${p.phone}, email = ${p.email}, insurance = ${p.insurance}, insurance_number = ${p.insuranceNumber},
          city = ${p.city}, notes = ${p.notes}, allergies = ${p.allergies}, medications = ${p.medications},
          social_name = ${p.socialName}
        WHERE id = ${id}`;
    },
    // Sem a migração 2026-09-16: sem nome social.
    () => sql`
      UPDATE patients SET name = ${p.name}, cpf = ${p.cpf}, birth_date = ${p.birthDate}, sex = ${p.sex},
        phone = ${p.phone}, email = ${p.email}, insurance = ${p.insurance}, insurance_number = ${p.insuranceNumber},
        city = ${p.city}, notes = ${p.notes}, allergies = ${p.allergies}, medications = ${p.medications}
      WHERE id = ${id}`,
    // Sem a 2026-09-09 também: sem alergias/medicamentos.
    () => sql`
      UPDATE patients SET name = ${p.name}, cpf = ${p.cpf}, birth_date = ${p.birthDate}, sex = ${p.sex},
        phone = ${p.phone}, email = ${p.email}, insurance = ${p.insurance}, insurance_number = ${p.insuranceNumber},
        city = ${p.city}, notes = ${p.notes}
      WHERE id = ${id}`,
  ]);
  revalidatePath("/", "layout");
  redirect(`/pacientes/${id}?ok=${p.address && !addressSaved ? "paciente_sem_endereco" : "paciente_salvo"}`);
}

/**
 * A gaveta "Perfil" do compositor: só o essencial do cadastro — nome social,
 * CPF, celular, alergias e medicamentos em uso — sem mexer no resto. Volta
 * para a URL `back` (o próprio compositor) com `?ok=perfil`; a pilha em
 * montagem sobrevive porque fica no sessionStorage. Sem a migração
 * 2026-09-16 grava sem nome social; sem a 2026-09-09, só CPF e celular.
 */
export async function updatePatientEssentialsAction(formData: FormData): Promise<void> {
  await requireSession();
  const id = Number(str(formData, "id"));
  if (!Number.isInteger(id) || id <= 0) redirect("/pacientes");
  const back = safeBack(formData, `/pacientes/${id}`);
  const socialName = socialNameFrom(formData);
  const cpf = optional(formData, "cpf")?.slice(0, 20) ?? null;
  const phone = optional(formData, "phone")?.slice(0, 30) ?? null;
  const allergies = lines(formData, "allergies");
  const medications = lines(formData, "medications");

  await firstWithColumns([
    () => sql`
      UPDATE patients SET social_name = ${socialName}, cpf = ${cpf}, phone = ${phone},
        allergies = ${allergies}, medications = ${medications}
      WHERE id = ${id}`,
    // Sem a migração 2026-09-16: sem nome social.
    () => sql`
      UPDATE patients SET cpf = ${cpf}, phone = ${phone}, allergies = ${allergies}, medications = ${medications}
      WHERE id = ${id}`,
    // Sem a 2026-09-09 também: só CPF e celular.
    () => sql`UPDATE patients SET cpf = ${cpf}, phone = ${phone} WHERE id = ${id}`,
  ]);
  revalidatePath("/", "layout");
  redirect(withQuery(back, "ok", "perfil"));
}

/**
 * "Usar no cadastro": copia alergias e medicamentos respondidos na pré-consulta
 * para a ficha do paciente — acrescentando ao que já existe, nunca apagando.
 */
export async function adoptPreConsultAction(formData: FormData): Promise<void> {
  await requireSession();
  const id = Number(str(formData, "id"));
  const patientId = Number(str(formData, "patient_id"));
  if (!patientId) redirect("/pacientes");
  const back = (query: string) => `/pacientes/${patientId}${query}`;

  let submission: { answers: string | null } | undefined;
  try {
    [submission] = await sql<{ answers: string | null }>`
      SELECT answers FROM hub_submissions
      WHERE id = ${id} AND patient_id = ${patientId} AND kind = 'pre_consulta'`;
  } catch {
    redirect(back("?erro=migracao"));
  }
  const answers = parsePreConsultAnswers(submission?.answers);
  if (!answers || (!answers.alergias && !answers.medicamentos)) redirect(back("?erro=nada"));

  try {
    const [patient] = await sql<{ allergies: string | null; medications: string | null }>`
      SELECT allergies, medications FROM patients WHERE id = ${patientId}`;
    if (!patient) redirect("/pacientes");
    const allergies = appendLines(patient.allergies, answers.alergias) || null;
    const medications = appendLines(patient.medications, answers.medicamentos) || null;
    await sql`UPDATE patients SET allergies = ${allergies}, medications = ${medications} WHERE id = ${patientId}`;
  } catch (error) {
    if (isMissingColumn(error)) redirect(back("?erro=migracao"));
    throw error;
  }

  revalidatePath("/", "layout");
  redirect(back("?ok=cadastro"));
}

// ---------- Agenda ----------

export async function createAppointmentAction(formData: FormData): Promise<void> {
  await requireSession();
  const patientId = Number(str(formData, "patient_id"));
  const professionalId = Number(str(formData, "professional_id"));
  const date = str(formData, "date") || todayISO();
  const startTime = str(formData, "start_time");
  const duration = Number(str(formData, "duration") || "30");
  const waitlistId = Number(str(formData, "waitlist_id")) || null;
  // Quem abriu o agendamento de dentro de outra tela (o "Agendar retorno" da ficha) volta para ela.
  const back = safePath(str(formData, "back"), "");

  // Em caso de erro, voltar preservando o contexto (inclusive o encaixe da
  // lista de espera) — senão o vínculo com a entrada se perde no meio do fluxo.
  const retry = (erro: string) => {
    const query = new URLSearchParams({ date, erro });
    if (professionalId) query.set("prof", String(professionalId));
    if (patientId) query.set("patient", String(patientId));
    if (waitlistId) query.set("waitlist", String(waitlistId));
    if (back) query.set("volta", back);
    return `/agenda/novo?${query.toString()}`;
  };

  if (!patientId || !professionalId || !startTime) {
    redirect(retry("campos"));
  }

  const endTime = addMinutesHHMM(startTime, duration);
  const slot = { professionalId, date, startTime, endTime };
  if (!Number.isFinite(duration) || duration <= 0 || !isValidSlot(slot)) {
    redirect(retry("campos"));
  }

  // Conferir e gravar numa transação, com o dia do profissional trancado: dois
  // agendamentos no mesmo horário ao mesmo tempo não entram os dois (agenda-slot.ts).
  const booked = await bookSlot(slot, async (tx) => {
    const [row] = await tx<{ id: number }[]>`
      INSERT INTO appointments (patient_id, professional_id, date, start_time, end_time, procedure, price_cents, notes)
      VALUES (${patientId}, ${professionalId}, ${date}, ${startTime}, ${endTime},
        ${str(formData, "procedure") || "Consulta"}, ${parseMoneyBR(str(formData, "price"))}, ${optional(formData, "notes")})
      RETURNING id`;
    // A entrada sai da lista de espera só agora, depois de o agendamento existir
    // de fato — era exatamente o elo que faltava.
    if (waitlistId) {
      await tx`UPDATE waitlist SET status = 'agendado' WHERE id = ${waitlistId} AND status = 'aguardando'`;
    }
    return row.id;
  });
  if (booked === null) {
    redirect(retry("conflito"));
  }

  revalidatePath("/", "layout");
  redirect(back ? withFlash(back, "agendado") : `/agenda?date=${date}&ok=agendado`);
}

/**
 * Os botões de status da agenda. O botão manda de onde parte (`from`) e para
 * onde vai (`status`): só passa um dos passos da agenda (appointment-flow.ts),
 * e só grava se a consulta ainda estiver em `from` — senão devolve a mensagem
 * em vez de sobrescrever o que outra tela fez. Concluir e lançar a cobrança
 * vão na mesma transação.
 */
export async function setAppointmentStatusAction(formData: FormData): Promise<string | null> {
  await requireSession();
  const id = Number(str(formData, "id"));
  const from = str(formData, "from");
  const status = str(formData, "status");
  const back = safeBack(formData, "/agenda");
  if (!id || !isAppointmentStatus(status) || !canMoveStatus(from, status)) {
    return "Esse passo não existe na agenda. Atualize a página e tente de novo.";
  }

  const moved = await transaction(async (tx) => {
    const rows = await tx`UPDATE appointments SET status = ${status} WHERE id = ${id} AND status = ${from} RETURNING id`;
    if (rows.length === 0) return false;
    if (status === "concluido") await chargeConcluded(tx, id);
    return true;
  });

  revalidatePath("/", "layout");
  if (!moved) return STALE_STATUS_MESSAGE;
  redirect(back);
}

// ---------- Prontuário ----------

export async function createEncounterAction(formData: FormData): Promise<void> {
  // Atendimento é ato de quem atende, com a mesma regra dos documentos
  // (document-permissions.ts): o profissional registra só em nome próprio, o
  // admin escolhe o profissional, a recepção não registra. Até 29/11/2026
  // qualquer perfil gravava em nome de qualquer profissional — e o registro
  // imprime como Receituário daquele médico.
  const session = await requireRole("admin", "profissional");
  const patientId = Number(str(formData, "patient_id"));
  if (!patientId) redirect("/pacientes");
  const professionalId = issuerProfessionalId(session, Number(str(formData, "professional_id")));
  if (!professionalId) redirect(`/pacientes/${patientId}?aba=atendimentos&erro=profissional`);

  const date = str(formData, "date") || todayISO();
  const complaint = optional(formData, "complaint");
  const anamnesis = optional(formData, "anamnesis");
  const exam = optional(formData, "exam");
  const diagnosis = optional(formData, "diagnosis");
  const plan = optional(formData, "plan");
  const prescription = optional(formData, "prescription");
  // "Retorno em N dias" → data do retorno, que alimenta /agenda/retornos, o portal e o push.
  const returnDays = parseReturnDays(str(formData, "return_days"));
  const returnDue = returnDueFor(date, returnDays);
  // Sinais vitais e CID (migração 2026-10-19): valor impossível é descartado e avisado.
  const { vitals, rejected } = readVitals(
    Object.fromEntries(VITALS.map((v) => [v.key, str(formData, `vital_${v.key}`)])) as Partial<Record<VitalKey, string>>,
  );
  const vitalsJson = serializeVitals(vitals);
  const cid = optional(formData, "cid")?.toUpperCase().slice(0, 12) ?? null;
  // Sem as colunas novas, sinais vitais e CID vão como texto no exame e no diagnóstico.
  const asText = foldVitalsIntoText(exam, diagnosis, vitals, cid);
  let foldedIntoText = false;

  await firstWithColumns([
    () => sql`
      INSERT INTO encounters (patient_id, professional_id, date, complaint, anamnesis, exam, diagnosis, plan, prescription,
        return_days, return_due, vitals, cid)
      VALUES (${patientId}, ${professionalId}, ${date}, ${complaint}, ${anamnesis}, ${exam}, ${diagnosis}, ${plan},
        ${prescription}, ${returnDays}, ${returnDue}, ${vitalsJson}, ${cid})`,
    // Sem a 2026-10-19: sinais vitais e CID como texto.
    () => {
      foldedIntoText = asText.folded;
      return sql`
        INSERT INTO encounters (patient_id, professional_id, date, complaint, anamnesis, exam, diagnosis, plan, prescription,
          return_days, return_due)
        VALUES (${patientId}, ${professionalId}, ${date}, ${complaint}, ${anamnesis}, ${asText.exam}, ${asText.diagnosis},
          ${plan}, ${prescription}, ${returnDays}, ${returnDue})`;
    },
    // Sem a 2026-09-09 também: sem retorno.
    () => {
      foldedIntoText = asText.folded;
      return sql`
        INSERT INTO encounters (patient_id, professional_id, date, complaint, anamnesis, exam, diagnosis, plan, prescription)
        VALUES (${patientId}, ${professionalId}, ${date}, ${complaint}, ${anamnesis}, ${asText.exam}, ${asText.diagnosis},
          ${plan}, ${prescription})`;
    },
  ]);
  revalidatePath("/", "layout");
  // Um aviso só: o de sinal vital descartado, ou o de sinais/CID guardados como texto — os dois já dizem que salvou.
  const flash = rejected.length ? "&erro=vitais" : foldedIntoText ? "&erro=migracao_vitais" : "&ok=atendimento";
  redirect(`/pacientes/${patientId}?aba=atendimentos${flash}`);
}

/**
 * Antecedentes (história clínica) do paciente: as seis seções do
 * formulário viram um JSON só em `clinical_history`.
 */
export async function saveClinicalHistoryAction(formData: FormData): Promise<void> {
  // Antecedentes são dado clínico: quem atende edita; a recepção só vê.
  await requireRole("admin", "profissional");
  const id = Number(str(formData, "patient_id"));
  if (!id) redirect("/pacientes");
  const history: ClinicalHistory = Object.fromEntries(
    HISTORY_SECTIONS.map((section) => [section.key, str(formData, `hist_${section.key}`)]),
  );
  try {
    await sql`UPDATE patients SET clinical_history = ${serializeHistory(history)} WHERE id = ${id}`;
  } catch (error) {
    if (isMissingColumn(error)) redirect(`/pacientes/${id}?erro=migracao_historia`);
    throw error;
  }
  revalidatePath("/", "layout");
  redirect(`/pacientes/${id}?ok=historia`);
}

/**
 * "Já marcou / ignorar" em /agenda/retornos: marca o retorno como tratado.
 * Reusa `return_reminded_at` — a mesma coluna que o push do cron preenche.
 */
export async function dismissRecallAction(formData: FormData): Promise<void> {
  await requireSession();
  const id = Number(str(formData, "id"));
  const back = "/agenda/retornos";
  if (!id) redirect(back);
  let changed = false;
  try {
    const rows = await sql`
      UPDATE encounters
      SET return_reminded_at = to_char(timezone('America/Sao_Paulo', now()), 'YYYY-MM-DD HH24:MI:SS')
      WHERE id = ${id} AND return_reminded_at IS NULL
      RETURNING id`;
    changed = rows.length > 0;
  } catch (error) {
    if (isMissingColumn(error)) redirect(`${back}?erro=migracao`);
    throw error;
  }
  revalidatePath("/", "layout");
  // "Desfazer" só quando foi este clique que marcou: se o lembrete automático já
  // tinha preenchido a coluna, limpar faria o lembrete sair de novo.
  redirect(withFlash(back, "tratado", { undo: changed ? { kind: "retorno", id } : null }));
}

// ---------- Financeiro ----------

export async function createPaymentAction(formData: FormData): Promise<void> {
  await requireFinance();
  const description = str(formData, "description");
  const amount = parseMoneyBR(str(formData, "amount"));
  if (!description || amount <= 0) redirect("/financeiro?erro=campos");

  const patientId = Number(str(formData, "patient_id")) || null;
  const status = str(formData, "status") === "pago" ? "pago" : "pendente";
  const dueDate = str(formData, "due_date") || todayISO();

  await sql`
    INSERT INTO payments (patient_id, description, amount_cents, method, status, due_date, paid_at)
    VALUES (${patientId}, ${description}, ${amount}, ${optional(formData, "method")}, ${status}, ${dueDate},
      ${status === "pago" ? todayISO() : null})`;
  revalidatePath("/", "layout");
  redirect("/financeiro?ok=lancamento");
}

export async function payPaymentAction(formData: FormData): Promise<void> {
  await requireFinance();
  const id = Number(str(formData, "id"));
  const back = safeBack(formData, "/financeiro");
  if (!id) redirect(back);
  // Só o que estava pendente: é isso que o "Desfazer" do aviso devolve.
  const paid = await sql`
    UPDATE payments SET status = 'pago', paid_at = ${todayISO()}, method = COALESCE(${optional(formData, "method")}, method)
    WHERE id = ${id} AND status = 'pendente'
    RETURNING id`;
  revalidatePath("/", "layout");
  redirect(paid.length > 0 ? withFlash(back, "pago", { undo: { kind: "pagamento", id } }) : back);
}

// ---------- Configurações ----------

export async function createProfessionalAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const name = str(formData, "name");
  if (!name) redirect("/configuracoes?erro=nome");
  await sql`INSERT INTO professionals (name, specialty, council, color)
    VALUES (${name}, ${str(formData, "specialty")}, ${str(formData, "council")}, ${str(formData, "color") || "#2f6553"})`;
  revalidatePath("/", "layout");
  redirect("/configuracoes?ok=profissional");
}

export async function toggleProfessionalAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = Number(str(formData, "id"));
  if (id) await sql`UPDATE professionals SET active = 1 - active WHERE id = ${id}`;
  revalidatePath("/", "layout");
  redirect("/configuracoes");
}

/**
 * Dados que a Memed exige do prescritor e que o cadastro antigo não tinha.
 * Guardados separados de `council` (texto livre), que continua servindo o
 * receituário A4 — a Memed precisa de conselho, número e UF em campos próprios.
 */
export async function updateProfessionalMemedAction(formData: FormData): Promise<void> {
  await requireAdmin();

  const id = Number(str(formData, "id"));
  if (!id) redirect("/configuracoes");

  const cpf = str(formData, "cpf").replace(/\D/g, "");
  const boardNumber = str(formData, "board_number").replace(/\D/g, "");
  const boardCode = str(formData, "board_code").toUpperCase();
  const boardState = str(formData, "board_state").toUpperCase();
  const birthDate = str(formData, "birth_date");
  const specialtyId = str(formData, "memed_specialty_id").replace(/\D/g, "");

  if (cpf && cpf.length !== 11) redirect("/configuracoes?erro=cpf_prof");

  await sql`
    UPDATE professionals SET
      cpf = ${cpf || null},
      board_code = ${boardCode || null},
      board_number = ${boardNumber || null},
      board_state = ${boardState || null},
      birth_date = ${birthDate || null},
      memed_specialty_id = ${specialtyId || null}
    WHERE id = ${id}`;
  revalidatePath("/", "layout");
  redirect("/configuracoes?ok=prescritor");
}

const SIGNATURE_TYPES = new Set(["image/png", "image/jpeg"]);
const SIGNATURE_MAX_BYTES = 300 * 1024;

/**
 * Assinatura digitalizada + RQE do profissional (migração 2026-09-16). A
 * imagem (PNG/JPEG, até 300 KB) vira data URL em `signature_image` e sai
 * impressa na folha dos documentos, com o carimbo (nome, conselho, RQE). Sem
 * arquivo novo e sem "remover", a assinatura atual não é tocada. Não é a
 * assinatura digital ICP-Brasil da receita — essa continua na Memed.
 */
export async function updateProfessionalSignatureAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = Number(str(formData, "id"));
  if (!id) redirect("/configuracoes");

  const rqe = str(formData, "rqe").slice(0, 20) || null;
  // Input de arquivo vazio manda um File de tamanho 0 — conta como "sem arquivo".
  const upload = formData.get("signature");
  const file = upload instanceof File && upload.size > 0 ? upload : null;

  // undefined = manter a atual; null = remover; string = a nova data URL.
  let signature: string | null | undefined;
  if (file) {
    if (!SIGNATURE_TYPES.has(file.type)) redirect("/configuracoes?erro=assinatura_tipo");
    if (file.size > SIGNATURE_MAX_BYTES) redirect("/configuracoes?erro=assinatura_tamanho");
    const bytes = Buffer.from(await file.arrayBuffer());
    signature = `data:${file.type};base64,${bytes.toString("base64")}`;
  } else if (str(formData, "remove_signature") === "1") {
    signature = null;
  }

  try {
    if (signature === undefined) {
      await sql`UPDATE professionals SET rqe = ${rqe} WHERE id = ${id}`;
    } else {
      await sql`UPDATE professionals SET rqe = ${rqe}, signature_image = ${signature} WHERE id = ${id}`;
    }
  } catch (error) {
    if (isMissingColumn(error)) redirect("/configuracoes?erro=migracao");
    throw error;
  }
  revalidatePath("/", "layout");
  redirect("/configuracoes?ok=assinatura");
}

export async function createUserAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const name = str(formData, "name");
  const email = str(formData, "email").toLowerCase();
  const password = String(formData.get("password") ?? "");
  const roleRaw = str(formData, "role");
  if (!name || !email || password.length < 8) redirect("/configuracoes?erro=usuario");

  const [existing] = await sql`SELECT id FROM users WHERE email = ${email}`;
  if (existing) redirect("/configuracoes?erro=email");

  await sql`INSERT INTO users (name, email, password_hash, role, professional_id)
    VALUES (${name}, ${email}, ${bcrypt.hashSync(password, 10)},
      ${isRole(roleRaw) ? roleRaw : "recepcao"},
      ${Number(str(formData, "professional_id")) || null})`;
  revalidatePath("/", "layout");
  redirect("/configuracoes?ok=usuario");
}

export async function updateClinicSettingsAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const entries: [string, string][] = [
    ["clinic_name", str(formData, "clinic_name") || "Plataforma Shinmed"],
    ["clinic_phone", str(formData, "clinic_phone")],
    ["clinic_address", str(formData, "clinic_address")],
    ["clinic_document", str(formData, "clinic_document")],
    // CNES é obrigatório no `setWorkplace` da Memed para novos parceiros.
    ["clinic_cnes", str(formData, "clinic_cnes").replace(/\D/g, "")],
    // Convênios aceitos, lista separada por vírgula — vira os "chips" da página pública.
    ["clinic_insurances", normalizeInsurances(str(formData, "clinic_insurances"))],
  ];
  await upsertSettings(entries);
  revalidatePath("/", "layout");
  redirect("/configuracoes?ok=clinica");
}

/**
 * Portal do paciente: `portal_pin` = "1" exige os 4 últimos dígitos do celular
 * antes de mostrar o portal. Formulário próprio para não mexer nos dados da
 * clínica ao salvar.
 */
export async function updatePortalSettingsAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const value = str(formData, "portal_pin") ? "1" : "0";
  await sql`INSERT INTO settings (key, value) VALUES ('portal_pin', ${value})
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`;
  revalidatePath("/", "layout");
  redirect("/configuracoes?ok=portal");
}

export async function toggleUserAction(formData: FormData): Promise<void> {
  const session = await requireAdmin();
  const id = Number(str(formData, "id"));
  if (id && id !== session.userId) await sql`UPDATE users SET active = 1 - active WHERE id = ${id}`;
  revalidatePath("/", "layout");
  redirect("/configuracoes");
}
