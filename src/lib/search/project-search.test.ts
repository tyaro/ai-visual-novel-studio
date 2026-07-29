import { describe, expect, it } from "vitest";
import { createEmptyStoryBible } from "../bible/story-bible";
import { sampleProject } from "../domain/sample-project";
import { searchProject } from "./project-search";

describe("searchProject", () => {
  it("normalizes case and matches every whitespace-separated term", () => {
    const project = structuredClone(sampleProject);
    project.characters[0].traits.push("Bright Smile");
    const bible = createEmptyStoryBible(project.id);

    const results = searchProject(project, bible, "  BRIGHT   smile ");

    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      kind: "character",
      target: {
        mode: "characters",
        characterId: "character-akari",
      },
    });
  });

  it("returns precise editor targets for scenes, nodes, variables, and bible records", () => {
    const project = structuredClone(sampleProject);
    project.variables.push({
      id: "promise-kept",
      name: "約束達成",
      type: "boolean",
      initialValue: false,
      description: "屋上で約束を果たしたか",
    });
    project.story.scenes[0].nodes.push({
      id: "node-choice",
      type: "choice",
      choices: [
        {
          id: "choice-rooftop",
          label: "屋上へ向かう",
          targetSceneId: "scene-prologue",
        },
      ],
    });
    const bible = createEmptyStoryBible(project.id);
    bible.entries.push({
      id: "entry-rooftop",
      category: "location",
      name: "旧校舎の屋上",
      summary: "二人の思い出の場所",
      details: "夕焼けの時間だけ扉が開く。",
      tags: ["約束"],
    });
    bible.characterNotes.push({
      characterId: "character-akari",
      background: "旧校舎で主人公と出会った。",
      goal: "",
      secret: "",
      speechStyle: "",
      arc: "",
      relationshipNotes: "",
      tags: ["幼なじみ"],
    });
    bible.sceneNotes.push({
      sceneId: "scene-prologue",
      locationEntryId: "entry-rooftop",
      timeOfDay: "夕方",
      purpose: "約束を思い出す",
      foreshadowing: "",
      notes: "",
      characterIds: ["character-akari"],
    });

    expect(
      searchProject(project, bible, "放課後").find(
        (result) => result.kind === "scene",
      )?.target,
    ).toEqual({ mode: "story", sceneId: "scene-prologue" });
    expect(
      searchProject(project, bible, "屋上へ").find(
        (result) => result.kind === "story-node",
      )?.target,
    ).toEqual({
      mode: "story",
      sceneId: "scene-prologue",
      nodeId: "node-choice",
    });
    expect(
      searchProject(project, bible, "果たした").find(
        (result) => result.kind === "variable",
      )?.target,
    ).toEqual({ mode: "variables", variableId: "promise-kept" });
    expect(
      searchProject(project, bible, "夕焼け 扉").find(
        (result) => result.kind === "bible-entry",
      )?.target,
    ).toEqual({
      mode: "bible",
      tab: "entries",
      entityId: "entry-rooftop",
    });
    expect(
      searchProject(project, bible, "主人公 出会った").find(
        (result) => result.kind === "bible-character-note",
      )?.target,
    ).toEqual({
      mode: "bible",
      tab: "characters",
      entityId: "character-akari",
    });
    expect(
      searchProject(project, bible, "夕方 思い出す").find(
        (result) => result.kind === "bible-scene-note",
      )?.target,
    ).toEqual({
      mode: "bible",
      tab: "scenes",
      entityId: "scene-prologue",
    });
  });

  it("returns no results for an empty query and never exceeds 80 results", () => {
    const project = structuredClone(sampleProject);
    project.characters = Array.from({ length: 100 }, (_, index) => ({
      id: `character-${index}`,
      name: `検索対象 ${index}`,
      role: "supporting" as const,
      summary: "",
      traits: [],
      portraits: [],
    }));
    const bible = createEmptyStoryBible(project.id);

    expect(searchProject(project, bible, "   ")).toEqual([]);
    expect(searchProject(project, bible, "検索対象")).toHaveLength(80);
    expect(searchProject(project, bible, "検索対象", 5)).toHaveLength(5);
  });

  it("searches portrait Stage action, character, expression, and position", () => {
    const project = structuredClone(sampleProject);
    project.story.scenes[0].nodes.unshift({
      id: "stage-portrait",
      type: "stage",
      action: {
        type: "portrait.show",
        characterId: "character-akari",
        expression: "smile",
        position: "left",
      },
    });
    const bible = createEmptyStoryBible(project.id);

    for (const query of ["立ち絵表示", "朝倉あかり", "smile", "左", "left"]) {
      expect(
        searchProject(project, bible, query).some(
          (result) =>
            result.target.mode === "story" &&
            result.target.nodeId === "stage-portrait",
        ),
      ).toBe(true);
    }
  });
});
