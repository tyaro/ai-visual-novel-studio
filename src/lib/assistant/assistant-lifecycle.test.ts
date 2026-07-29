import { get } from "svelte/store";
import { describe, expect, it, vi } from "vitest";
import type { AiGateway, AiProposal } from "../ai/types";
import { createEmptyStoryBible } from "../bible/story-bible";
import { createBlankProject } from "../domain/project";
import type { Project } from "../domain/types";
import {
  createAssistantLifecycleCoordinator,
  type AssistantLifecycleUpdate,
  type PreparedAssistantRequest,
} from "./assistant-lifecycle";
import { createAssistantSessionCoordinator } from "./assistant-session";

type AssistantAiGateway = Pick<AiGateway, "generateProposal">;

describe("assistant lifecycle coordinator", () => {
  it("moves guided mode changes and interruption history into the lifecycle", () => {
    const { assistant, lifecycle, project } = setup();
    lifecycle.beginGuidedWorkflow("protagonist", project);

    const update = lifecycle.setMode("ai");
    const state = get(assistant);

    expect(state.mode).toBe("ai");
    expect(state.guidedWorkflow).toBeNull();
    expect(state.messages.at(-1)).toMatchObject({
      commandLabel: "固定ガイド · 中断",
    });
    expect(update.historyMessages).toEqual(state.messages);
  });

  it("completes a guided workflow without changing Project before Apply", () => {
    const { assistant, lifecycle, project } = setup();
    const original = structuredClone(project);

    lifecycle.beginGuidedWorkflow("protagonist", project);
    let finalUpdate: AssistantLifecycleUpdate | undefined;
    for (const answer of ["一樹", "高校3年生", "誠実、慎重"]) {
      assistant.setDraft(answer);
      finalUpdate = lifecycle.submitGuidedAnswer(project);
    }

    const state = get(assistant);
    expect(project).toEqual(original);
    expect(state.guidedWorkflow).toBeNull();
    expect(state.pendingProposal?.preview.nextProject.characters[0]).toMatchObject({
      name: "一樹",
      role: "protagonist",
    });
    expect(state.messages).toHaveLength(
      (finalUpdate!.historyMessages?.length ?? 0) + 1,
    );
    expect(finalUpdate!.historyMessages?.at(-1)?.content).toBe("誠実、慎重");
    expect(
      finalUpdate!.historyMessages?.some(
        (message) => message.id === state.pendingProposal?.messageId,
      ),
    ).toBe(false);
  });

  it("returns inline guided validation without adding history", () => {
    const { assistant, lifecycle, project } = setup();
    lifecycle.beginGuidedWorkflow("protagonist", project);
    const before = get(assistant).messages;
    assistant.setDraft("名".repeat(81));

    const update = lifecycle.submitGuidedAnswer(project);

    expect(update.historyMessages).toBeUndefined();
    expect(get(assistant).messages).toEqual(before);
    expect(get(assistant).inlineError).toContain("80文字以内");
  });

  it("prepares an isolated AI request without changing state before confirmation", () => {
    const { assistant, lifecycle, project } = setup();
    const bible = createEmptyStoryBible(project.id);
    bible.characterNotes.push({
      characterId: "character-secret",
      background: "幼なじみ",
      goal: "再会する",
      secret: "正体を隠している",
      speechStyle: "丁寧",
      arc: "秘密を明かす",
      relationshipNotes: "",
      tags: [],
    });
    assistant.setMode("ai");
    assistant.setDraft("秘密を踏まえて主人公を考えて");
    assistant.setStoryBibleContextSelection({
      entryIds: [],
      characterIds: ["character-secret"],
      sceneIds: [],
    });
    assistant.appendMessages([]);
    const before = assistant.snapshot();
    const provider = { type: "openai", model: "gpt-5.6-sol" } as const;

    const result = lifecycle.prepareAiRequest({
      project,
      storyBible: bible,
      provider,
    });

    expect(result.status).toBe("ready");
    if (result.status !== "ready") return;
    expect(result.prepared.requiresSensitiveConfirmation).toBe(true);
    expect(assistant.snapshot()).toEqual(before);

    project.title = "変更後";
    bible.characterNotes[0].secret = "変更後";
    assistant.setDraft("変更後");
    expect(result.prepared.request.prompt).toBe(
      "秘密を踏まえて主人公を考えて",
    );
    expect(result.prepared.request.project.title).not.toBe("変更後");
    expect(
      result.prepared.request.storyBibleContext?.characterNotes[0].secret,
    ).toBe("正体を隠している");
  });

  it("reports invalid context before beginning a request", () => {
    const { assistant, lifecycle, project, gateway } = setup();
    assistant.setMode("ai");
    assistant.setDraft("相談");
    assistant.setProjectFocusSelection({
      sceneIds: Array.from({ length: 21 }, (_, index) => `scene-${index}`),
      characterIds: [],
    });

    const result = lifecycle.prepareAiRequest({
      project,
      storyBible: createEmptyStoryBible(project.id),
      provider: { type: "openai", model: "gpt-5.6-sol" },
    });

    expect(result).toMatchObject({
      status: "invalid",
      error: { code: "SELECTION_LIMIT" },
    });
    expect(get(assistant).inlineError).toContain("最大20件");
    expect(gateway.generateProposal).not.toHaveBeenCalled();
  });

  it("adds one user message at begin and completes a zero-diff answer", async () => {
    const gateway = gatewayReturning({
      provider: "browser-demo",
      model: "demo",
      summary: "もう少し詳しく教えてください。",
      commands: [],
    });
    const { assistant, lifecycle, project } = setup(gateway);
    const prepared = prepareNewRequest(assistant, lifecycle, project, "相談");

    const begun = lifecycle.beginAiRequest(prepared);
    expect(begun?.historyMessages?.at(-1)?.content).toBe("相談");
    expect(get(assistant).aiBusy).toBe(true);
    if (!begun) throw new Error("request did not begin");

    const result = await lifecycle.executeAiRequest(begun);

    expect(result.status).toBe("completed");
    expect(get(assistant).aiBusy).toBe(false);
    expect(get(assistant).pendingProposal).toBeNull();
    expect(get(assistant).messages.at(-1)).toMatchObject({
      content: "もう少し詳しく教えてください。",
      commandLabel: "AI相談 · Projectへの差分なし",
    });
  });

  it("keeps a changed proposal unpersisted until Apply is confirmed", async () => {
    const gateway = gatewayReturning(renameProposal("AI変更後"));
    const { assistant, lifecycle, project } = setup(gateway);
    const original = structuredClone(project);
    const prepared = prepareNewRequest(assistant, lifecycle, project, "作品名を変更");
    const begun = lifecycle.beginAiRequest(prepared);
    if (!begun) throw new Error("request did not begin");

    const result = await lifecycle.executeAiRequest(begun);
    const state = get(assistant);

    expect(result).toEqual({ status: "pending" });
    expect(project).toEqual(original);
    expect(state.pendingProposal).not.toBeNull();
    expect(
      begun.historyMessages?.some(
        (message) => message.id === state.pendingProposal?.messageId,
      ),
    ).toBe(false);

    const apply = lifecycle.prepareProposalApply();
    expect(apply).toMatchObject({
      label: "AI変更（1件）",
      nextProject: { title: "AI変更後" },
      notification: "AIの変更案を適用しました。",
    });
    expect(project).toEqual(original);

    const update = lifecycle.confirmProposalApplied();
    expect(get(assistant).pendingProposal).toBeNull();
    expect(update.historyMessages?.at(-1)?.commandLabel).toBe(
      "1件の変更 · 適用済み",
    );
  });

  it("settles a discarded proposal without changing Project", async () => {
    const gateway = gatewayReturning(renameProposal("破棄する名前"));
    const { assistant, lifecycle, project } = setup(gateway);
    const original = structuredClone(project);
    const prepared = prepareNewRequest(assistant, lifecycle, project, "変更");
    const begun = lifecycle.beginAiRequest(prepared);
    if (!begun) throw new Error("request did not begin");
    await lifecycle.executeAiRequest(begun);

    const update = lifecycle.discardProposal();

    expect(project).toEqual(original);
    expect(get(assistant).pendingProposal).toBeNull();
    expect(update.historyMessages?.at(-1)?.commandLabel).toBe(
      "変更案 · 破棄済み",
    );
  });

  it("retains failure recovery and retries without duplicating the user message", async () => {
    const failure = {
      code: "AI_PROVIDER_UNAVAILABLE",
      message: "接続できません。",
    };
    const gateway: AssistantAiGateway = {
      generateProposal: vi
        .fn()
        .mockRejectedValueOnce(failure)
        .mockResolvedValueOnce({
          provider: "browser-demo",
          model: "demo",
          summary: "復旧しました。",
          commands: [],
        }),
    };
    const { assistant, lifecycle, project } = setup(gateway);
    const prepared = prepareNewRequest(
      assistant,
      lifecycle,
      project,
      "主人公を考えて",
    );
    const begun = lifecycle.beginAiRequest(prepared);
    if (!begun) throw new Error("request did not begin");

    await expect(lifecycle.executeAiRequest(begun)).resolves.toEqual({
      status: "failure",
      error: failure,
    });
    expect(get(assistant).failureRecovery?.request.prompt).toBe(
      "主人公を考えて",
    );
    expect(userMessages(assistant, "主人公を考えて")).toHaveLength(1);

    const retry = lifecycle.prepareRetry({
      type: "ollama",
      model: "qwen3",
      endpoint: "http://127.0.0.1:11434",
    });
    expect(retry?.request.provider.type).toBe("ollama");
    if (!retry) throw new Error("retry not prepared");
    const retryBegun = lifecycle.beginAiRequest(retry);
    expect(retryBegun?.historyMessages).toBeUndefined();
    if (!retryBegun) throw new Error("retry did not begin");

    await expect(lifecycle.executeAiRequest(retryBegun)).resolves.toMatchObject({
      status: "completed",
    });
    expect(userMessages(assistant, "主人公を考えて")).toHaveLength(1);
    expect(get(assistant).failureRecovery).toBeNull();
  });

  it("continues a failed request with an offline guided workflow", async () => {
    const gateway: AssistantAiGateway = {
      generateProposal: vi.fn(async () => {
        throw {
          code: "AI_PROVIDER_UNAVAILABLE",
          message: "接続できません。",
        };
      }),
    };
    const { assistant, lifecycle, project } = setup(gateway);
    const prepared = prepareNewRequest(
      assistant,
      lifecycle,
      project,
      "主人公を作って",
    );
    const begun = lifecycle.beginAiRequest(prepared);
    if (!begun) throw new Error("request did not begin");
    await lifecycle.executeAiRequest(begun);

    const update = lifecycle.continueOffline(project);

    expect(get(assistant)).toMatchObject({
      mode: "guide",
      failureRecovery: null,
      guidedWorkflow: { state: { id: "protagonist" } },
    });
    expect(update.historyMessages?.at(-1)?.content).toContain(
      "AI相談の依頼は履歴に保持されています。",
    );
  });

  it("discards stale AI completion after lifecycle invalidation", async () => {
    const pending = deferred<AiProposal>();
    const gateway: AssistantAiGateway = {
      generateProposal: vi.fn(() => pending.promise),
    };
    const { assistant, lifecycle, project } = setup(gateway);
    const prepared = prepareNewRequest(assistant, lifecycle, project, "変更");
    const begun = lifecycle.beginAiRequest(prepared);
    if (!begun) throw new Error("request did not begin");
    const execution = lifecycle.executeAiRequest(begun);

    lifecycle.invalidate(true);
    pending.resolve(renameProposal("古い応答"));

    await expect(execution).resolves.toEqual({ status: "stale" });
    expect(get(assistant)).toMatchObject({
      mode: "guide",
      aiBusy: false,
      pendingProposal: null,
      failureRecovery: null,
    });
    expect(get(assistant).messages.some((message) =>
      message.content.includes("古い応答"),
    )).toBe(false);
  });

  it("prevents reused preparations and busy multi-send", () => {
    const { assistant, lifecycle, project } = setup();
    const prepared = prepareNewRequest(assistant, lifecycle, project, "最初");

    expect(lifecycle.beginAiRequest(prepared)).not.toBeNull();
    expect(lifecycle.beginAiRequest(prepared)).toBeNull();

    assistant.setDraft("二回目");
    expect(
      lifecycle.prepareAiRequest({
        project,
        storyBible: createEmptyStoryBible(project.id),
        provider: { type: "openai", model: "gpt-5.6-sol" },
      }),
    ).toEqual({ status: "ignored" });
    expect(
      lifecycle.prepareRetry({ type: "openai", model: "gpt-5.6-sol" }),
    ).toBeNull();
  });

  it("converts an invalid proposal into recoverable failure without Project changes", async () => {
    const invalidProposal = {
      provider: "browser-demo",
      model: "demo",
      summary: "不正な変更",
      commands: [
        {
          type: "project.rename",
          payload: { title: "" },
        },
      ],
    } as AiProposal;
    const gateway = gatewayReturning(invalidProposal);
    const { assistant, lifecycle, project } = setup(gateway);
    const original = structuredClone(project);
    const prepared = prepareNewRequest(assistant, lifecycle, project, "変更");
    const begun = lifecycle.beginAiRequest(prepared);
    if (!begun) throw new Error("request did not begin");

    const result = await lifecycle.executeAiRequest(begun);

    expect(result).toMatchObject({
      status: "failure",
      error: { code: "INVALID_VALUE" },
    });
    expect(project).toEqual(original);
    expect(get(assistant).failureRecovery).not.toBeNull();
    expect(get(assistant).pendingProposal).toBeNull();
  });
});

