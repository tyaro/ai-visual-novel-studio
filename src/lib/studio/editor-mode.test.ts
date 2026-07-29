import { describe, expect, it } from "vitest";
import { STUDIO_EDITOR_MODES } from "./editor-mode";

describe("STUDIO_EDITOR_MODES", () => {
  it("keeps the production modes in their established order", () => {
    expect(STUDIO_EDITOR_MODES.map((mode) => mode.id)).toEqual([
      "chat",
      "bible",
      "characters",
      "story",
      "branches",
      "variables",
      "settings",
    ]);
  });

  it("provides a unique icon and Japanese label for every mode", () => {
    expect(new Set(STUDIO_EDITOR_MODES.map((mode) => mode.icon)).size).toBe(
      STUDIO_EDITOR_MODES.length,
    );
    expect(new Set(STUDIO_EDITOR_MODES.map((mode) => mode.label)).size).toBe(
      STUDIO_EDITOR_MODES.length,
    );
    expect(
      STUDIO_EDITOR_MODES.every(
        (mode) => mode.icon.length > 0 && mode.label.length > 0,
      ),
    ).toBe(true);
  });
});
