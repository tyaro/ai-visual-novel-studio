import type { RuntimeSaveSummary } from "../domain/types";

export const RUNTIME_SAVE_VERSION = 2;
export const QUICK_SAVE_SLOT = "quick";

export const MANUAL_SAVE_SLOTS = Array.from(
  { length: 8 },
  (_, index) => `save-${index + 1}`,
);

export const RUNTIME_SAVE_SLOTS = [
  QUICK_SAVE_SLOT,
  ...MANUAL_SAVE_SLOTS,
] as const;

export function runtimeSaveBySlot(
  summaries: RuntimeSaveSummary[],
  slot: string,
): RuntimeSaveSummary | undefined {
  return summaries.find((summary) => summary.slot === slot);
}
