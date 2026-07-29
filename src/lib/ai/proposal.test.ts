import { describe, expect, it } from "vitest";
import { sampleProject } from "../domain/sample-project";
import type { AiProposal } from "./types";
import { previewAiProposal } from "./proposal";

function proposal(commands: AiProposal["commands"]): AiProposal {
  return {
    provider: "browser-demo",
    model: "test",
    summary: "テスト変更",
    commands,
  };
}

describe("previewAiProposal", () => {
  it("applies a valid batch to a clone and reports entity-level changes", () => {
    const source = structuredClone(sampleProject);
    const result = previewAiProposal(
      source,
      proposal([
        {
          type: "character.upsert",
          payload: {
            id: "character-protagonist",
            name: "一樹",
            role: "protagonist",
            summary: "主人公",
            traits: [],
            portraits: [],
          },
        },
        {
          type: "variable.upsert",
          payload: {
            id: "variable-affection",
            name: "好感度",
            type: "number",
            initialValue: 0,
            description: "あかりの好感度",
          },
        },
      ]),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.preview.nextProject.characters).toHaveLength(source.characters.length + 1);
    expect(result.preview.changes.map((change) => change.entity)).toEqual([
      "character",
      "variable",
    ]);
    expect(source.characters).toHaveLength(sampleProject.characters.length);
  });

  it("rejects the entire batch when a later command fails", () => {
    const source = structuredClone(sampleProject);
    const result = previewAiProposal(
      source,
      proposal([
        { type: "project.rename", payload: { title: "変更されない名前" } },
        { type: "story.start.set", payload: { sceneId: "missing-scene" } },
      ]),
    );

    expect(result).toMatchObject({ ok: false, commandIndex: 1 });
    expect(source.title).toBe(sampleProject.title);
  });

  it("reports a description-only project update", () => {
    const source = structuredClone(sampleProject);
    const result = previewAiProposal(
      source,
      proposal([
        {
          type: "project.rename",
          payload: { title: source.title, description: "新しい作品説明" },
        },
      ]),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.preview.nextProject.description).toBe("新しい作品説明");
    expect(result.preview.changes).toEqual([
      {
        kind: "updated",
        entity: "project",
        id: source.id,
        label: "作品説明",
      },
    ]);
  });

  it("reports additions, updates, and deletions", () => {
    const source = structuredClone(sampleProject);
    source.characters.push({
      id: "character-unused",
      name: "未使用人物",
      role: "supporting",
      summary: "",
      traits: [],
      portraits: [],
    });
    const result = previewAiProposal(
      source,
      proposal([
        {
          type: "character.upsert",
          payload: {
            ...sampleProject.characters[0],
            summary: "更新済み",
          },
        },
        {
          type: "variable.upsert",
          payload: {
            id: "variable-new",
            name: "新しい変数",
            type: "boolean",
            initialValue: false,
            description: "",
          },
        },
        {
          type: "entity.delete",
          payload: { entityType: "character", id: "character-unused" },
        },
      ]),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.preview.changes.map((change) => change.kind)).toEqual([
      "updated",
      "deleted",
      "added",
    ]);
  });

  it("reports node-level changes inside an updated scene", () => {
    const source = structuredClone(sampleProject);
    const scene = structuredClone(source.story.scenes[0]);
    const dialogue = scene.nodes.find((node) => node.type === "dialogue");
    expect(dialogue?.type).toBe("dialogue");
    if (!dialogue || dialogue.type !== "dialogue") return;
    dialogue.text = "更新された台詞です。";
    scene.nodes.push({
      id: "node-new-narration",
      type: "narration",
      text: "追加された地の文",
    });
    scene.nodes = scene.nodes.filter((node) => node.id !== "node-3");

    const result = previewAiProposal(
      source,
      proposal([{ type: "story.scene.upsert", payload: scene }]),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.preview.changes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: "updated",
          entity: "node",
          id: dialogue.id,
          sceneId: scene.id,
        }),
        expect.objectContaining({
          kind: "added",
          entity: "node",
          id: "node-new-narration",
          sceneId: scene.id,
        }),
        expect.objectContaining({
          kind: "deleted",
          entity: "node",
          id: "node-3",
          sceneId: scene.id,
        }),
      ]),
    );
    expect(result.preview.changes.some((change) => change.entity === "scene")).toBe(
      false,
    );
  });

  it("reports scene metadata updates separately from node changes", () => {
    const source = structuredClone(sampleProject);
    const scene = structuredClone(source.story.scenes[0]);
    scene.title = "新しいタイトル";

    const result = previewAiProposal(
      source,
      proposal([{ type: "story.scene.upsert", payload: scene }]),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.preview.changes).toEqual([
      {
        kind: "updated",
        entity: "scene",
        id: scene.id,
        label: "新しいタイトル",
      },
    ]);
  });

  it("does not treat node reordering alone as a change", () => {
    const source = structuredClone(sampleProject);
    const scene = structuredClone(source.story.scenes[0]);
    scene.nodes = [scene.nodes[1], scene.nodes[0], scene.nodes[2]];

    const result = previewAiProposal(
      source,
      proposal([{ type: "story.scene.upsert", payload: scene }]),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.preview.changes).toEqual([]);
  });

  it("reports whole-scene additions without expanding nodes", () => {
    const source = structuredClone(sampleProject);
    const result = previewAiProposal(
      source,
      proposal([
        {
          type: "story.scene.upsert",
          payload: {
            id: "scene-new",
            title: "新しいシーン",
            nodes: [
              { id: "node-a", type: "narration", text: "はじまり" },
              { id: "node-b", type: "end" },
            ],
          },
        },
      ]),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.preview.changes).toEqual([
      {
        kind: "added",
        entity: "scene",
        id: "scene-new",
        label: "新しいシーン",
      },
    ]);
  });
});
