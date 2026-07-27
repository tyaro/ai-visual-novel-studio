import { describe, expect, it, vi } from "vitest";
import {
  normalizedDraftsEqual,
  runDraftTransition,
  type EditorDraftGuard,
} from "./draft-guard";

interface Draft {
  name: string;
  tags: string[];
}

function normalize(value: Draft): Draft {
  return {
    name: value.name.trim(),
    tags: value.tags.map((tag) => tag.trim()).filter(Boolean),
  };
}

function guard(dirty: boolean): EditorDraftGuard {
  return {
    id: "character:1",
    label: "キャラクター「一樹」",
    dirty,
    canApply: true,
    apply: () => true,
    discard: () => undefined,
  };
}

describe("draft guard", () => {
  it("compares normalized drafts", () => {
    expect(
      normalizedDraftsEqual(
        { name: " 一樹 ", tags: [" 主人公", ""] },
        { name: "一樹", tags: ["主人公"] },
        normalize,
      ),
    ).toBe(true);
    expect(
      normalizedDraftsEqual(
        { name: "一樹", tags: [] },
        { name: "和樹", tags: [] },
        normalize,
      ),
    ).toBe(false);
  });

  it("treats a new draft without a baseline as dirty", () => {
    expect(
      normalizedDraftsEqual(null, { name: "新規", tags: [] }, normalize),
    ).toBe(false);
    expect(normalizedDraftsEqual<Draft>(null, null, normalize)).toBe(true);
  });

  it("proceeds immediately when no dirty guard exists", () => {
    const proceed = vi.fn();
    const requestConfirmation = vi.fn();
    runDraftTransition(guard(false), proceed, requestConfirmation);
    expect(proceed).toHaveBeenCalledOnce();
    expect(requestConfirmation).not.toHaveBeenCalled();
  });

  it("defers a dirty transition to the confirmation handler", () => {
    const proceed = vi.fn();
    const requestConfirmation = vi.fn();
    const activeGuard = guard(true);
    runDraftTransition(activeGuard, proceed, requestConfirmation);
    expect(proceed).not.toHaveBeenCalled();
    expect(requestConfirmation).toHaveBeenCalledWith(activeGuard, proceed);
  });
});
