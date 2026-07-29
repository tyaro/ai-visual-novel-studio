import { get } from "svelte/store";
import { describe, expect, it, vi } from "vitest";
import type { EditorDraftGuard } from "./draft-guard";
import { createDraftTransitionCoordinator } from "./draft-transition-coordinator";

function guard(
  overrides: Partial<EditorDraftGuard> = {},
): EditorDraftGuard {
  return {
    id: "story:scene-1",
    label: "シーン「プロローグ」",
    dirty: true,
    canApply: true,
    apply: () => true,
    discard: () => undefined,
    ...overrides,
  };
}

describe("draft transition coordinator", () => {
  it("proceeds immediately without a dirty guard", () => {
    const coordinator = createDraftTransitionCoordinator();
    const proceed = vi.fn();
    coordinator.request(proceed);
    expect(proceed).toHaveBeenCalledOnce();
    expect(get(coordinator).pending).toBeNull();
  });

  it("stores a dirty transition and blocks a second request", () => {
    const coordinator = createDraftTransitionCoordinator();
    const first = vi.fn();
    const second = vi.fn();
    coordinator.setGuard(guard());
    coordinator.request(first);
    coordinator.request(second);
    expect(get(coordinator).pending?.proceed).toBe(first);
    expect(first).not.toHaveBeenCalled();
    expect(second).not.toHaveBeenCalled();
  });

  it("applies and continues before clearing the busy state", async () => {
    const coordinator = createDraftTransitionCoordinator();
    const apply = vi.fn(() => true);
    const proceed = vi.fn();
    coordinator.setGuard(guard({ apply }));
    coordinator.request(proceed);
    await coordinator.applyAndContinue();
    expect(apply).toHaveBeenCalledOnce();
    expect(proceed).toHaveBeenCalledOnce();
    expect(get(coordinator)).toEqual({
      activeGuard: null,
      pending: null,
      busy: false,
    });
  });

  it("keeps the pending transition when apply returns false", async () => {
    const coordinator = createDraftTransitionCoordinator();
    const activeGuard = guard({ apply: () => false });
    coordinator.setGuard(activeGuard);
    coordinator.request(vi.fn());
    await coordinator.applyAndContinue();
    expect(get(coordinator)).toEqual({
      activeGuard,
      pending: {
        guard: activeGuard,
        proceed: expect.any(Function),
      },
      busy: false,
    });
  });

  it("discards and continues", async () => {
    const coordinator = createDraftTransitionCoordinator();
    const discard = vi.fn();
    const proceed = vi.fn();
    coordinator.setGuard(guard({ discard }));
    coordinator.request(proceed);
    await coordinator.discardAndContinue();
    expect(discard).toHaveBeenCalledOnce();
    expect(proceed).toHaveBeenCalledOnce();
    expect(get(coordinator).pending).toBeNull();
  });

  it("stays without changing the active draft", () => {
    const coordinator = createDraftTransitionCoordinator();
    const activeGuard = guard();
    coordinator.setGuard(activeGuard);
    coordinator.request(vi.fn());
    coordinator.stay();
    expect(get(coordinator)).toEqual({
      activeGuard,
      pending: null,
      busy: false,
    });
  });

  it("releases busy when the deferred transition rejects", async () => {
    const coordinator = createDraftTransitionCoordinator();
    coordinator.setGuard(guard());
    coordinator.request(() => Promise.reject(new Error("transition failed")));
    await expect(coordinator.applyAndContinue()).rejects.toThrow(
      "transition failed",
    );
    expect(get(coordinator)).toEqual({
      activeGuard: null,
      pending: null,
      busy: false,
    });
  });

  it("clears active and pending state for a Project switch", () => {
    const coordinator = createDraftTransitionCoordinator();
    coordinator.setGuard(guard());
    coordinator.request(vi.fn());
    coordinator.clear();
    expect(get(coordinator)).toEqual({
      activeGuard: null,
      pending: null,
      busy: false,
    });
  });
});
