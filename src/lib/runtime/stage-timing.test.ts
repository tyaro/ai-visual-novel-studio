import { describe, expect, it, vi } from "vitest";
import { waitForStageDuration } from "./stage-timing";

describe("waitForStageDuration", () => {
  it("resolves immediately for zero duration", async () => {
    const wait = waitForStageDuration(0);
    await expect(wait.promise).resolves.toBeUndefined();
  });

  it("can settle early before the timer fires", async () => {
    vi.useFakeTimers();
    const wait = waitForStageDuration(1_000);
    let settled = false;
    void wait.promise.then(() => {
      settled = true;
    });
    wait.settleEarly();
    await Promise.resolve();
    expect(settled).toBe(true);
    vi.useRealTimers();
  });
});
