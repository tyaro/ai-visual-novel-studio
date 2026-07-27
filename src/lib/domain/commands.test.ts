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
});
