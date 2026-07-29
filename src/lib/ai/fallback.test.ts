import { describe, expect, it } from "vitest";
import { createBlankProject } from "../domain/project";
import {
  classifyAiFailure,
  createAiFailureRecovery,
  createAiRetryRequest,
  recommendAiFallbackWorkflow,
} from "./fallback";
import type { GenerateAiProposalRequest } from "./types";

function request(prompt: string): GenerateAiProposalRequest {
  return {
    provider: { type: "openai", model: "gpt-5.6-sol" },
    prompt,
    conversation: [{ role: "assistant", content: "どんな物語にしますか？" }],
    project: createBlankProject("復旧テスト"),
  };
}

describe("AI fallback recovery", () => {
  it.each([
    ["AI_CREDENTIAL_MISSING", "configuration"],
    ["AI_CONFIG_ERROR", "configuration"],
    ["AI_PROVIDER_UNAVAILABLE", "unavailable"],
    ["AI_PROVIDER_ERROR", "unavailable"],
    ["AI_RESPONSE_INVALID", "invalid-response"],
    ["UNEXPECTED", "unexpected"],
  ] as const)("classifies %s as %s", (code, expected) => {
    expect(classifyAiFailure(code)).toBe(expected);
  });

  it("retains an isolated snapshot of the failed request", () => {
    const original = request("主人公を作って");
    const recovery = createAiFailureRecovery(original, {
      code: "AI_PROVIDER_UNAVAILABLE",
      message: "接続できません。",
    });

    original.prompt = "変更済み";
    original.provider.model = "changed";
    original.conversation[0].content = "変更済み";
    original.project.title = "変更済み";

    expect(recovery.request.prompt).toBe("主人公を作って");
    expect(recovery.request.provider.model).toBe("gpt-5.6-sol");
    expect(recovery.request.conversation[0].content).toBe("どんな物語にしますか？");
    expect(recovery.request.project.title).toBe("復旧テスト");
    expect(recovery.error).toEqual({
      code: "AI_PROVIDER_UNAVAILABLE",
      message: "接続できません。",
    });
  });

  it("retries the retained content with the latest Provider settings", () => {
    const recovery = createAiFailureRecovery(request("同じ依頼"), {
      code: "AI_CONFIG_ERROR",
      message: "設定を確認してください。",
    });
    const retry = createAiRetryRequest(recovery, {
      type: "ollama",
      model: "qwen3",
      endpoint: "http://127.0.0.1:11434",
    });

    expect(retry.provider).toEqual({
      type: "ollama",
      model: "qwen3",
      endpoint: "http://127.0.0.1:11434",
    });
    expect(retry.prompt).toBe("同じ依頼");
    expect(retry.conversation).toEqual(recovery.request.conversation);
    expect(retry.project).toEqual(recovery.request.project);
    expect(recovery.request.provider.type).toBe("openai");
  });

  it("retains storyBibleContext and projectFocus on retry snapshots", () => {
    const original = request("同じ依頼");
    original.storyBibleContext = {
      entries: [
        {
          id: "entry-1",
          category: "term",
          name: "用語",
          summary: "説明",
          details: "",
          tags: [],
        },
      ],
      characterNotes: [],
      sceneNotes: [],
    };
    original.projectFocus = {
      sceneIds: ["scene-prologue"],
      characterIds: ["character-akari"],
    };
    const recovery = createAiFailureRecovery(original, {
      code: "AI_PROVIDER_UNAVAILABLE",
      message: "接続できません。",
    });
    original.storyBibleContext = undefined;
    original.projectFocus = undefined;
    const retry = createAiRetryRequest(recovery, {
      type: "ollama",
      model: "qwen3",
      endpoint: "http://127.0.0.1:11434",
    });

    expect(retry.storyBibleContext?.entries).toEqual([
      {
        id: "entry-1",
        category: "term",
        name: "用語",
        summary: "説明",
        details: "",
        tags: [],
      },
    ]);
    expect(retry.projectFocus).toEqual({
      sceneIds: ["scene-prologue"],
      characterIds: ["character-akari"],
    });
  });

  it("routes protagonist intent to the protagonist guide", () => {
    const project = createBlankProject("主人公");
    project.characters.push({
      id: "existing-protagonist",
      name: "既存",
      role: "protagonist",
      summary: "",
      traits: [],
      portraits: [],
    });

    expect(
      recommendAiFallbackWorkflow("主人公の性格を考えて", project).workflowId,
    ).toBe("protagonist");
  });

  it("routes opening intent to the opening scene guide", () => {
    const project = createBlankProject("冒頭");
    expect(
      recommendAiFallbackWorkflow("プロローグの冒頭を作りたい", project).workflowId,
    ).toBe("openingScene");
  });

  it("uses the Project recommendation when intent is not supported", () => {
    const project = createBlankProject("おすすめ");
    expect(
      recommendAiFallbackWorkflow("世界観を相談したい", project).workflowId,
    ).toBe("protagonist");

    project.characters.push({
      id: "protagonist",
      name: "一樹",
      role: "protagonist",
      summary: "",
      traits: [],
      portraits: [],
    });
    expect(
      recommendAiFallbackWorkflow("世界観を相談したい", project).workflowId,
    ).toBe("openingScene");
  });

  it("offers the guide home when no fixed workflow remains", () => {
    const failedRequest = request("世界観をもっと深掘りして");
    failedRequest.project.characters.push({
      id: "protagonist",
      name: "一樹",
      role: "protagonist",
      summary: "",
      traits: [],
      portraits: [],
    });
    failedRequest.project.story.scenes.push({
      id: "opening",
      title: "始まり",
      nodes: [{ id: "end", type: "end" }],
    });
    failedRequest.project.story.startSceneId = "opening";
    failedRequest.project.characters.push({
      id: "character-sub",
      name: "さくら",
      role: "supporting",
      summary: "",
      traits: [],
      portraits: [],
    });

    const recovery = createAiFailureRecovery(failedRequest, {
      code: "AI_RESPONSE_INVALID",
      message: "形式が不正です。",
    });

    expect(recovery.plan.workflowId).toBeNull();
    expect(recovery.plan.workflowLabel).toBe("制作ガイドへ切り替える");
    expect(recovery.plan.category).toBe("invalid-response");
    expect(recovery.plan.settingsRecommended).toBe(false);
  });
});
