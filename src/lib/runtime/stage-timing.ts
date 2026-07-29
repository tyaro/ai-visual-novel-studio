/** 時間付きStageの待機を管理し、手動進行で早期完了できる。 */
export function waitForStageDuration(durationMs: number): {
  promise: Promise<void>;
  settleEarly: () => void;
} {
  let settled = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let resolvePromise: (() => void) | undefined;
  const promise = new Promise<void>((resolve) => {
    resolvePromise = () => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolve();
    };
    if (durationMs <= 0) {
      resolvePromise();
      return;
    }
    timer = setTimeout(() => resolvePromise?.(), durationMs);
  });
  return {
    promise,
    settleEarly: () => resolvePromise?.(),
  };
}