function setup(gateway = gatewayReturning({
  provider: "browser-demo",
  model: "demo",
  summary: "差分なし",
  commands: [],
} as AiProposal)): {
  assistant: ReturnType<typeof createAssistantSessionCoordinator>;
  lifecycle: ReturnType<typeof createAssistantLifecycleCoordinator>;
  project: Project;
  gateway: AssistantAiGateway;
} {
  const project = createBlankProject(
    "ライフサイクル検証",
    "2026-07-29T00:00:00.000Z",
  );
  const assistant = createAssistantSessionCoordinator(project.title);
  const lifecycle = createAssistantLifecycleCoordinator(assistant, gateway);
  return { assistant, lifecycle, project, gateway };
}

function prepareNewRequest(
  assistant: ReturnType<typeof createAssistantSessionCoordinator>,
  lifecycle: ReturnType<typeof createAssistantLifecycleCoordinator>,
  project: Project,
  prompt: string,
): PreparedAssistantRequest {
  assistant.setMode("ai");
  assistant.setDraft(prompt);
  const result = lifecycle.prepareAiRequest({
    project,
    storyBible: createEmptyStoryBible(project.id),
    provider: { type: "openai", model: "gpt-5.6-sol" },
  });
  if (result.status !== "ready") {
    throw new Error(`request preparation failed: ${result.status}`);
  }
  return result.prepared;
}

function gatewayReturning(proposal: AiProposal): AssistantAiGateway {
  return {
    generateProposal: vi.fn(async () => structuredClone(proposal)),
  };
}

function renameProposal(title: string): AiProposal {
  return {
    provider: "browser-demo",
    model: "demo",
    summary: `作品名を「${title}」へ変更します。`,
    commands: [
      {
        type: "project.rename",
        payload: { title },
      },
    ],
  };
}

function userMessages(
  assistant: ReturnType<typeof createAssistantSessionCoordinator>,
  content: string,
) {
  return get(assistant).messages.filter(
    (message) => message.role === "user" && message.content === content,
  );
}

function deferred<T>(): {
  promise: Promise<T>;
  resolve: (value: T) => void;
} {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((nextResolve) => {
    resolve = nextResolve;
  });
  return { promise, resolve };
}
