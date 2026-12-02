"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { discardDraftAction, saveDraftAction } from "@/lib/actions-drafts";
import { draftIsEmpty, serializeDraft } from "@/lib/drafts";
import type { DraftState } from "@/lib/drafts";
import { removeLocalDraft, saveLocalDraft } from "@/lib/local-drafts";

/**
 * O rascunho do compositor aberto: guarda sozinho alguns segundos depois de
 * cada mudança e, de novo, ao fechar (`flush`). Vai para o banco; sem a
 * migração (ou se o banco falhar) vai para o navegador — nunca se perde o que
 * foi montado por causa disso.
 *
 * Os salvamentos passam por uma fila: fechar logo depois de um autosave não
 * cria duas linhas do mesmo rascunho.
 */

export type DraftStatus =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "saved"; at: string; where: "banco" | "navegador" }
  | { kind: "error" };

const AUTOSAVE_MS = 6000;

function clock(): string {
  return new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

export function useDraft({
  patientId,
  initialId,
  state,
}: {
  patientId: number;
  initialId: string | null;
  /** O que está montado agora (pilha, receituário, editor). */
  state: DraftState;
}): { draftId: string | null; status: DraftStatus; flush(): Promise<void>; stop(): void; resume(): void } {
  const [draftId, setDraftId] = useState<string | null>(initialId);
  const [status, setStatus] = useState<DraftStatus>({ kind: "idle" });
  const idRef = useRef<string | null>(initialId);
  /**
   * Emitindo: o autosave para. Sem isto, um autosave que disparasse enquanto
   * a emissão viajava (alguns segundos, num servidor frio) recriava o
   * rascunho da receita já emitida — e dias depois alguém o continuava e
   * emitia de novo. Só o automático para: fechar (`flush`) sempre guarda, e
   * se a emissão volta com erro o compositor chama `resume`.
   */
  const stoppedRef = useRef(false);
  const stateRef = useRef(state);
  stateRef.current = state;
  const json = serializeDraft(state);
  // O que já está guardado: o estado de abertura conta como salvo (abrir e fechar não grava nada).
  const savedRef = useRef(json);
  const queue = useRef<Promise<void>>(Promise.resolve());

  const setId = useCallback((id: string | null) => {
    idRef.current = id;
    setDraftId(id);
  }, []);

  /** `auto`: veio do relógio do autosave, não de quem fechou o compositor. */
  const saveNow = useCallback(async (auto: boolean) => {
    const halted = () => auto && stoppedRef.current;
    if (halted()) return;
    const current = stateRef.current;
    const currentJson = serializeDraft(current);
    if (currentJson === savedRef.current) return;
    const id = idRef.current;

    if (draftIsEmpty(current)) {
      // Esvaziou: o rascunho some da lista.
      if (id?.startsWith("local-")) removeLocalDraft(patientId, id);
      else if (id) await saveDraftAction(patientId, Number(id), currentJson).catch(() => undefined);
      setId(null);
      savedRef.current = currentJson;
      setStatus({ kind: "idle" });
      return;
    }

    setStatus({ kind: "saving" });
    if (!id?.startsWith("local-")) {
      try {
        const result = await saveDraftAction(patientId, id ? Number(id) : null, currentJson);
        if (halted()) {
          // A emissão saiu enquanto este salvamento viajava. Se ele criou uma linha (rascunho
          // novo, ou o antigo que a emissão já tinha apagado), ela não pode ficar na ficha.
          if ("id" in result && String(result.id) !== id) void discardDraftAction(patientId, result.id);
          return;
        }
        if ("id" in result) {
          setId(String(result.id));
          savedRef.current = currentJson;
          setStatus({ kind: "saved", at: clock(), where: "banco" });
          return;
        }
      } catch {
        // Rede ou servidor: cai para o navegador logo abaixo.
      }
    }
    // Emitido no meio do caminho: o rascunho do navegador já foi apagado e não volta.
    if (halted()) return;
    setId(saveLocalDraft(patientId, id?.startsWith("local-") ? id : null, current));
    savedRef.current = currentJson;
    setStatus({ kind: "saved", at: clock(), where: "navegador" });
  }, [patientId, setId]);

  const enqueue = useCallback(
    (auto: boolean) => {
      const run = () => saveNow(auto);
      queue.current = queue.current.then(run, run);
      return queue.current;
    },
    [saveNow]
  );
  const flush = useCallback(() => enqueue(false), [enqueue]);

  // Autosave: alguns segundos depois da última mudança.
  useEffect(() => {
    if (json === savedRef.current) return;
    const timer = setTimeout(() => void enqueue(true), AUTOSAVE_MS);
    return () => clearTimeout(timer);
  }, [json, enqueue]);

  const stop = useCallback(() => {
    stoppedRef.current = true;
  }, []);
  const resume = useCallback(() => {
    stoppedRef.current = false;
  }, []);

  return { draftId, status, flush, stop, resume };
}
