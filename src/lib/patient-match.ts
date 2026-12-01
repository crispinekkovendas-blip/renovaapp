/**
 * Quem agenda online diz nome e telefone. Até 30/11/2026 o telefone bastava:
 * o agendamento caía na ficha do primeiro paciente com aquele número, e o nome
 * digitado se perdia — a mãe que marcava para o filho com o próprio celular
 * entrava na agenda como a mãe, e um número digitado errado punha a consulta
 * na ficha de um estranho. Agora a ficha só é reaproveitada quando o nome
 * também bate. Puro, sem banco.
 */

/** Partículas que não distinguem ninguém: "Maria da Silva" = "Maria Silva". */
const PARTICLES: ReadonlySet<string> = new Set(["da", "das", "de", "di", "do", "dos", "du", "e", "y"]);

/** Minúsculas, sem acento nem pontuação, palavras separadas por um espaço. */
export function normalizePersonName(name: string): string {
  return (name ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function words(name: string): string[] {
  return normalizePersonName(name)
    .split(" ")
    .filter((word) => word && !PARTICLES.has(word));
}

/**
 * O nome digitado no agendamento é o da pessoa da ficha? Sim quando o primeiro
 * nome é o mesmo e cada outra palavra digitada está no nome da ficha
 * ("Maria Souza" casa com "Maria da Silva Souza"). Só o primeiro nome
 * ("Maria") casa apenas com uma ficha que também tem um nome só — "Maria"
 * sozinha pode ser qualquer Maria da família.
 */
export function sameBooker(typed: string, registered: string): boolean {
  const mine = words(typed);
  const theirs = words(registered);
  if (mine.length === 0 || theirs.length === 0) return false;
  if (mine[0] !== theirs[0]) return false;
  if (mine.length === 1) return theirs.length === 1;
  const rest = new Set(theirs.slice(1));
  return mine.slice(1).every((word) => rest.has(word));
}

/** A ficha a reaproveitar entre as que têm o mesmo telefone (a mais antiga que bate), ou null. */
export function pickBooker<T extends { id: number; name: string }>(typed: string, candidates: ReadonlyArray<T>): T | null {
  return [...candidates].sort((a, b) => a.id - b.id).find((candidate) => sameBooker(typed, candidate.name)) ?? null;
}

/** Observação gravada na ficha nova quando o telefone já estava em outra (a recepção confere). */
export const SHARED_PHONE_NOTE =
  "Cadastro criado pelo agendamento online. O telefone informado já está na ficha de outro paciente: confira se é a mesma pessoa (ou um parente) antes do atendimento.";
