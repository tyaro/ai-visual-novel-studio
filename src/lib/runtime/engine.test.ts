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

  it("evaluates AND and OR condition groups for choices", () => {
    const project = branchingProject();
    project.variables.push({
      id: "promise-kept",
      name: "約束を守った",
      type: "boolean",
      initialValue: true,
      description: "",
    });
    const route = project.story.scenes[0].nodes[2];
    if (route.type !== "choice") throw new Error("choice fixture expected");
    route.choices[0].condition = {
      operator: "and",
      conditions: [
        { variableId: "affection", operator: "gte", value: 2 },
        { variableId: "promise-kept", operator: "eq", value: true },
      ],
    };
    route.choices[1].condition = {
      operator: "or",
      conditions: [
        { variableId: "affection", operator: "lt", value: 2 },
        { variableId: "promise-kept", operator: "eq", value: false },
      ],
    };

    const started = createRuntimeState(project);
    if (!started.ok) throw new Error(started.error.message);
    const advanced = advanceRuntime(project, started.value);
    if (!advanced.ok) throw new Error(advanced.error.message);
    expect(getRuntimeFrame(project, advanced.value)).toMatchObject({
      ok: true,
      value: { type: "choice", choices: [{ id: "good" }] },
    });

    project.variables[1].initialValue = false;
    const restarted = createRuntimeState(project);
    if (!restarted.ok) throw new Error(restarted.error.message);
    const advancedAgain = advanceRuntime(project, restarted.value);
    if (!advancedAgain.ok) throw new Error(advancedAgain.error.message);
    expect(getRuntimeFrame(project, advancedAgain.value)).toMatchObject({
      ok: true,
      value: { type: "choice", choices: [{ id: "hidden" }] },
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

  it("routes Branch Nodes and continues automatic nodes in the selected scene", () => {
    const project = branchingProject();
    project.variables.push({
      id: "promise-kept",
      name: "約束を守った",
      type: "boolean",
      initialValue: true,
      description: "",
    });
    project.story.scenes[0].nodes = [
      {
        id: "gain-before-branch",
        type: "command",
        effects: [{ variableId: "affection", operation: "add", value: 2 }],
      },
      {
        id: "route-by-condition",
        type: "branch",
        condition: {
          operator: "and",
          conditions: [
            { variableId: "affection", operator: "gte", value: 2 },
            { variableId: "promise-kept", operator: "eq", value: true },
          ],
        },
        trueSceneId: "good-end",
        falseSceneId: "bad-end",
      },
    ];

    expect(createRuntimeState(project)).toMatchObject({
      ok: true,
      value: {
        currentSceneId: "good-end",
        nodeIndex: 0,
        variables: { affection: 2, "promise-kept": true },
      },
    });

    project.variables[1].initialValue = false;
    expect(createRuntimeState(project)).toMatchObject({
      ok: true,
      value: {
        currentSceneId: "bad-end",
        nodeIndex: 0,
        variables: { affection: 2, "promise-kept": false },
      },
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

  it("rejects malformed groups and stops circular Branch chains", () => {
    const project = branchingProject();
    project.story.scenes[0].nodes = [
      {
        id: "branch-loop",
        type: "branch",
        condition: {
          operator: "and",
          conditions: [
            { variableId: "affection", operator: "eq", value: 0 },
            { variableId: "affection", operator: "gte", value: 0 },
          ],
        },
        trueSceneId: "start",
        falseSceneId: "start",
      },
    ];
    expect(createRuntimeState(project)).toMatchObject({
      ok: false,
      error: { code: "AUTOMATIC_STEP_LIMIT" },
    });

    const branch = project.story.scenes[0].nodes[0];
    if (branch.type !== "branch" || !("conditions" in branch.condition)) {
      throw new Error("branch group fixture expected");
    }
    branch.condition.conditions = [];
    expect(createRuntimeState(project)).toMatchObject({
      ok: false,
      error: { code: "VARIABLE_INVALID" },
    });
  });
});
