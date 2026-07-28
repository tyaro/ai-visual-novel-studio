export class RuntimeStageExecutionGuard {
  private processingKey: string | null = null;
  private completedKey: string | null = null;

  tryBegin(key: string): boolean {
    if (
      !key ||
      this.processingKey !== null ||
      this.completedKey === key
    ) {
      return false;
    }
    this.processingKey = key;
    return true;
  }

  complete(key: string): void {
    if (this.processingKey !== key) return;
    this.processingKey = null;
    this.completedKey = key;
  }

  cancel(): void {
    this.processingKey = null;
    this.completedKey = null;
  }

  leaveStage(): void {
    if (this.processingKey === null) this.completedKey = null;
  }
}

export function runtimeStageExecutionKey(
  sceneId: string,
  nodeId: string,
): string {
  return `${sceneId}\u0000${nodeId}`;
}

export function canCommitRuntimeStage(input: {
  startedGeneration: number;
  currentGeneration: number;
  startedKey: string;
  currentKey: string | null;
}): boolean {
  return (
    input.startedGeneration === input.currentGeneration &&
    input.startedKey === input.currentKey
  );
}

export async function canCommitRuntimeStageAfterUpdate(
  waitForUpdate: () => Promise<void>,
  readState: () => Parameters<typeof canCommitRuntimeStage>[0],
): Promise<boolean> {
  await waitForUpdate();
  return canCommitRuntimeStage(readState());
}

export function runRuntimeStageSideEffect(
  input: Parameters<typeof canCommitRuntimeStage>[0],
  effect: () => void,
): boolean {
  if (!canCommitRuntimeStage(input)) return false;
  effect();
  return true;
}

export function canCommitRuntimeAsset(
  startedGeneration: number,
  currentGeneration: number,
): boolean {
  return startedGeneration === currentGeneration;
}

export class RuntimeBgmPlaybackGuard {
  private playbackKey: string | null = null;

  tryBegin(key: string): boolean {
    if (!key || this.playbackKey === key) return false;
    this.playbackKey = key;
    return true;
  }

  reset(): void {
    this.playbackKey = null;
  }
}

export function isCurrentRuntimeBgmSource(input: {
  eventAssetId: string;
  eventUrl: string;
  currentAssetId: string | undefined;
  currentUrl: string | undefined;
}): boolean {
  return (
    Boolean(input.eventAssetId) &&
    Boolean(input.eventUrl) &&
    input.eventAssetId === input.currentAssetId &&
    input.eventUrl === input.currentUrl
  );
}
