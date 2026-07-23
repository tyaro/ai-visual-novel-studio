import { describe, expect, it } from "vitest";
import { applyProjectCommand } from "./commands";
import { sampleProject } from "./sample-project";

const now = "2026-07-22T12:00:00.000Z";

describe("applyProjectCommand", () => {
  it("renames a project without mutating the source", () => {
    const source = structuredClone(sampleProject);
    const result = applyProjectCommand(
      source,
      { type: "project.rename", payload: { title: "夏空メモリーズ" } },
      now,
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.project.title).toBe("夏空メモリーズ");
    expect(result.project.updatedAt).toBe(now);
    expect(source.title).toBe("春風メモリーズ");
  });

  it("upserts a character", () => {
    const result = applyProjectCommand(sampleProject, {
      type: "character.upsert",
      payload: {
        id: "character-itsuki",
        name: "一樹",
        role: "protagonist",
        summary: "卒業を控えた主人公。",
        traits: ["誠実"],
        portraits: [],
      },
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.project.characters).toHaveLength(2);
    expect(result.project.characters[1].name).toBe("一樹");
  });

  it("rejects a missing start scene", () => {
    const result = applyProjectCommand(sampleProject, {
      type: "story.start.set",
      payload: { sceneId: "scene-missing" },
    });

    expect(result).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
  });

  it("rejects invalid game dimensions", () => {
    const result = applyProjectCommand(sampleProject, {
      type: "settings.update",
      payload: { gameWidth: 0 },
    });

    expect(result).toMatchObject({ ok: false, error: { code: "INVALID_VALUE" } });
  });

  it("does not delete a referenced asset", () => {
    const result = applyProjectCommand(sampleProject, {
      type: "entity.delete",
      payload: { entityType: "asset", id: "asset-classroom-evening" },
    });

    expect(result).toMatchObject({ ok: false, error: { code: "ENTITY_IN_USE" } });
  });
});
