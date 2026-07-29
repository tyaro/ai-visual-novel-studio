import { describe, expect, it } from "vitest";
import { resolveModalFocusLoopTarget } from "./modal-focus";

describe("resolveModalFocusLoopTarget", () => {
  it("wraps Tab from the last item to the first", () => {
    expect(resolveModalFocusLoopTarget(2, 3, false)).toBe(0);
  });

  it("wraps Shift+Tab from the first item to the last", () => {
    expect(resolveModalFocusLoopTarget(0, 3, true)).toBe(2);
  });

  it("enters at the first item when focus is outside", () => {
    expect(resolveModalFocusLoopTarget(-1, 3, false)).toBe(0);
  });

  it("enters at the last item with Shift+Tab when focus is outside", () => {
    expect(resolveModalFocusLoopTarget(-1, 3, true)).toBe(2);
  });

  it("lets the browser advance within the modal", () => {
    expect(resolveModalFocusLoopTarget(1, 3, false)).toBeNull();
    expect(resolveModalFocusLoopTarget(1, 3, true)).toBeNull();
  });

  it("does not select a target for an empty modal", () => {
    expect(resolveModalFocusLoopTarget(-1, 0, false)).toBeNull();
  });
});
