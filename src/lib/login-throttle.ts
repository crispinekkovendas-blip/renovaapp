/**
 * Freio para senha (ou código) errado: 5 tentativas erradas em 15 minutos
 * travam aquela chave por 15 minutos, contados da última. Fica na memória da
 * instância — não segura um ataque distribuído, mas acaba com o chute em
 * sequência.
 *
 * Chaves em uso: o e-mail (login do site e do app contam juntos), `ip:<ip>`
 * no login do site (limite maior: a clínica inteira sai pelo mesmo IP) e
 * `pin:<paciente>` no código de acesso do portal.
 */

const WINDOW_MS = 15 * 60_000;
export const MAX_FAILURES = 5;
const failures = new Map<string, number[]>();

/**
 * Hash bcrypt (custo 10) de um texto aleatório que ninguém sabe: conta
 * inexistente também passa pelo bcrypt, e o tempo da resposta não denuncia
 * quais e-mails existem.
 */
export const DUMMY_PASSWORD_HASH = "$2b$10$ooKyPlZkMbPIe5gMujf5OepViy8ALxRcT.ByvITxDWCcwtGMbelja";

function recent(key: string, now: number): number[] {
  const list = (failures.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  if (list.length) failures.set(key, list);
  else failures.delete(key);
  return list;
}

/** Quanto falta para destravar (ms); 0 se pode tentar. */
export function loginLockedFor(key: string, now = Date.now(), max = MAX_FAILURES): number {
  const list = recent(key, now);
  if (list.length < max) return 0;
  return WINDOW_MS - (now - list[list.length - 1]);
}

export function loginFailed(key: string, now = Date.now()): void {
  failures.set(key, [...recent(key, now), now]);
}

export function loginSucceeded(key: string): void {
  failures.delete(key);
}

/** "Tente de novo em N min" — nunca 0. */
export function lockMinutes(ms: number): number {
  return Math.max(1, Math.ceil(ms / 60_000));
}
