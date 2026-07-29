import { describe, expect, it } from "vitest";
import { applyProjectCommand, applyProjectCommands } from "./commands";
import { sampleProject } from "./sample-project";
import type { BranchNode, ConditionGroup } from "./types";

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

  it("updates project details and display settings atomically", () => {
    const source = structuredClone(sampleProject);
    const result = applyProjectCommands(
      source,
      [
        {
          type: "project.rename",
          payload: {
            title: " 夏空メモリーズ ",
            description: " 夏の物語 ",
          },
        },
        {
          type: "settings.update",
          payload: {
            gameWidth: 1600,
            gameHeight: 900,
            textSpeed: 24,
            windowTitle: " 夏空メモリーズ ",
          },
        },
      ],
      now,
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.project).toMatchObject({
      title: "夏空メモリーズ",
      description: "夏の物語",
      updatedAt: now,
      settings: {
        gameWidth: 1600,
        gameHeight: 900,
        textSpeed: 24,
        windowTitle: "夏空メモリーズ",
      },
    });
    expect(source).toEqual(sampleProject);
  });

  it("does not partially apply a project settings command batch", () => {
    const source = structuredClone(sampleProject);
    const result = applyProjectCommands(source, [
      {
        type: "project.rename",
        payload: { title: "変更されない作品名", description: "変更されない説明" },
      },
      {
        type: "settings.update",
        payload: { windowTitle: "  " },
      },
    ]);

    expect(result).toMatchObject({
      ok: false,
      error: { code: "INVALID_VALUE" },
    });
    expect(source).toEqual(sampleProject);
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

  it("does not delete a portrait or voice asset that is in use", () => {
    for (const id of [
      "asset-akari-smile",
      "asset-akari-prologue-voice",
    ]) {
      const result = applyProjectCommand(sampleProject, {
        type: "entity.delete",
        payload: { entityType: "asset", id },
      });
      expect(result).toMatchObject({
        ok: false,
        error: { code: "ENTITY_IN_USE" },
      });
    }
  });

  it("rejects duplicate expressions and non-character portrait assets", () => {
    const character = structuredClone(sampleProject.characters[0]);
    character.portraits.push({
      expression: " smile ",
      assetId: "asset-akari-smile",
    });
    const duplicate = applyProjectCommand(sampleProject, {
      type: "character.upsert",
      payload: character,
    });
    expect(duplicate).toMatchObject({
      ok: false,
      error: { code: "INVALID_VALUE" },
    });

    character.portraits = [
      {
        expression: "smile",
        assetId: "asset-classroom-evening",
      },
    ];
    const wrongType = applyProjectCommand(sampleProject, {
      type: "character.upsert",
      payload: character,
    });
    expect(wrongType).toMatchObject({
      ok: false,
      error: { code: "INVALID_VALUE" },
    });
  });

  it("rejects a dialogue expression that is not registered for its speaker", () => {
    const scene = structuredClone(sampleProject.story.scenes[0]);
    const dialogue = scene.nodes.find((node) => node.type === "dialogue");
    if (!dialogue || dialogue.type !== "dialogue") {
      throw new Error("sample dialogue is missing");
    }
    dialogue.expression = "angry";

    const result = applyProjectCommand(sampleProject, {
      type: "story.scene.upsert",
      payload: scene,
    });
    expect(result).toMatchObject({
      ok: false,
      error: { code: "INVALID_VALUE" },
    });
  });

  it("rejects removing a portrait expression used by dialogue", () => {
    const character = structuredClone(sampleProject.characters[0]);
    character.portraits = [];

    const result = applyProjectCommand(sampleProject, {
      type: "character.upsert",
      payload: character,
    });
    expect(result).toMatchObject({
      ok: false,
      error: { code: "INVALID_VALUE" },
    });
  });

  it("renames an asset without changing its references", () => {
    const asset = structuredClone(
      sampleProject.assets.find(
        (candidate) => candidate.id === "asset-akari-smile",
      )!,
    );
    asset.name = "あかり・笑顔（更新）";
    const result = applyProjectCommand(sampleProject, {
      type: "asset.upsert",
      payload: asset,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(
      result.project.characters[0].portraits[0].assetId,
    ).toBe(asset.id);
    expect(
      result.project.assets.find((candidate) => candidate.id === asset.id)?.name,
    ).toBe("あかり・笑顔（更新）");
  });

  it("rejects a dialogue that references a missing character", () => {
    const result = applyProjectCommand(sampleProject, {
      type: "story.scene.upsert",
      payload: {
        id: "scene-invalid",
        title: "不正なシーン",
        nodes: [
          {
            id: "dialogue-invalid",
            type: "dialogue",
            characterId: "character-missing",
            text: "届かない台詞",
          },
        ],
      },
    });

    expect(result).toMatchObject({ ok: false, error: { code: "INVALID_VALUE" } });
  });

  it("rejects a choice whose target scene does not exist", () => {
    const result = applyProjectCommand(sampleProject, {
      type: "story.scene.upsert",
      payload: {
        id: "scene-invalid",
        title: "不正な分岐",
        nodes: [
          {
            id: "choice-node",
            type: "choice",
            choices: [
              {
                id: "choice-missing",
                label: "存在しない場所へ",
                targetSceneId: "scene-missing",
              },
            ],
          },
        ],
      },
    });

    expect(result).toMatchObject({ ok: false, error: { code: "INVALID_VALUE" } });
  });

  it("rejects a Jump Node whose target scene does not exist", () => {
    const result = applyProjectCommand(sampleProject, {
      type: "story.scene.upsert",
      payload: {
        id: "scene-invalid",
        title: "不正な移動",
        nodes: [
          {
            id: "jump-missing",
            type: "jump",
            targetSceneId: "scene-missing",
          },
        ],
      },
    });

    expect(result).toMatchObject({ ok: false, error: { code: "INVALID_VALUE" } });
  });

  it("validates Branch targets and compound condition size", () => {
    const project = structuredClone(sampleProject);
    project.variables.push({
      id: "flag",
      name: "フラグ",
      type: "boolean",
      initialValue: true,
      description: "",
    });
    const condition: ConditionGroup = {
      operator: "and",
      conditions: [{ variableId: "flag", operator: "eq", value: true }],
    };
    const branch: BranchNode = {
      id: "branch-route",
      type: "branch",
      condition,
      trueSceneId: "scene-prologue",
      falseSceneId: "scene-prologue",
    };

    const invalidSize = applyProjectCommand(project, {
      type: "story.scene.upsert",
      payload: {
        id: "scene-branch",
        title: "条件分岐",
        nodes: [branch],
      },
    });
    expect(invalidSize).toMatchObject({
      ok: false,
      error: { code: "INVALID_VALUE" },
    });

    condition.conditions.push({
      variableId: "flag",
      operator: "neq",
      value: false,
    });
    branch.falseSceneId = "scene-missing";
    const missingTarget = applyProjectCommand(project, {
      type: "story.scene.upsert",
      payload: {
        id: "scene-branch",
        title: "条件分岐",
        nodes: [branch],
      },
    });
    expect(missingTarget).toMatchObject({
      ok: false,
      error: { code: "INVALID_VALUE" },
    });
  });

  it("does not delete a scene referenced by Jump", () => {
    const project = structuredClone(sampleProject);
    project.story.scenes.push({
      id: "scene-target",
      title: "移動先",
      nodes: [],
    });
    project.story.scenes[0].nodes.push({
      id: "jump-target",
      type: "jump",
      targetSceneId: "scene-target",
    });

    const result = applyProjectCommand(project, {
      type: "entity.delete",
      payload: { entityType: "scene", id: "scene-target" },
    });

    expect(result).toMatchObject({ ok: false, error: { code: "ENTITY_IN_USE" } });
  });

  it("does not delete scenes or variables referenced by Branch", () => {
    const project = structuredClone(sampleProject);
    project.variables.push({
      id: "flag",
      name: "フラグ",
      type: "boolean",
      initialValue: true,
      description: "",
    });
    project.story.scenes.push({
      id: "scene-target",
      title: "分岐先",
      nodes: [],
    });
    project.story.scenes[0].nodes.push({
      id: "branch-target",
      type: "branch",
      condition: {
        operator: "or",
        conditions: [
          { variableId: "flag", operator: "eq", value: true },
          { variableId: "flag", operator: "neq", value: false },
        ],
      },
      trueSceneId: "scene-target",
      falseSceneId: "scene-prologue",
    });

    expect(
      applyProjectCommand(project, {
        type: "entity.delete",
        payload: { entityType: "scene", id: "scene-target" },
      }),
    ).toMatchObject({ ok: false, error: { code: "ENTITY_IN_USE" } });
    expect(
      applyProjectCommand(project, {
        type: "entity.delete",
        payload: { entityType: "variable", id: "flag" },
      }),
    ).toMatchObject({ ok: false, error: { code: "ENTITY_IN_USE" } });
  });

  it("rejects changing a referenced numeric variable to boolean", () => {
    const project = structuredClone(sampleProject);
    project.variables.push({
      id: "affection",
      name: "好感度",
      type: "number",
      initialValue: 0,
      description: "",
    });
    project.story.scenes[0].nodes.unshift({
      id: "add-affection",
      type: "command",
      effects: [{ variableId: "affection", operation: "add", value: 1 }],
    });

    const result = applyProjectCommand(project, {
      type: "variable.upsert",
      payload: {
        id: "affection",
        name: "好感度",
        type: "boolean",
        initialValue: false,
        description: "",
      },
    });

    expect(result).toMatchObject({ ok: false, error: { code: "INVALID_VALUE" } });
  });

  it("duplicates a scene with fresh ids and rewrites only self transitions", () => {
    const project = structuredClone(sampleProject);
    project.story.scenes.push({
      id: "scene-next",
      title: "次のシーン",
      nodes: [{ id: "node-next-end", type: "end", endingName: "終了" }],
    });
    project.story.scenes[0].nodes.push({
      id: "node-choice",
      type: "choice",
      choices: [
        {
          id: "choice-self",
          label: "ここに残る",
          targetSceneId: "scene-prologue",
          condition: {
            variableId: "flag",
            operator: "eq",
            value: true,
          },
          effects: [
            { variableId: "flag", operation: "set", value: false },
          ],
        },
        {
          id: "choice-next",
          label: "先へ進む",
          targetSceneId: "scene-next",
        },
      ],
    });
    project.story.scenes[0].nodes.push(
      {
        id: "node-jump-self",
        type: "jump",
        targetSceneId: "scene-prologue",
      },
      {
        id: "node-jump-next",
        type: "jump",
        targetSceneId: "scene-next",
      },
    );
    project.variables.push({
      id: "flag",
      name: "フラグ",
      type: "boolean",
      initialValue: true,
      description: "",
    });

    const result = applyProjectCommand(project, {
      type: "story.scene.duplicate",
      payload: {
        sourceSceneId: "scene-prologue",
        duplicateSceneId: "scene-prologue-copy",
        nodeIds: [
          { sourceId: "node-1", duplicateId: "copy-node-1" },
          { sourceId: "node-2", duplicateId: "copy-node-2" },
          { sourceId: "node-3", duplicateId: "copy-node-3" },
          { sourceId: "node-choice", duplicateId: "copy-node-choice" },
          { sourceId: "node-jump-self", duplicateId: "copy-node-jump-self" },
          { sourceId: "node-jump-next", duplicateId: "copy-node-jump-next" },
        ],
        choiceIds: [
          {
            sourceNodeId: "node-choice",
            sourceId: "choice-self",
            duplicateId: "copy-choice-self",
          },
          {
            sourceNodeId: "node-choice",
            sourceId: "choice-next",
            duplicateId: "copy-choice-next",
          },
        ],
      },
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const duplicate = result.project.story.scenes[1];
    expect(duplicate.id).toBe("scene-prologue-copy");
    expect(duplicate.title).toBe("プロローグ — 放課後の約束 のコピー");
    expect(duplicate.nodes.map((node) => node.id)).toEqual([
      "copy-node-1",
      "copy-node-2",
      "copy-node-3",
      "copy-node-choice",
      "copy-node-jump-self",
      "copy-node-jump-next",
    ]);
    const choiceNode = duplicate.nodes[3];
    expect(choiceNode.type).toBe("choice");
    if (choiceNode.type !== "choice") return;
    expect(choiceNode.choices).toMatchObject([
      {
        id: "copy-choice-self",
        targetSceneId: "scene-prologue-copy",
        condition: { variableId: "flag" },
        effects: [{ variableId: "flag" }],
      },
      {
        id: "copy-choice-next",
        targetSceneId: "scene-next",
      },
    ]);
    expect(duplicate.backgroundAssetId).toBe("asset-classroom-evening");
    expect(duplicate.nodes[4]).toMatchObject({
      type: "jump",
      targetSceneId: "scene-prologue-copy",
    });
    expect(duplicate.nodes[5]).toMatchObject({
      type: "jump",
      targetSceneId: "scene-next",
    });
    expect(project.story.scenes).toHaveLength(2);
  });

  it("duplicates a choice node directly after its source and preserves references", () => {
    const project = structuredClone(sampleProject);
    project.story.scenes[0].nodes.splice(2, 0, {
      id: "node-choice",
      type: "choice",
      choices: [
        {
          id: "choice-stay",
          label: "残る",
          targetSceneId: "scene-prologue",
        },
      ],
    });

    const result = applyProjectCommand(project, {
      type: "story.node.duplicate",
      payload: {
        sceneId: "scene-prologue",
        sourceNodeId: "node-choice",
        duplicateNodeId: "node-choice-copy",
        choiceIds: [
          { sourceId: "choice-stay", duplicateId: "choice-stay-copy" },
        ],
      },
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const nodes = result.project.story.scenes[0].nodes;
    expect(nodes[2].id).toBe("node-choice");
    expect(nodes[3]).toEqual({
      id: "node-choice-copy",
      type: "choice",
      choices: [
        {
          id: "choice-stay-copy",
          label: "残る",
          targetSceneId: "scene-prologue",
        },
      ],
    });
  });

  it("rewrites only self Branch targets when duplicating a scene", () => {
    const project = structuredClone(sampleProject);
    project.variables.push({
      id: "flag",
      name: "フラグ",
      type: "boolean",
      initialValue: true,
      description: "",
    });
    project.story.scenes.push({
      id: "scene-external",
      title: "外部",
      nodes: [{ id: "external-end", type: "end", endingName: "外部END" }],
    });
    project.story.scenes[0].nodes = [
      {
        id: "branch-self",
        type: "branch",
        condition: { variableId: "flag", operator: "eq", value: true },
        trueSceneId: "scene-prologue",
        falseSceneId: "scene-external",
      },
    ];

    const result = applyProjectCommand(project, {
      type: "story.scene.duplicate",
      payload: {
        sourceSceneId: "scene-prologue",
        duplicateSceneId: "scene-prologue-copy",
        nodeIds: [
          { sourceId: "branch-self", duplicateId: "branch-self-copy" },
        ],
        choiceIds: [],
      },
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.project.story.scenes[1].nodes[0]).toMatchObject({
      id: "branch-self-copy",
      type: "branch",
      trueSceneId: "scene-prologue-copy",
      falseSceneId: "scene-external",
      condition: { variableId: "flag" },
    });
  });

  it("distinguishes locally valid duplicate Choice ids by their parent Node", () => {
    const project = structuredClone(sampleProject);
    project.story.scenes[0].nodes = [
      {
        id: "choice-node-a",
        type: "choice",
        choices: [
          {
            id: "local-choice",
            label: "A",
            targetSceneId: "scene-prologue",
          },
        ],
      },
      {
        id: "choice-node-b",
        type: "choice",
        choices: [
          {
            id: "local-choice",
            label: "B",
            targetSceneId: "scene-prologue",
          },
        ],
      },
    ];

    const result = applyProjectCommand(project, {
      type: "story.scene.duplicate",
      payload: {
        sourceSceneId: "scene-prologue",
        duplicateSceneId: "scene-copy",
        nodeIds: [
          { sourceId: "choice-node-a", duplicateId: "copy-node-a" },
          { sourceId: "choice-node-b", duplicateId: "copy-node-b" },
        ],
        choiceIds: [
          {
            sourceNodeId: "choice-node-a",
            sourceId: "local-choice",
            duplicateId: "copy-choice-a",
          },
          {
            sourceNodeId: "choice-node-b",
            sourceId: "local-choice",
            duplicateId: "copy-choice-b",
          },
        ],
      },
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(
      result.project.story.scenes[1].nodes.flatMap((node) =>
        node.type === "choice"
          ? node.choices.map((choice) => choice.id)
          : [],
      ),
    ).toEqual(["copy-choice-a", "copy-choice-b"]);
  });

  it("rejects incomplete and colliding duplicate id mappings without mutating input", () => {
    const source = structuredClone(sampleProject);
    const incomplete = applyProjectCommand(source, {
      type: "story.scene.duplicate",
      payload: {
        sourceSceneId: "scene-prologue",
        duplicateSceneId: "scene-copy",
        nodeIds: [
          { sourceId: "node-1", duplicateId: "copy-node-1" },
        ],
        choiceIds: [],
      },
    });
    const collision = applyProjectCommand(source, {
      type: "story.node.duplicate",
      payload: {
        sceneId: "scene-prologue",
        sourceNodeId: "node-1",
        duplicateNodeId: "node-2",
        choiceIds: [],
      },
    });

    expect(incomplete).toMatchObject({
      ok: false,
      error: { code: "INVALID_VALUE" },
    });
    expect(collision).toMatchObject({
      ok: false,
      error: { code: "INVALID_VALUE" },
    });
    expect(source).toEqual(sampleProject);
  });

  it("validates, duplicates, and protects Stage Node asset references", () => {
    const source = structuredClone(sampleProject);
    source.assets.push({
      id: "asset-door-se",
      type: "se",
      name: "扉",
      relativePath: "assets/se/door.ogg",
    });
    source.story.scenes[0].nodes.unshift({
      id: "stage-door",
      type: "stage",
      action: { type: "se.play", assetId: "asset-door-se" },
    });

    const applied = applyProjectCommand(source, {
      type: "story.scene.upsert",
      payload: source.story.scenes[0],
    });
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;

    const duplicated = applyProjectCommand(applied.project, {
      type: "story.node.duplicate",
      payload: {
        sceneId: "scene-prologue",
        sourceNodeId: "stage-door",
        duplicateNodeId: "stage-door-copy",
        choiceIds: [],
      },
    });
    expect(duplicated.ok).toBe(true);
    if (!duplicated.ok) return;
    expect(duplicated.project.story.scenes[0].nodes[1]).toEqual({
      id: "stage-door-copy",
      type: "stage",
      action: { type: "se.play", assetId: "asset-door-se" },
    });

    expect(
      applyProjectCommand(duplicated.project, {
        type: "entity.delete",
        payload: { entityType: "asset", id: "asset-door-se" },
      }),
    ).toMatchObject({
      ok: false,
      error: { code: "ENTITY_IN_USE" },
    });
  });

  it.each([
    {
      action: {
        type: "background.set" as const,
        assetId: "asset-akari-prologue-voice",
      },
    },
    {
      action: {
        type: "bgm.play" as const,
        assetId: "asset-akari-prologue-voice",
      },
    },
    {
      action: {
        type: "se.play" as const,
        assetId: "asset-akari-prologue-voice",
      },
    },
    {
      action: { type: "se.play" as const, assetId: "" },
    },
    {
      action: { type: "bgm.play" as const, assetId: "missing" },
    },
  ])("rejects invalid Stage Action $action.type", ({ action }) => {
    const project = structuredClone(sampleProject);
    project.story.scenes[0].nodes.unshift({
      id: "stage-invalid",
      type: "stage",
      action,
    });

    expect(
      applyProjectCommand(project, {
        type: "story.scene.upsert",
        payload: project.story.scenes[0],
      }),
    ).toMatchObject({
      ok: false,
      error: { code: "INVALID_VALUE" },
    });
  });

  it("accepts exactly the eight canonical Stage Action variants", () => {
    const source = structuredClone(sampleProject);
    source.assets.push(
      {
        id: "asset-stage-bgm",
        type: "bgm",
        name: "演出BGM",
        relativePath: "assets/bgm/stage.ogg",
      },
      {
        id: "asset-stage-se",
        type: "se",
        name: "演出SE",
        relativePath: "assets/se/stage.ogg",
      },
    );
    const actions = [
      {
        type: "background.set",
        assetId: "asset-classroom-evening",
      },
      { type: "bgm.play", assetId: "asset-stage-bgm" },
      { type: "bgm.stop" },
      { type: "se.play", assetId: "asset-stage-se" },
      {
        type: "portrait.show",
        characterId: "character-akari",
        expression: "smile",
        position: "center",
      },
      {
        type: "portrait.hide",
        characterId: "character-akari",
      },
      {
        type: "portrait.move",
        characterId: "character-akari",
        position: "left",
      },
      {
        type: "portrait.expression",
        characterId: "character-akari",
        expression: "smile",
      },
      { type: "fade.out", durationMs: 500 },
      { type: "fade.in", durationMs: 0 },
      { type: "wait", durationMs: 1_000 },
    ] as const;

    for (const [index, action] of actions.entries()) {
      const scene = structuredClone(source.story.scenes[0]);
      scene.nodes.unshift({
        id: `stage-valid-${index}`,
        type: "stage",
        action: structuredClone(action),
      });
      expect(
        applyProjectCommand(source, {
          type: "story.scene.upsert",
          payload: scene,
        }),
      ).toMatchObject({ ok: true });
    }
  });

  it.each([
    null,
    { type: "unknown" },
    { type: "bgm.stop", assetId: "asset-stage-bgm" },
    { type: "bgm.play" },
    { type: "se.play" },
    { type: "background.set" },
    { type: "background.set", assetId: undefined },
    { type: "background.set", assetId: null, extra: true },
    { type: "se.play", assetId: "asset-stage-se", extra: true },
    { type: "portrait.show", characterId: "character-akari", expression: "smile" },
    { type: "portrait.show", characterId: "character-akari", expression: "smile", position: "top" },
    { type: "portrait.hide", characterId: "character-akari", extra: true },
    { type: "portrait.move", characterId: "missing", position: "left" },
    { type: "portrait.expression", characterId: "character-akari", expression: " smile " },
    { type: "portrait.expression", characterId: "character-akari", expression: "missing" },
    { type: "fade.out" },
    { type: "fade.out", durationMs: -1 },
    { type: "fade.in", durationMs: 10_001 },
    { type: "wait", durationMs: 60_001 },
    { type: "wait", durationMs: 1_000, extra: true },
    { type: "fade.out", durationMs: 500.5 },
  ])("rejects a non-canonical untrusted Stage Action %#", (action) => {
    const project = structuredClone(sampleProject);
    project.assets.push(
      {
        id: "asset-stage-bgm",
        type: "bgm",
        name: "演出BGM",
        relativePath: "assets/bgm/stage.ogg",
      },
      {
        id: "asset-stage-se",
        type: "se",
        name: "演出SE",
        relativePath: "assets/se/stage.ogg",
      },
    );
    const scene = structuredClone(project.story.scenes[0]);
    const stage = {
      id: "stage-untrusted",
      type: "stage",
      action,
    };
    scene.nodes.unshift(stage as unknown as typeof scene.nodes[number]);

    expect(
      applyProjectCommand(project, {
        type: "story.scene.upsert",
        payload: scene,
      }),
    ).toMatchObject({
      ok: false,
      error: { code: "INVALID_VALUE" },
    });
  });

  it("protects characters and expressions referenced by portrait Stage actions", () => {
    const project = structuredClone(sampleProject);
    project.story.scenes[0].nodes.unshift({
      id: "stage-akari",
      type: "stage",
      action: {
        type: "portrait.show",
        characterId: "character-akari",
        expression: "smile",
        position: "center",
      },
    });
    const duplicated = applyProjectCommand(project, {
      type: "story.node.duplicate",
      payload: {
        sceneId: "scene-prologue",
        sourceNodeId: "stage-akari",
        duplicateNodeId: "stage-akari-copy",
        choiceIds: [],
      },
    });
    expect(duplicated.ok).toBe(true);
    if (!duplicated.ok) return;
    expect(duplicated.project.story.scenes[0].nodes[1]).toEqual({
      id: "stage-akari-copy",
      type: "stage",
      action: {
        type: "portrait.show",
        characterId: "character-akari",
        expression: "smile",
        position: "center",
      },
    });

    expect(
      applyProjectCommand(project, {
        type: "entity.delete",
        payload: { entityType: "character", id: "character-akari" },
      }),
    ).toMatchObject({
      ok: false,
      error: { code: "ENTITY_IN_USE" },
    });
    expect(
      applyProjectCommand(project, {
        type: "character.upsert",
        payload: { ...project.characters[0], portraits: [] },
      }),
    ).toMatchObject({
      ok: false,
      error: { code: "INVALID_VALUE" },
    });
    expect(
      applyProjectCommand(project, {
        type: "entity.delete",
        payload: { entityType: "asset", id: "asset-akari-smile" },
      }),
    ).toMatchObject({
      ok: false,
      error: { code: "ENTITY_IN_USE" },
    });
  });
});
