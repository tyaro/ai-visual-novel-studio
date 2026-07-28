import { describe, expect, it } from "vitest";
import { sampleProject } from "../domain/sample-project";
import type { Project } from "../domain/types";
import {
  advanceRuntime,
  chooseRuntimeChoice,
  createRuntimeState,
  createRuntimeStateFromScene,
  getRuntimeFrame,
  resumeRuntimeState,
} from "./engine";

function branchingProject(): Project {
  const project = structuredClone(sampleProject);
  project.variables = [
    {
      id: "affection",
      name: "好感度",
      type: "number",
      initialValue: 0,
      description: "",
    },
  ];
  project.story.scenes = [
    {
      id: "start",
      title: "開始",
      nodes: [
        {
          id: "gain",
          type: "command",
          effects: [{ variableId: "affection", operation: "add", value: 2 }],
        },
        { id: "hello", type: "narration", text: "放課後になった。" },
        {
          id: "route",
          type: "choice",
          choices: [
            {
              id: "good",
              label: "約束を思い出す",
              targetSceneId: "good-end",
              condition: { variableId: "affection", operator: "gte", value: 2 },
              effects: [{ variableId: "affection", operation: "add", value: 1 }],
            },
            {
              id: "hidden",
              label: "立ち去る",
              targetSceneId: "bad-end",
              condition: { variableId: "affection", operator: "lt", value: 2 },
            },
          ],
        },
      ],
    },
    {
      id: "good-end",
      title: "約束",
      nodes: [{ id: "end-good", type: "end", endingName: "約束のエンド" }],
    },
    {
      id: "bad-end",
      title: "別れ",
      nodes: [{ id: "end-bad", type: "end" }],
    },
  ];
  project.story.startSceneId = "start";
  return project;
}

describe("runtime engine", () => {
  it("initializes variables and automatically executes command nodes", () => {
    const result = createRuntimeState(branchingProject());

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.nodeIndex).toBe(1);
    expect(result.value.variables.affection).toBe(2);
  });

  it("records text history, filters choices, applies effects, and ends", () => {
    const project = branchingProject();
    const started = createRuntimeState(project);
    if (!started.ok) throw new Error(started.error.message);

    const frame = getRuntimeFrame(project, started.value);
    expect(frame).toMatchObject({
      ok: true,
      value: { type: "text", text: "放課後になった。" },
    });

    const advanced = advanceRuntime(project, started.value);
    if (!advanced.ok) throw new Error(advanced.error.message);
    expect(advanced.value.history).toHaveLength(1);

    const choices = getRuntimeFrame(project, advanced.value);
    expect(choices).toMatchObject({
      ok: true,
      value: { type: "choice", choices: [{ id: "good" }] },
    });

    const chosen = chooseRuntimeChoice(project, advanced.value, "good");
    if (!chosen.ok) throw new Error(chosen.error.message);
    expect(chosen.value.variables.affection).toBe(3);
    expect(chosen.value.currentSceneId).toBe("good-end");
    expect(getRuntimeFrame(project, chosen.value)).toMatchObject({
      ok: true,
      value: { type: "end", endingName: "約束のエンド" },
    });
  });

  it("does not mutate state when an unavailable choice is requested", () => {
    const project = branchingProject();
    const started = createRuntimeState(project);
    if (!started.ok) throw new Error(started.error.message);
    const advanced = advanceRuntime(project, started.value);
    if (!advanced.ok) throw new Error(advanced.error.message);
    const before = structuredClone(advanced.value);

    const result = chooseRuntimeChoice(project, advanced.value, "hidden");

    expect(result).toMatchObject({ ok: false, error: { code: "CHOICE_NOT_AVAILABLE" } });
    expect(advanced.value).toEqual(before);
  });

  it("validates loaded variable values before resuming", () => {
    const project = branchingProject();
    const started = createRuntimeState(project);
    if (!started.ok) throw new Error(started.error.message);

    const result = resumeRuntimeState(project, {
      ...started.value,
      variables: { affection: "high" },
    });

    expect(result).toMatchObject({ ok: false, error: { code: "VARIABLE_INVALID" } });
  });

  it("reports a missing start scene", () => {
    const project = branchingProject();
    project.story.startSceneId = null;

    expect(createRuntimeState(project)).toMatchObject({
      ok: false,
      error: { code: "START_SCENE_MISSING" },
    });
  });

  it("starts an editor preview from the requested scene with initial variables", () => {
    const project = branchingProject();
    project.story.scenes[1].nodes = [
      {
        id: "preview-command",
        type: "command",
        effects: [{ variableId: "affection", operation: "add", value: 4 }],
      },
      { id: "preview-text", type: "narration", text: "選択シーンから開始" },
    ];
    const before = structuredClone(project);

    const result = createRuntimeStateFromScene(project, "good-end");

    expect(result).toMatchObject({
      ok: true,
      value: {
        currentSceneId: "good-end",
        nodeIndex: 1,
        variables: { affection: 4 },
        history: [],
      },
    });
    expect(project).toEqual(before);
    expect(project.story.startSceneId).toBe("start");
  });

  it("rejects an editor preview for a missing scene without falling back", () => {
    expect(
      createRuntimeStateFromScene(branchingProject(), "scene-missing"),
    ).toMatchObject({
      ok: false,
      error: { code: "SCENE_MISSING" },
    });
  });

  it("follows Jump Nodes and continues automatic commands in the target scene", () => {
    const project = branchingProject();
    project.story.scenes[0].nodes = [
      {
        id: "gain-before-jump",
        type: "command",
        effects: [{ variableId: "affection", operation: "add", value: 1 }],
      },
      { id: "jump-to-ending", type: "jump", targetSceneId: "good-end" },
      { id: "unreachable", type: "narration", text: "ここには届かない。" },
    ];
    project.story.scenes[1].nodes = [
      {
        id: "gain-after-jump",
        type: "command",
        effects: [{ variableId: "affection", operation: "add", value: 2 }],
      },
      { id: "arrived", type: "narration", text: "約束の場所へ着いた。" },
    ];

    const result = createRuntimeState(project);

    expect(result).toMatchObject({
      ok: true,
      value: {
        currentSceneId: "good-end",
        nodeIndex: 1,
        variables: { affection: 3 },
        history: [],
      },
    });
    if (!result.ok) return;
    expect(getRuntimeFrame(project, result.value)).toMatchObject({
      ok: true,
      value: { type: "text", text: "約束の場所へ着いた。" },
    });
  });

  it("treats an empty Jump target as an implicit ending", () => {
    const project = branchingProject();
    project.story.scenes[0].nodes = [
      { id: "jump-empty", type: "jump", targetSceneId: "good-end" },
    ];
    project.story.scenes[1].nodes = [];

    const started = createRuntimeState(project);
    if (!started.ok) throw new Error(started.error.message);

    expect(getRuntimeFrame(project, started.value)).toMatchObject({
      ok: true,
      value: { type: "end", sceneId: "good-end", implicit: true },
    });
  });

  it("stops circular Jump chains at the automatic step limit", () => {
    const project = branchingProject();
    project.story.scenes[0].nodes = [
      { id: "jump-loop", type: "jump", targetSceneId: "start" },
    ];

    expect(createRuntimeState(project)).toMatchObject({
      ok: false,
      error: { code: "AUTOMATIC_STEP_LIMIT" },
    });
  });
});
