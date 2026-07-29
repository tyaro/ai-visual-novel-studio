import { describe, expect, it } from "vitest";
import { sampleProject } from "../domain/sample-project";
import type { Project, RuntimeState } from "../domain/types";
import type { RuntimeFrame } from "./engine";
import { resolveRuntimePortraits } from "./presentation";

function fixture(): {
  project: Project;
  state: RuntimeState;
  dialogue: Extract<RuntimeFrame, { type: "text" }>;
} {
  const project = structuredClone(sampleProject);
  const character = project.characters[0];
  character.portraits.push({
    expression: "serious",
    assetId: "asset-akari-serious",
  });
  return {
    project,
    state: {
      currentSceneId: project.story.scenes[0].id,
      nodeIndex: 0,
      variables: {},
      history: [],
      presentation: {},
    },
    dialogue: {
      type: "text",
      sceneId: project.story.scenes[0].id,
      sceneTitle: project.story.scenes[0].title,
      nodeId: "dialogue",
      text: "こんにちは",
      characterId: character.id,
      expression: "serious",
    },
  };
}

describe("resolveRuntimePortraits", () => {
  it("keeps legacy undefined distinct from explicit empty portraits", () => {
    const { project, state, dialogue } = fixture();
    expect(resolveRuntimePortraits(project, state, dialogue)).toMatchObject([
      {
        characterId: project.characters[0].id,
        expression: "serious",
        position: "center",
        assetId: "asset-akari-serious",
      },
    ]);

    state.presentation.portraits = [];
    expect(resolveRuntimePortraits(project, state, dialogue)).toEqual([]);
  });

  it("overrides only the displayed speaker expression for one frame", () => {
    const { project, state, dialogue } = fixture();
    const character = project.characters[0];
    const original = structuredClone({
      characterId: character.id,
      expression: character.portraits[0].expression,
      position: "left" as const,
    });
    state.presentation.portraits = [original];

    expect(resolveRuntimePortraits(project, state, dialogue)).toMatchObject([
      {
        characterId: character.id,
        expression: "serious",
        position: "left",
        assetId: "asset-akari-serious",
      },
    ]);
    expect(state.presentation.portraits).toEqual([original]);
    expect(
      resolveRuntimePortraits(project, state, {
        ...dialogue,
        characterId: undefined,
        expression: undefined,
      }),
    ).toMatchObject([
      {
        expression: character.portraits[0].expression,
        position: "left",
      },
    ]);
  });

  it("does not auto-show an explicit-mode speaker who is absent", () => {
    const { project, state, dialogue } = fixture();
    state.presentation.portraits = [];
    expect(resolveRuntimePortraits(project, state, dialogue)).toEqual([]);
  });
});
