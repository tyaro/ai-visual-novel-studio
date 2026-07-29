import { describe, expect, it } from "vitest";
import { previewAiProposal } from "../ai/proposal";
import { createBlankProject } from "../domain/project";
import type { Project } from "../domain/types";
import {
  advanceGuidedWorkflow,
  recommendGuidedWorkflow,
  startGuidedWorkflow,
  type GuidedWorkflowSession,
} from "./workflows";

function answer(
  session: GuidedWorkflowSession,
  value: string,
  project: Project,
): GuidedWorkflowSession | ReturnType<typeof advanceGuidedWorkflow> {
  const result = advanceGuidedWorkflow(session.state, value, project);
  return result.ok && result.kind === "prompt" ? result.session : result;
}

describe("guided workflows", () => {
  it("builds a protagonist proposal without an AI provider", () => {
    const project = createBlankProject("固定ガイド");
    const first = startGuidedWorkflow("protagonist", project);
    const second = answer(first, "一樹", project) as GuidedWorkflowSession;
    const third = answer(second, "卒業を控えた高校3年生", project) as GuidedWorkflowSession;
    const result = advanceGuidedWorkflow(third.state, "内気、誠実", project);

    expect(result.ok && result.kind).toBe("proposal");
    if (!result.ok || result.kind !== "proposal") return;
    expect(result.proposal.provider).toBe("guided-workflow");
    expect(result.proposal.commands).toHaveLength(1);
    expect(result.proposal.commands[0]).toMatchObject({
      type: "character.upsert",
      payload: {
        id: "character-protagonist",
        name: "一樹",
        role: "protagonist",
        traits: ["内気", "誠実"],
      },
    });
    const preview = previewAiProposal(project, result.proposal);
    expect(preview.ok).toBe(true);
  });

  it("keeps an existing protagonist id and portraits", () => {
    const project = createBlankProject("更新");
    project.characters.push({
      id: "character-existing",
      name: "旧名",
      role: "protagonist",
      summary: "旧設定",
      traits: ["慎重"],
      portraits: [{ expression: "normal", assetId: "asset-portrait" }],
    });
    let session = startGuidedWorkflow("protagonist", project);
    session = answer(session, "奏", project) as GuidedWorkflowSession;
    session = answer(session, "転校してきた高校生", project) as GuidedWorkflowSession;
    const result = advanceGuidedWorkflow(session.state, "明るい、行動的", project);

    if (!result.ok || result.kind !== "proposal") throw new Error("proposal expected");
    expect(result.proposal.commands[0]).toMatchObject({
      payload: {
        id: "character-existing",
        portraits: [{ expression: "normal", assetId: "asset-portrait" }],
      },
    });
  });

  it("creates a valid opening scene and sets it as the start", () => {
    const project = createBlankProject("開始シーン");
    let session = startGuidedWorkflow("openingScene", project);
    session = answer(session, "放課後の教室", project) as GuidedWorkflowSession;
    session = answer(session, "卒業式前日の夕方、誰もいない教室", project) as GuidedWorkflowSession;
    const result = advanceGuidedWorkflow(
      session.state,
      "机の奥から古い手紙が落ちた。",
      project,
    );

    if (!result.ok || result.kind !== "proposal") throw new Error("proposal expected");
    expect(result.proposal.commands.map((command) => command.type)).toEqual([
      "story.scene.upsert",
      "story.start.set",
    ]);
    const preview = previewAiProposal(project, result.proposal);
    expect(preview.ok).toBe(true);
    if (!preview.ok) return;
    expect(preview.preview.nextProject.story.startSceneId).toBe("scene-opening");
    expect(preview.preview.nextProject.story.scenes[0].nodes).toHaveLength(3);
  });

  it("keeps existing opening assets and does not reset the same start scene", () => {
    const project = createBlankProject("開始シーン更新");
    project.story.scenes.push({
      id: "scene-existing",
      title: "旧タイトル",
      backgroundAssetId: "asset-background",
      bgmAssetId: "asset-bgm",
      nodes: [{ id: "old-end", type: "end" }],
    });
    project.story.startSceneId = "scene-existing";
    let session = startGuidedWorkflow("openingScene", project);
    session = answer(session, "新しい始まり", project) as GuidedWorkflowSession;
    session = answer(session, "雨の降る駅前", project) as GuidedWorkflowSession;
    const result = advanceGuidedWorkflow(session.state, "一本の傘が差し出された。", project);

    if (!result.ok || result.kind !== "proposal") throw new Error("proposal expected");
    expect(result.proposal.commands).toHaveLength(1);
    expect(result.proposal.commands[0]).toMatchObject({
      type: "story.scene.upsert",
      payload: {
        id: "scene-existing",
        backgroundAssetId: "asset-background",
        bgmAssetId: "asset-bgm",
      },
    });
  });

  it("rejects blank and oversized answers without advancing", () => {
    const project = createBlankProject("入力検証");
    const session = startGuidedWorkflow("protagonist", project);

    expect(advanceGuidedWorkflow(session.state, "  ", project)).toEqual({
      ok: false,
      error: "回答を入力してください。",
    });
    expect(
      advanceGuidedWorkflow(session.state, "あ".repeat(81), project),
    ).toEqual({
      ok: false,
      error: "この回答は80文字以内で入力してください。",
    });
    expect(
      advanceGuidedWorkflow(
        { ...session.state, step: 2, answers: [] },
        "不正な状態",
        project,
      ),
    ).toEqual({
      ok: false,
      error: "固定ガイドの状態が不正です。ガイドを最初からやり直してください。",
    });
  });

  it("recommends the next deterministic workflow from project state", () => {
    const project = createBlankProject("おすすめ");
    expect(recommendGuidedWorkflow(project).workflowId).toBe("protagonist");

    project.characters.push({
      id: "character-protagonist",
      name: "一樹",
      role: "protagonist",
      summary: "高校生",
      traits: ["内気"],
      portraits: [],
    });
    expect(recommendGuidedWorkflow(project).workflowId).toBe("openingScene");

    project.story.scenes.push({
      id: "scene-opening",
      title: "始まり",
      nodes: [{ id: "scene-opening-end", type: "end" }],
    });
    project.story.startSceneId = "scene-opening";
    expect(recommendGuidedWorkflow(project).workflowId).toBe("subCharacter");

    project.characters.push({
      id: "character-sub",
      name: "さくら",
      role: "supporting",
      summary: "",
      traits: [],
      portraits: [],
    });
    expect(recommendGuidedWorkflow(project).workflowId).toBeNull();
  });

  it("builds a sub-character proposal without an AI provider", () => {
    const project = createBlankProject("サブキャラ");
    let session = startGuidedWorkflow("subCharacter", project);
    session = answer(session, "さくら", project) as GuidedWorkflowSession;
    session = answer(session, "主人公の幼なじみ", project) as GuidedWorkflowSession;
    const result = advanceGuidedWorkflow(session.state, "明るい、おせっかい", project);

    expect(result.ok && result.kind).toBe("proposal");
    if (!result.ok || result.kind !== "proposal") return;
    expect(result.proposal.commands).toHaveLength(1);
    expect(result.proposal.commands[0]).toMatchObject({
      type: "character.upsert",
      payload: {
        id: "character-sub",
        name: "さくら",
        role: "supporting",
        traits: ["明るい", "おせっかい"],
      },
    });
    const preview = previewAiProposal(project, result.proposal);
    expect(preview.ok).toBe(true);
  });

  it("avoids id collision for multiple sub-characters", () => {
    const project = createBlankProject("サブキャラID重複");
    project.characters.push({
      id: "character-sub",
      name: "既存サブ",
      role: "supporting",
      summary: "",
      traits: [],
      portraits: [],
    });
    expect(startGuidedWorkflow("subCharacter", project).state.targetEntityId).toBe(
      "character-sub-2",
    );
  });

  it("recommends subCharacter after protagonist and opening scene are set", () => {
    const project = createBlankProject("推奨サブキャラ");
    project.characters.push({
      id: "character-protagonist",
      name: "一樹",
      role: "protagonist",
      summary: "高校生",
      traits: ["内気"],
      portraits: [],
    });
    project.story.scenes.push({
      id: "scene-opening",
      title: "始まり",
      nodes: [{ id: "scene-opening-end", type: "end" }],
    });
    project.story.startSceneId = "scene-opening";
    expect(recommendGuidedWorkflow(project).workflowId).toBe("subCharacter");

    project.characters.push({
      id: "character-sub",
      name: "さくら",
      role: "supporting",
      summary: "",
      traits: [],
      portraits: [],
    });
    expect(recommendGuidedWorkflow(project).workflowId).toBeNull();
  });

  it("avoids entity id collisions for new guided content", () => {
    const project = createBlankProject("ID");
    project.characters.push({
      id: "character-protagonist",
      name: "同名IDの脇役",
      role: "supporting",
      summary: "",
      traits: [],
      portraits: [],
    });
    expect(startGuidedWorkflow("protagonist", project).state.targetEntityId).toBe(
      "character-protagonist-2",
    );
  });
});
