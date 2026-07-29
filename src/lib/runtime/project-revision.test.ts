import { describe, expect, it } from "vitest";
import { applyProjectCommand, type ProjectCommand } from "../domain/commands";
import { createBlankProject } from "../domain/project";
import type { Project } from "../domain/types";
import { createRuntimeProjectRevision } from "./project-revision";

describe("Runtime Project revision", () => {
  it("ignores a persistence-only updatedAt change", () => {
    const project = createBlankProject(
      "保存継続テスト",
      "2026-07-29T00:00:00.000Z",
    );
    const savedProject = {
      ...structuredClone(project),
      updatedAt: "2026-07-29T01:00:00.000Z",
    };

    expect(createRuntimeProjectRevision(savedProject)).toBe(
      createRuntimeProjectRevision(project),
    );
  });

  it("ignores Object key ordering across a save boundary", () => {
    const project = createBlankProject(
      "キー順テスト",
      "2026-07-29T00:00:00.000Z",
    );
    const reorderedSettings = Object.fromEntries(
      Object.entries(project.settings).reverse(),
    ) as unknown as Project["settings"];
    const reorderedProject = Object.fromEntries(
      Object.entries({ ...project, settings: reorderedSettings }).reverse(),
    ) as unknown as Project;

    expect(createRuntimeProjectRevision(reorderedProject)).toBe(
      createRuntimeProjectRevision(project),
    );
  });

  it.each<ProjectCommand>([
    {
      type: "project.rename",
      payload: { title: "変更後タイトル", description: "変更後の説明" },
    },
    {
      type: "character.upsert",
      payload: {
        id: "character-hero",
        name: "主人公",
        role: "protagonist",
        summary: "",
        traits: [],
        portraits: [],
      },
    },
    {
      type: "asset.upsert",
      payload: {
        id: "asset-background",
        type: "background",
        name: "背景",
        relativePath: "assets/background.png",
      },
    },
    {
      type: "story.scene.upsert",
      payload: {
        id: "scene-opening",
        title: "開始",
        nodes: [{ id: "end-opening", type: "end", endingName: "完" }],
      },
    },
    {
      type: "variable.upsert",
      payload: {
        id: "variable-route",
        name: "ルート",
        type: "string",
        initialValue: "",
        description: "",
      },
    },
    {
      type: "settings.update",
      payload: { textSpeed: 48 },
    },
  ])("changes when Project content changes through $type", (command) => {
    const project = createBlankProject(
      "内容変更テスト",
      "2026-07-29T00:00:00.000Z",
    );
    const result = applyProjectCommand(
      project,
      command,
      "2026-07-29T01:00:00.000Z",
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(createRuntimeProjectRevision(result.project)).not.toBe(
      createRuntimeProjectRevision(project),
    );
  });

  it("does not mutate the source Project", () => {
    const project = createBlankProject(
      "非破壊テスト",
      "2026-07-29T00:00:00.000Z",
    );
    const before = structuredClone(project);

    createRuntimeProjectRevision(project);

    expect(project).toEqual(before);
  });
});
