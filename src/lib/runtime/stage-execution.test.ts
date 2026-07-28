import { describe, expect, it } from "vitest";
import {
  canCommitRuntimeAsset,
  canCommitRuntimeStage,
  canCommitRuntimeStageAfterUpdate,
  RuntimeBgmPlaybackGuard,
  RuntimeStageExecutionGuard,
  isCurrentRuntimeBgmSource,
  runRuntimeStageSideEffect,
  runtimeStageExecutionKey,
} from "./stage-execution";

describe("RuntimeStageExecutionGuard", () => {
  it("blocks duplicate reactive execution until the frame changes", () => {
    const guard = new RuntimeStageExecutionGuard();
    const key = runtimeStageExecutionKey("scene-a", "node-stage");

    expect(guard.tryBegin(key)).toBe(true);
    expect(guard.tryBegin(key)).toBe(false);
    guard.complete(key);
    expect(guard.tryBegin(key)).toBe(false);

    guard.leaveStage();
    expect(guard.tryBegin(key)).toBe(true);
  });

  it("does not release a different in-flight action", () => {
    const guard = new RuntimeStageExecutionGuard();
    expect(guard.tryBegin(runtimeStageExecutionKey("scene-a", "node-a"))).toBe(
      true,
    );
    guard.complete(runtimeStageExecutionKey("scene-a", "node-b"));
    expect(
      guard.tryBegin(runtimeStageExecutionKey("scene-a", "node-b")),
    ).toBe(false);
  });

  it("allows a new execution after an in-flight action is cancelled", () => {
    const guard = new RuntimeStageExecutionGuard();
    const oldKey = runtimeStageExecutionKey("scene-a", "node-old");
    const newKey = runtimeStageExecutionKey("scene-b", "node-new");
    expect(guard.tryBegin(oldKey)).toBe(true);

    guard.cancel();
    expect(guard.tryBegin(newKey)).toBe(true);
    guard.complete(oldKey);
    expect(guard.tryBegin(newKey)).toBe(false);
  });

  it("rejects an old asynchronous completion after cancellation", () => {
    const key = runtimeStageExecutionKey("scene-a", "node-stage");
    expect(
      canCommitRuntimeStage({
        startedGeneration: 3,
        currentGeneration: 4,
        startedKey: key,
        currentKey: key,
      }),
    ).toBe(false);
    expect(
      canCommitRuntimeStage({
        startedGeneration: 4,
        currentGeneration: 4,
        startedKey: key,
        currentKey: runtimeStageExecutionKey("scene-b", "node-stage"),
      }),
    ).toBe(false);
  });

  it("commits a synchronous Stage only after the UI update boundary", async () => {
    let releaseUpdate: (() => void) | undefined;
    const updateBoundary = new Promise<void>((resolve) => {
      releaseUpdate = resolve;
    });
    let sampled = false;
    const key = runtimeStageExecutionKey("scene-a", "node-stage");
    const result = canCommitRuntimeStageAfterUpdate(
      () => updateBoundary,
      () => {
        sampled = true;
        return {
          startedGeneration: 4,
          currentGeneration: 4,
          startedKey: key,
          currentKey: key,
        };
      },
    );

    expect(sampled).toBe(false);
    releaseUpdate?.();
    await expect(result).resolves.toBe(true);
    expect(sampled).toBe(true);
  });

  it("rechecks cancellation after the UI update boundary", async () => {
    let releaseUpdate: (() => void) | undefined;
    const updateBoundary = new Promise<void>((resolve) => {
      releaseUpdate = resolve;
    });
    let currentGeneration = 7;
    const key = runtimeStageExecutionKey("scene-a", "node-stage");
    const result = canCommitRuntimeStageAfterUpdate(
      () => updateBoundary,
      () => ({
        startedGeneration: 7,
        currentGeneration,
        startedKey: key,
        currentKey: key,
      }),
    );

    currentGeneration = 8;
    releaseUpdate?.();
    await expect(result).resolves.toBe(false);
  });

  it("does not run effect or warning callbacks for a stale action", () => {
    const calls: string[] = [];
    const ran = runRuntimeStageSideEffect(
      {
        startedGeneration: 2,
        currentGeneration: 3,
        startedKey: "old",
        currentKey: "old",
      },
      () => calls.push("effect"),
    );
    expect(ran).toBe(false);
    expect(calls).toEqual([]);
  });
});

describe("RuntimeBgmPlaybackGuard", () => {
  it("allows the same BGM to restart after a stop", () => {
    const guard = new RuntimeBgmPlaybackGuard();
    expect(guard.tryBegin("asset-bgm\u0000data:audio")).toBe(true);
    expect(guard.tryBegin("asset-bgm\u0000data:audio")).toBe(false);
    guard.reset();
    expect(guard.tryBegin("asset-bgm\u0000data:audio")).toBe(true);
  });

  it("rejects delayed events from an old BGM source", () => {
    expect(
      isCurrentRuntimeBgmSource({
        eventAssetId: "bgm-old",
        eventUrl: "data:old",
        currentAssetId: "bgm-new",
        currentUrl: "data:new",
      }),
    ).toBe(false);
    expect(
      isCurrentRuntimeBgmSource({
        eventAssetId: "bgm-new",
        eventUrl: "data:new",
        currentAssetId: "bgm-new",
        currentUrl: "data:new",
      }),
    ).toBe(true);
  });
});

describe("runtime asset cache generation", () => {
  it("rejects an old Project asset load after context replacement", () => {
    expect(canCommitRuntimeAsset(4, 4)).toBe(true);
    expect(canCommitRuntimeAsset(4, 5)).toBe(false);
  });
});
