import { describe, expect, it } from "vitest";
import { assertProject } from "../domain/schema";
import { sampleProject } from "../domain/sample-project";
import type { Project } from "../domain/types";
import {
  buildFocusedProject,
  createEmptyProjectFocusSelection,
  isProjectFocusSelectionEmpty,
  MAX_PROJECT_FOCUS_SCENES,
  summarizeProjectFocusSelection,
} from "./project-focus";

function multiSceneProject(): Project {
  const project = structuredClone(sampleProject);
  project.characters.push({
    id: "character-friend",
    name: "友人",
    role: "supporting",
    summary: "同級生",
    traits: [],
    portraits: [],
  });
  project.story.scenes.push(
    {
      id: "scene-next",
      title: "次の場面",
      backgroundAssetId: "asset-classroom-evening",
      nodes: [
        {
          id: "node-next-1",
          type: "dialogue",
          characterId: "character-friend",
          text: "行こう。",
        },
        {
          id: "node-next-end",
          type: "end",
          endingName: "続き",
        },
      ],
    },
    {
      id: "scene-side",
      title: "寄り道",
      nodes: [
        {
          id: "node-side-1",
          type: "narration",
          text: "誰もいない通路。",
        },
        {
          id: "node-side-end",
          type: "end",
        },
      ],
    },
  );
  const prologue = project.story.scenes.find(
    (scene) => scene.id === "scene-prologue",
  );
  if (prologue) {
    prologue.nodes = prologue.nodes.filter((node) => node.type !== "end");
    prologue.nodes.push({
      id: "node-choice",
      type: "choice",
      choices: [
        {
          id: "to-next",
          label: "進む",
          targetSceneId: "scene-next",
        },
        {
          id: "to-side",
          label: "寄り道",
          targetSceneId: "scene-side",
        },
      ],
    });
  }
  return project;
}

describe("project focus for AI context", () => {
  it("returns a full clone when selection is empty", () => {
    const selection = createEmptyProjectFocusSelection();
    expect(isProjectFocusSelectionEmpty(selection)).toBe(true);
    const result = buildFocusedProject(sampleProject, selection);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.focused).toBe(false);
    expect(result.project).toEqual(sampleProject);
    expect(result.project).not.toBe(sampleProject);
    expect(summarizeProjectFocusSelection(sampleProject, selection)).toBe(
      "全文を送る",
    );
  });

  it("ignores missing ids and keeps boundary stubs for outbound transitions", () => {
    const source = multiSceneProject();
    const result = buildFocusedProject(source, {
      sceneIds: ["scene-prologue", "missing-scene", "scene-prologue"],
      characterIds: ["missing-character"],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.focused).toBe(true);
    expect(result.project.story.scenes.map((scene) => scene.id)).toEqual([
      "scene-prologue",
      "scene-next",
      "scene-side",
    ]);
    const prologue = result.project.story.scenes.find(
      (scene) => scene.id === "scene-prologue",
    );
    expect(prologue?.nodes.length).toBeGreaterThan(0);
    expect(
      result.project.story.scenes.find((scene) => scene.id === "scene-next"),
    ).toEqual({
      id: "scene-next",
      title: "次の場面",
      nodes: [],
    });
    expect(
      result.project.story.scenes.find((scene) => scene.id === "scene-side"),
    ).toEqual({
      id: "scene-side",
      title: "寄り道",
      nodes: [],
    });
    expect(result.project.characters.map((character) => character.id)).toEqual([
      "character-akari",
    ]);
    expect(result.project.variables).toEqual(source.variables);
    expect(assertProject(result.project)).toEqual(result.project);
  });

  it("includes explicitly selected characters and referenced assets only", () => {
    const source = multiSceneProject();
    const result = buildFocusedProject(source, {
      sceneIds: ["scene-side"],
      characterIds: ["character-friend"],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.project.story.scenes.map((scene) => scene.id)).toEqual([
      "scene-prologue",
      "scene-side",
    ]);
    expect(
      result.project.story.scenes.find((scene) => scene.id === "scene-prologue"),
    ).toEqual({
      id: "scene-prologue",
      title: "プロローグ — 放課後の約束",
      nodes: [],
    });
    expect(result.project.characters.map((character) => character.id)).toEqual([
      "character-friend",
    ]);
    expect(result.project.assets).toEqual([]);
    expect(result.project.assets).not.toEqual(source.assets);
  });

  it("rejects selections over the scene limit", () => {
    const result = buildFocusedProject(sampleProject, {
      sceneIds: Array.from(
        { length: MAX_PROJECT_FOCUS_SCENES + 1 },
        (_, index) => `scene-${index}`,
      ),
      characterIds: [],
    });
    expect(result).toEqual({
      ok: false,
      error: {
        code: "SELECTION_LIMIT",
        message: `送信するシーンは最大${MAX_PROJECT_FOCUS_SCENES}件まで選べます。`,
      },
    });
  });

  it("does not mutate the source project", () => {
    const source = multiSceneProject();
    const before = structuredClone(source);
    const result = buildFocusedProject(source, {
      sceneIds: ["scene-prologue"],
      characterIds: [],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    result.project.title = "書き換え";
    result.project.story.scenes[0].title = "書き換え";
    expect(source).toEqual(before);
  });

  it("summarizes focused selections with boundary counts", () => {
    const source = multiSceneProject();
    expect(
      summarizeProjectFocusSelection(source, {
        sceneIds: ["scene-prologue"],
        characterIds: ["character-friend"],
      }),
    ).toBe("シーン1 · 追加人物1 · 境界2");
  });
});
