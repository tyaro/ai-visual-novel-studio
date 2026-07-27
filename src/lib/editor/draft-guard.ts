export interface EditorDraftGuard {
  id: string;
  label: string;
  dirty: boolean;
  canApply: boolean;
  apply: () => boolean;
  discard: () => void;
}

export type DraftGuardReporter = (guard: EditorDraftGuard | null) => void;
export type DraftTransition = () => void | Promise<void>;
export type DraftTransitionRequester = (proceed: DraftTransition) => void;

export function normalizedDraftsEqual<T>(
  baseline: T | null,
  draft: T | null,
  normalize: (value: T) => T,
): boolean {
  if (baseline === null || draft === null) return baseline === draft;
  return JSON.stringify(normalize(baseline)) === JSON.stringify(normalize(draft));
}

export function runDraftTransition(
  guard: EditorDraftGuard | null,
  proceed: DraftTransition,
  requestConfirmation: (
    guard: EditorDraftGuard,
    proceed: DraftTransition,
  ) => void,
): void {
  if (guard?.dirty) {
    requestConfirmation(guard, proceed);
    return;
  }
  void proceed();
}
