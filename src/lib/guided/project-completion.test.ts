import { describe, expect, it } from "vitest";
import { applyProjectCommands } from "../domain/commands";
import { createBlankProject } from "../domain/project";
import type { Project } from "../domain/types";
import { assessProjectCompletion } from "./project-completion";

describe("assessProjectCompletion", () => {
  it("recommends the protagonist for a blank project", () => {
    const project = createBlankProject("新しい物語", "2026-07-29T00:00:00.000Z");

    const result = assessProjectCompletion(project, false);

    expect(result.currentStepId).toBe("protagonist");
    expect(statuses(result)).toEqual({
      settings: "complete",
      protagonist: "current",
      opening: "pending",
      ending: "pending",
      preview: "pending",
      build: "pending",
    });
  });

  it("recommends the opening scene after adding a protagonist", () => {
    const project = withMinimumProjectCommands([
      {
        type: "character.upsert",
        payload: {
          id: "character-protagonist",
          name: "レン",
          role: "protagonist",
          summary: "",
          traits: [],
          portraits: [],
        },
      },
    ]);

    const result = assessProjectCompletion(project, false);

    expect(result.currentStepId).toBe("opening");
    expect(statuses(result).protagonist).toBe("complete");
    expect(statuses(result).opening).toBe("current");
  });

  it("recommends preview when the minimum playable project is ready", () => {
    const project = withMinimumProjectCommands(minimumPlayableCommands());

    const result = assessProjectCompletion(project, false);

    expect(result.currentStepId).toBe("preview");
    expect(statuses(result)).toEqual({
      settings: "complete",
      protagonist: "complete",
      opening: "complete",
      ending: "complete",
      preview: "current",
      build: "complete",
    });
  });

  it("completes every step after starting the runtime", () => {
    const project = withMinimumProjectCommands(minimumPlayableCommands());

    const result = assessProjectCompletion(project, true);

    expect(result.currentStepId).toBeNull();
    expect(result.completedCount).toBe(result.totalCount);
    expect(result.steps.every((step) => step.status === "complete")).toBe(true);
  });

  it("does not mutate the input project", () => {
    const project = withMinimumProjectCommands(minimumPlayableCommands());
    const snapshot = structuredClone(project);

    assessProjectCompletion(project, true);

    expect(project).toEqual(snapshot);
  });

  it("keeps build readiness incomplete while inspector errors remain", () => {
    const project = createBlankProject("検査エラー", "2026-07-29T00:00:00.000Z");

    const result = assessProjectCompletion(project, true);

    expect(statuses(result).build).toBe("pending");
  });
});

function statuses(
  state: ReturnType<typeof assessProjectCompletion>,
): Record<string, string> {
  return Object.fromEntries(state.steps.map((step) => [step.id, step.status]));
}

function withMinimumProjectCommands(
  commands: Parameters<typeof applyProjectCommands>[1],
): Project {
  const project = createBlankProject(
    "ナビゲーターテスト",
    "2026-07-29T00:00:00.000Z",
  );
  const result = applyProjectCommands(project, commands);
  if (!result.ok) throw new Error(result.error.message);
  return result.project;
}

function minimumPlayableCommands(): Parameters<typeof applyProjectCommands>[1] {
  return [
    {
      type: "character.upsert",
      payload: {
        id: "character-protagonist",
        name: "レン",
        role: "protagonist",
        summary: "",
        traits: [],
        portraits: [],
      },
    },
    {
      type: "story.scene.upsert",
      payload: {
        id: "scene-opening",
        title: "目覚め",
        nodes: [
          {
            id: "node-opening",
            type: "narration",
            text: "雨音で目を覚ました。",
          },
          {
            id: "node-end",
            type: "end",
            endingName: "目覚めの終わり",
          },
        ],
      },
    },
    {
      type: "story.start.set",
      payload: { sceneId: "scene-opening" },
    },
  ];
}
