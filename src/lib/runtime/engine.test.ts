import { describe, expect, it } from "vitest";
import { sampleProject } from "../domain/sample-project";
import type { Project } from "../domain/types";
import {
  advanceRuntime,
  chooseRuntimeChoice,
  completeRuntimeStage,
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
    expect(result.value.presentation).toEqual({});
  });

  it("accepts only the exact implicit-end boundary when resuming", () => {
    const project = branchingProject();
    const scene = project.story.scenes[0];
    const state = {
      currentSceneId: scene.id,
      nodeIndex: scene.nodes.length,
      variables: { affection: 0 },
      history: [],
      presentation: {},
    };

    expect(resumeRuntimeState(project, state)).toEqual({
      ok: true,
      value: state,
    });
    expect(
      resumeRuntimeState(project, {
        ...state,
        nodeIndex: scene.nodes.length + 1,
      }),
    ).toMatchObject({
      ok: false,
      error: { code: "NODE_INVALID" },
    });
  });

  it("applies four stage actions in order and restores persistent presentation", () => {
    const project = branchingProject();
    project.assets.push(
      {
        id: "background-start",
        type: "background",
        name: "開始背景",
        relativePath: "assets/backgrounds/start.png",
      },
      {
        id: "background-night",
        type: "background",
        name: "夜背景",
        relativePath: "assets/backgrounds/night.png",
      },
      {
        id: "bgm-start",
        type: "bgm",
        name: "開始曲",
        relativePath: "assets/bgm/start.ogg",
      },
      {
        id: "bgm-night",
        type: "bgm",
        name: "夜曲",
        relativePath: "assets/bgm/night.ogg",
      },
      {
        id: "se-door",
        type: "se",
        name: "扉",
        relativePath: "assets/se/door.ogg",
      },
    );
    project.story.scenes = [{
      id: "start",
      title: "開始",
      backgroundAssetId: "background-start",
      bgmAssetId: "bgm-start",
      nodes: [
        {
          id: "stage-background",
          type: "stage",
          action: { type: "background.set", assetId: "background-night" },
        },
        {
          id: "stage-bgm",
          type: "stage",
          action: { type: "bgm.play", assetId: "bgm-night" },
        },
        {
          id: "stage-se",
          type: "stage",
          action: { type: "se.play", assetId: "se-door" },
        },
        {
          id: "stage-stop",
          type: "stage",
          action: { type: "bgm.stop" },
        },
        { id: "text", type: "narration", text: "夜になった。" },
      ],
    }];
    project.story.startSceneId = "start";

    const started = createRuntimeState(project);
    if (!started.ok) throw new Error(started.error.message);
    expect(started.value.presentation).toEqual({
      backgroundAssetId: "background-start",
      bgmAssetId: "bgm-start",
    });
    expect(getRuntimeFrame(project, started.value)).toMatchObject({
      ok: true,
      value: {
        type: "stage",
        action: { type: "background.set", assetId: "background-night" },
      },
    });
    expect(
      resumeRuntimeState(project, structuredClone(started.value)),
    ).toMatchObject({
      ok: false,
      error: { code: "STAGE_PENDING" },
    });

    const background = completeRuntimeStage(project, started.value);
    if (!background.ok) throw new Error(background.error.message);
    expect(background.value.presentation).toEqual({
      backgroundAssetId: "background-night",
      bgmAssetId: "bgm-start",
    });
    const bgm = completeRuntimeStage(project, background.value);
    if (!bgm.ok) throw new Error(bgm.error.message);
    expect(bgm.value.presentation.bgmAssetId).toBe("bgm-night");
    const beforeSe = structuredClone(bgm.value.presentation);
    const se = completeRuntimeStage(project, bgm.value);
    if (!se.ok) throw new Error(se.error.message);
    expect(se.value.presentation).toEqual(beforeSe);
    const stopped = completeRuntimeStage(project, se.value);
    if (!stopped.ok) throw new Error(stopped.error.message);
    expect(stopped.value.presentation).toEqual({
      backgroundAssetId: "background-night",
    });
    expect(getRuntimeFrame(project, stopped.value)).toMatchObject({
      ok: true,
      value: { type: "text", nodeId: "text" },
    });
    expect(resumeRuntimeState(project, structuredClone(stopped.value))).toEqual({
      ok: true,
      value: stopped.value,
    });
  });

  it("reapplies destination scene defaults after choice, jump, and branch", () => {
    const makeProject = () => {
      const project = branchingProject();
      project.assets.push(
        {
          id: "background-a",
          type: "background",
          name: "A",
          relativePath: "assets/backgrounds/a.png",
        },
        {
          id: "background-b",
          type: "background",
          name: "B",
          relativePath: "assets/backgrounds/b.png",
        },
        {
          id: "bgm-a",
          type: "bgm",
          name: "A",
          relativePath: "assets/bgm/a.ogg",
        },
        {
          id: "bgm-b",
          type: "bgm",
          name: "B",
          relativePath: "assets/bgm/b.ogg",
        },
      );
      return project;
    };

    const choiceProject = makeProject();
    choiceProject.story.scenes[0].backgroundAssetId = "background-a";
    choiceProject.story.scenes[0].bgmAssetId = "bgm-a";
    choiceProject.story.scenes[1].backgroundAssetId = "background-b";
    choiceProject.story.scenes[1].bgmAssetId = "bgm-b";
    const choiceStarted = createRuntimeState(choiceProject);
    if (!choiceStarted.ok) throw new Error(choiceStarted.error.message);
    const choiceText = advanceRuntime(choiceProject, choiceStarted.value);
    if (!choiceText.ok) throw new Error(choiceText.error.message);
    const chosen = chooseRuntimeChoice(choiceProject, choiceText.value, "good");
    if (!chosen.ok) throw new Error(chosen.error.message);
    expect(chosen.value.presentation).toEqual({
      backgroundAssetId: "background-b",
      bgmAssetId: "bgm-b",
    });

    for (const automaticType of ["jump", "branch"] as const) {
      const project = makeProject();
      project.story.scenes = [
        {
          id: "from",
          title: "移動元",
          backgroundAssetId: "background-a",
          bgmAssetId: "bgm-a",
          nodes: automaticType === "jump"
            ? [{ id: "move", type: "jump", targetSceneId: "to" }]
            : [{
                id: "move",
                type: "branch",
                condition: {
                  variableId: "affection",
                  operator: "eq",
                  value: 0,
                },
                trueSceneId: "to",
                falseSceneId: "to",
              }],
        },
        {
          id: "to",
          title: "移動先",
          backgroundAssetId: "background-b",
          nodes: [{ id: "end", type: "end" }],
        },
      ];
      project.story.startSceneId = "from";
      const result = createRuntimeState(project);
      if (!result.ok) throw new Error(result.error.message);
      expect(result.value.currentSceneId).toBe("to");
      expect(result.value.presentation).toEqual({
        backgroundAssetId: "background-b",
      });
    }
  });

  it("rejects missing and mismatched stage assets without mutating state", () => {
    const project = branchingProject();
    project.story.scenes[0].nodes.unshift({
      id: "invalid-stage",
      type: "stage",
      action: {
        type: "se.play",
        assetId: "asset-akari-prologue-voice",
      },
    });
    const started = createRuntimeState(project);
    if (!started.ok) throw new Error(started.error.message);
    const before = structuredClone(started.value);

    expect(completeRuntimeStage(project, started.value)).toMatchObject({
      ok: false,
      error: { code: "NODE_INVALID" },
    });
    expect(started.value).toEqual(before);
    project.story.scenes[0].nodes[0] = {
      id: "invalid-stage",
      type: "stage",
      action: { type: "bgm.play", assetId: "missing" },
    };
    expect(completeRuntimeStage(project, started.value)).toMatchObject({
      ok: false,
      error: { code: "NODE_INVALID" },
    });
  });

  it("rejects invalid Scene defaults and saved presentation references", () => {
    const project = branchingProject();
    project.story.scenes[0].backgroundAssetId =
      "asset-akari-prologue-voice";
    expect(createRuntimeState(project)).toMatchObject({
      ok: false,
      error: { code: "NODE_INVALID" },
    });

    delete project.story.scenes[0].backgroundAssetId;
    const started = createRuntimeState(project);
    if (!started.ok) throw new Error(started.error.message);
    expect(
      resumeRuntimeState(project, {
        ...started.value,
        presentation: {
          bgmAssetId: "asset-akari-prologue-voice",
        },
      }),
    ).toMatchObject({
      ok: false,
      error: { code: "NODE_INVALID" },
    });
  });

  it("applies portrait Stage actions with explicit empty and last-write-wins rules", () => {
    const project = structuredClone(sampleProject);
    project.assets.push(
      {
        id: "asset-yui-neutral",
        type: "character",
        name: "結衣・通常",
        relativePath: "assets/characters/yui-neutral.png",
      },
      {
        id: "asset-yui-angry",
        type: "character",
        name: "結衣・怒り",
        relativePath: "assets/characters/yui-angry.png",
      },
    );
    project.characters.push({
      id: "character-yui",
      name: "結衣",
      role: "supporting",
      summary: "",
      traits: [],
      portraits: [
        { expression: "neutral", assetId: "asset-yui-neutral" },
        { expression: "angry", assetId: "asset-yui-angry" },
      ],
    });
    project.story.scenes = [{
      id: "portrait-stage",
      title: "立ち絵",
      nodes: [
        {
          id: "show-akari-left",
          type: "stage",
          action: {
            type: "portrait.show",
            characterId: "character-akari",
            expression: "smile",
            position: "left",
          },
        },
        {
          id: "show-yui-right",
          type: "stage",
          action: {
            type: "portrait.show",
            characterId: "character-yui",
            expression: "neutral",
            position: "right",
          },
        },
        {
          id: "replace-right",
          type: "stage",
          action: {
            type: "portrait.show",
            characterId: "character-akari",
            expression: "smile",
            position: "right",
          },
        },
        {
          id: "show-yui-left",
          type: "stage",
          action: {
            type: "portrait.show",
            characterId: "character-yui",
            expression: "neutral",
            position: "left",
          },
        },
        {
          id: "move-akari-left",
          type: "stage",
          action: {
            type: "portrait.move",
            characterId: "character-akari",
            position: "left",
          },
        },
        {
          id: "expression-absent",
          type: "stage",
          action: {
            type: "portrait.expression",
            characterId: "character-yui",
            expression: "angry",
          },
        },
        {
          id: "hide-absent",
          type: "stage",
          action: {
            type: "portrait.hide",
            characterId: "character-yui",
          },
        },
        {
          id: "show-yui-center",
          type: "stage",
          action: {
            type: "portrait.show",
            characterId: "character-yui",
            expression: "neutral",
            position: "center",
          },
        },
        {
          id: "expression-yui",
          type: "stage",
          action: {
            type: "portrait.expression",
            characterId: "character-yui",
            expression: "angry",
          },
        },
        {
          id: "hide-akari",
          type: "stage",
          action: {
            type: "portrait.hide",
            characterId: "character-akari",
          },
        },
        { id: "end", type: "end" },
      ],
    }];
    project.story.startSceneId = "portrait-stage";

    let result = createRuntimeState(project);
    if (!result.ok) throw new Error(result.error.message);
    expect(result.value.presentation.portraits).toBeUndefined();
    const advanceStage = () => {
      if (!result.ok) throw new Error("runtime failed");
      result = completeRuntimeStage(project, result.value);
      if (!result.ok) throw new Error(result.error.message);
      return result.value.presentation.portraits;
    };
    expect(advanceStage()).toEqual([
      { characterId: "character-akari", expression: "smile", position: "left" },
    ]);
    expect(advanceStage()).toEqual([
      { characterId: "character-akari", expression: "smile", position: "left" },
      { characterId: "character-yui", expression: "neutral", position: "right" },
    ]);
    expect(advanceStage()).toEqual([
      { characterId: "character-akari", expression: "smile", position: "right" },
    ]);
    expect(advanceStage()).toEqual([
      { characterId: "character-yui", expression: "neutral", position: "left" },
      { characterId: "character-akari", expression: "smile", position: "right" },
    ]);
    expect(advanceStage()).toEqual([
      { characterId: "character-akari", expression: "smile", position: "left" },
    ]);
    expect(advanceStage()).toEqual([
      { characterId: "character-akari", expression: "smile", position: "left" },
    ]);
    expect(advanceStage()).toEqual([
      { characterId: "character-akari", expression: "smile", position: "left" },
    ]);
    expect(advanceStage()).toEqual([
      { characterId: "character-akari", expression: "smile", position: "left" },
      { characterId: "character-yui", expression: "neutral", position: "center" },
    ]);
    expect(advanceStage()).toEqual([
      { characterId: "character-akari", expression: "smile", position: "left" },
      { characterId: "character-yui", expression: "angry", position: "center" },
    ]);
    expect(advanceStage()).toEqual([
      { characterId: "character-yui", expression: "angry", position: "center" },
    ]);
  });

  it("keeps an empty explicit portrait array and resets it on Scene transition", () => {
    const project = structuredClone(sampleProject);
    project.story.scenes = [
      {
        id: "from",
        title: "移動元",
        nodes: [
          {
            id: "hide-absent",
            type: "stage",
            action: {
              type: "portrait.hide",
              characterId: "character-akari",
            },
          },
          { id: "before-jump", type: "narration", text: "移動する。" },
          { id: "jump", type: "jump", targetSceneId: "to" },
        ],
      },
      {
        id: "to",
        title: "移動先",
        nodes: [{ id: "end", type: "end" }],
      },
    ];
    project.story.startSceneId = "from";
    const started = createRuntimeState(project);
    if (!started.ok) throw new Error(started.error.message);
    const completed = completeRuntimeStage(project, started.value);
    if (!completed.ok) throw new Error(completed.error.message);
    expect(completed.value.presentation.portraits).toEqual([]);
    expect(resumeRuntimeState(project, completed.value)).toEqual({
      ok: true,
      value: completed.value,
    });
    const transitioned = advanceRuntime(project, completed.value);
    if (!transitioned.ok) throw new Error(transitioned.error.message);
    expect(transitioned.value.currentSceneId).toBe("to");
    expect(transitioned.value.presentation.portraits).toBeUndefined();
  });

  it("rejects malformed, duplicate, and unknown saved portrait state", () => {
    const project = structuredClone(sampleProject);
    const started = createRuntimeState(project);
    if (!started.ok) throw new Error(started.error.message);
    const portrait = {
      characterId: "character-akari",
      expression: "smile",
      position: "center" as const,
    };
    for (const portraits of [
      [{ ...portrait, expression: " smile " }],
      [portrait, { ...portrait, position: "left" as const }],
      [
        portrait,
        {
          ...portrait,
          characterId: "missing",
          position: "left" as const,
        },
      ],
    ]) {
      expect(
        resumeRuntimeState(project, {
          ...started.value,
          presentation: { ...started.value.presentation, portraits },
        }),
      ).toMatchObject({
        ok: false,
        error: { code: "NODE_INVALID" },
      });
    }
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

  it("applies fade and wait Stage actions and keeps screenFade across Scene jumps", () => {
    const project = branchingProject();
    project.story.scenes = [
      {
        id: "start",
        title: "開始",
        nodes: [
          {
            id: "fade-out",
            type: "stage",
            action: { type: "fade.out", durationMs: 500 },
          },
          {
            id: "wait",
            type: "stage",
            action: { type: "wait", durationMs: 250 },
          },
          {
            id: "jump-next",
            type: "jump",
            targetSceneId: "next",
          },
        ],
      },
      {
        id: "next",
        title: "次",
        backgroundAssetId: "asset-classroom-evening",
        nodes: [
          {
            id: "fade-in",
            type: "stage",
            action: { type: "fade.in", durationMs: 300 },
          },
          {
            id: "line",
            type: "narration",
            text: "明るくなった",
          },
        ],
      },
    ];
    project.story.startSceneId = "start";

    let state = createRuntimeState(project);
    expect(state).toMatchObject({ ok: true });
    if (!state.ok) throw state.error;

    state = completeRuntimeStage(project, state.value);
    expect(state).toMatchObject({
      ok: true,
      value: { presentation: { screenFade: "black" }, nodeIndex: 1 },
    });
    if (!state.ok) throw state.error;

    state = completeRuntimeStage(project, state.value);
    expect(state).toMatchObject({
      ok: true,
      value: {
        presentation: { screenFade: "black" },
        currentSceneId: "next",
        nodeIndex: 0,
      },
    });
    if (!state.ok) throw state.error;
    expect(state.value.presentation.backgroundAssetId).toBe(
      "asset-classroom-evening",
    );
    expect(state.value.presentation.portraits).toBeUndefined();

    state = completeRuntimeStage(project, state.value);
    expect(state).toMatchObject({
      ok: true,
      value: {
        presentation: { backgroundAssetId: "asset-classroom-evening" },
        nodeIndex: 1,
      },
    });
    if (!state.ok) throw state.error;
    expect(state.value.presentation.screenFade).toBeUndefined();
  });
});
