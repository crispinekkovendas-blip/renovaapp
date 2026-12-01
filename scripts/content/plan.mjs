// O que fazer com cada arquivo privado no pull e no push — puro, sem disco nem
// banco, para o teste (src/lib/content-sync.test.mjs) cobrar cada caso.
//
// Até 30/11/2026 o pull (que roda antes de todo build) trocava qualquer
// arquivo diferente do banco pela cópia do banco, e o push gravava por cima do
// que estivesse no banco. Uma correção de dose feita no disco e ainda não
// enviada sumia no `npm run build`; um push de uma cópia velha desfazia uma
// errata mais nova. Agora cada lado sabe qual era a última versão em comum
// (`base`, a sha da última sincronização, guardada em .content-sync.json) e
// só sobrescreve quem não mudou desde ela.
//
// Entradas: as sha256 do disco (`disk`), do banco (`db`) e da última
// sincronização (`base`); `null` quando não há. `force` vem de --force;
// `trustDb` é o build na Vercel ou no CI, onde o banco é a fonte e o disco
// não tem edição de ninguém.

/**
 * @typedef {{ disk: string | null, db: string | null, base: string | null, force?: boolean, trustDb?: boolean }} FileState
 * @typedef {{ action: string, base?: string, level?: "info" | "aviso" | "erro", note?: string }} Plan
 */

/** @param {FileState} s @returns {Plan} */
export function planPull({ disk, db, base, force = false, trustDb = false }) {
  if (db === null) {
    if (disk === null) return { action: "error", level: "erro", note: "não está no banco nem no disco" };
    return { action: "skip", level: "aviso", note: "ainda não está no banco (rode content:push)" };
  }
  if (disk === db) return { action: "same", base: db };
  if (disk === null) return { action: "write", base: db };
  if (force || trustDb) return { action: "write", base: db, level: "info", note: "trocado pelo do banco (cópia do disco guardada)" };
  if (base === disk) return { action: "write", base: db, level: "info", note: "o banco tinha versão mais nova (cópia do disco guardada)" };
  if (base === db) {
    return { action: "keep", level: "aviso", note: "edição local ainda NÃO enviada ao banco: mantida no disco (rode content:push)" };
  }
  if (base === null) {
    return {
      action: "keep",
      level: "aviso",
      note: "diferente do banco e sem registro da última sincronização: mantido o do disco. Confira; content:pull -- --force traz o do banco, content:push -- --force envia o do disco",
    };
  }
  return {
    action: "conflict",
    level: "erro",
    note: "CONFLITO: o disco e o banco mudaram desde a última sincronização. Nada foi trocado; decida qual fica (content:pull -- --force ou content:push -- --force)",
  };
}

/** @param {FileState} s @returns {Plan} */
export function planPush({ disk, db, base, force = false }) {
  if (disk === null) return { action: "error", level: "erro", note: "não existe no disco" };
  if (disk === db) return { action: "same", base: disk };
  if (db === null) return { action: "insert", base: disk };
  if (force) return { action: "overwrite", base: disk, level: "info", note: "gravado por cima do banco (cópia do banco guardada)" };
  if (base === db) return { action: "update", base: disk };
  if (base === disk) {
    return { action: "refuse", level: "erro", note: "o banco tem versão mais nova que este disco: rode content:pull antes (nada foi enviado)" };
  }
  if (base === null) {
    return {
      action: "refuse",
      level: "erro",
      note: "diferente do banco e sem registro da última sincronização: nada foi enviado. Confira com content:status; content:push -- --force envia mesmo assim",
    };
  }
  return {
    action: "refuse",
    level: "erro",
    note: "CONFLITO: o disco e o banco mudaram desde a última sincronização. Nada foi enviado; decida qual fica (content:pull -- --force ou content:push -- --force)",
  };
}

/** Uma palavra para o content:status. @param {FileState} s */
export function describeState({ disk, db, base }) {
  if (db === null) return disk === null ? "FALTA" : "só no disco";
  if (disk === null) return "só no banco";
  if (disk === db) return "igual";
  if (base === db) return "NÃO ENVIADO";
  if (base === disk) return "banco + novo";
  if (base === null) return "DIFERENTE";
  return "CONFLITO";
}
