import { writable, type Readable } from "svelte/store";
import {
  runDraftTransition,
  type DraftTransition,
  type EditorDraftGuard,
} from "./draft-guard";

export interface PendingDraftTransition {
  guard: EditorDraftGuard;
  proceed: DraftTransition;
}

export interface DraftTransitionCoordinatorState {
  activeGuard: EditorDraftGuard | null;
  pending: PendingDraftTransition | null;
  busy: boolean;
}

export interface DraftTransitionCoordinator
  extends Readable<DraftTransitionCoordinatorState> {
  setGuard: (guard: EditorDraftGuard | null) => void;
  request: (proceed: DraftTransition) => void;
  applyAndContinue: () => Promise<void>;
  discardAndContinue: () => Promise<void>;
  stay: () => void;
  clear: () => void;
}

const INITIAL_STATE: DraftTransitionCoordinatorState = {
  activeGuard: null,
  pending: null,
  busy: false,
};

export function createDraftTransitionCoordinator(): DraftTransitionCoordinator {
  const store = writable<DraftTransitionCoordinatorState>(INITIAL_STATE);
  let current = INITIAL_STATE;

  function publish(next: DraftTransitionCoordinatorState): void {
    current = next;
    store.set(next);
  }

  function setGuard(guard: EditorDraftGuard | null): void {
    publish({ ...current, activeGuard: guard });
  }

  function request(proceed: DraftTransition): void {
    if (current.pending || current.busy) return;
    runDraftTransition(
      current.activeGuard,
      proceed,
      (guard, guardedProceed) => {
        publish({
          ...current,
          pending: { guard, proceed: guardedProceed },
        });
      },
    );
  }

  async function finish(pending: PendingDraftTransition): Promise<void> {
    publish({ activeGuard: null, pending: null, busy: true });
    try {
      await pending.proceed();
    } finally {
      publish({ ...current, busy: false });
    }
  }

  async function applyAndContinue(): Promise<void> {
    const pending = current.pending;
    if (!pending || current.busy || !pending.guard.canApply) return;
    publish({ ...current, busy: true });
    let applied = false;
    try {
      applied = pending.guard.apply();
    } finally {
      if (!applied) publish({ ...current, busy: false });
    }
    if (applied) await finish(pending);
  }

  async function discardAndContinue(): Promise<void> {
    const pending = current.pending;
    if (!pending || current.busy) return;
    publish({ ...current, busy: true });
    try {
      pending.guard.discard();
    } catch (error) {
      publish({ ...current, busy: false });
      throw error;
    }
    await finish(pending);
  }

  function stay(): void {
    if (current.busy) return;
    publish({ ...current, pending: null });
  }

  function clear(): void {
    publish(INITIAL_STATE);
  }

  return {
    subscribe: store.subscribe,
    setGuard,
    request,
    applyAndContinue,
    discardAndContinue,
    stay,
    clear,
  };
}
