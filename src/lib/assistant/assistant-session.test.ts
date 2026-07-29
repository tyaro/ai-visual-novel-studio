import { get } from "svelte/store";
import { describe, expect, it } from "vitest";
import { createChatMessage } from "../ai/conversation";
import { previewAiProposal } from "../ai/proposal";
import { sampleProject } from "../domain/sample-project";
import { startGuidedWorkflow } from "../guided/workflows";
import { createAssistantSessionCoordinator } from "./assistant-session";

describe("assistant session coordinator", () => {
  it("creates a guide-first session with a Project greeting", () => {
    const coordinator = createAssistantSessionCoordinator("星空の約束");
    const state = get(coordinator);

    expect(state.mode).toBe("guide");
    expect(state.messages).toHaveLength(1);
    expect(state.messages[0].content).toContain("星空の約束");
    expect(state.pendingProposal).toBeNull();
    expect(state.failureRecovery).toBeNull();
  });

  it("updates input and context state through explicit setters", () => {
    const coordinator = createAssistantSessionCoordinator();

    coordinator.setMode("ai");
    coordinator.setDraft("次のシーンを考えて");
    coordinator.setProjectFocusSelection({
      sceneIds: [sampleProject.story.scenes[0].id],
      characterIds: [],
    });
    coordinator.setStoryBibleContextSelection({
      entryIds: ["entry-world"],
      characterIds: [],
      sceneIds: [],
    });

    expect(get(coordinator)).toMatchObject({
      mode: "ai",
      draft: "次のシーンを考えて",
      projectFocusSelection: {
        sceneIds: [sampleProject.story.scenes[0].id],
        characterIds: [],
      },
      storyBibleContextSelection: {
        entryIds: ["entry-world"],
      },
    });
  });

  it("trims replaced and appended messages to the history limit", () => {
    const coordinator = createAssistantSessionCoordinator();
    const messages = Array.from({ length: 205 }, (_, index) =>
      createChatMessage(
        index % 2 === 0 ? "assistant" : "user",
        `message ${index}`,
        undefined,
        `2026-07-29T00:${String(index % 60).padStart(2, "0")}:00.000Z`,
      ),
    );

    coordinator.setMessages(messages);
    coordinator.appendMessages([
      createChatMessage("assistant", "last message"),
    ]);

    const state = get(coordinator);
    expect(state.messages).toHaveLength(200);
    expect(state.messages.at(-1)?.content).toBe("last message");
  });

  it("keeps a pending preview and its message id atomic", () => {
    const coordinator = createAssistantSessionCoordinator();
    const preview = proposalPreview();
    const message = createChatMessage("assistant", "変更案です");

    coordinator.stageProposal(preview, message);

    expect(get(coordinator).pendingProposal).toMatchObject({
      messageId: message.id,
      preview: {
        proposal: { summary: "作品名を変更します" },
      },
    });
    expect(get(coordinator).messages.at(-1)?.id).toBe(message.id);
  });

  it("settles the pending message and clears its preview together", () => {
    const coordinator = createAssistantSessionCoordinator();
    const message = createChatMessage("assistant", "変更案です");
    coordinator.stageProposal(proposalPreview(), message);

    const messages = coordinator.settlePendingProposal(
      "1件の変更 · 適用済み",
    );

    expect(messages?.at(-1)?.commandLabel).toBe("1件の変更 · 適用済み");
    expect(get(coordinator).pendingProposal).toBeNull();
  });

  it("takes a pending proposal once for Project application", () => {
    const coordinator = createAssistantSessionCoordinator();
    const message = createChatMessage("assistant", "変更案です");
    coordinator.stageProposal(proposalPreview(), message);

    expect(coordinator.takePendingProposal()?.messageId).toBe(message.id);
    expect(coordinator.takePendingProposal()).toBeNull();
    expect(get(coordinator).pendingProposal).toBeNull();
  });

  it("clears guided transient state without resetting the selected mode", () => {
    const coordinator = createAssistantSessionCoordinator();
    coordinator.setMode("guide");
    coordinator.setDraft("一樹");
    coordinator.setGuidedWorkflow(
      startGuidedWorkflow("protagonist", sampleProject),
    );

    coordinator.clearTransient();

    expect(get(coordinator)).toMatchObject({
      mode: "guide",
      draft: "",
      guidedWorkflow: null,
      pendingProposal: null,
      failureRecovery: null,
    });
  });

  it("resets all transient input and selections for a Project switch", () => {
    const coordinator = createAssistantSessionCoordinator();
    coordinator.setMode("ai");
    coordinator.setDraft("old draft");
    coordinator.setInlineError("old error");
    coordinator.setProjectFocusSelection({
      sceneIds: ["scene-old"],
      characterIds: [],
    });
    coordinator.setStoryBibleContextSelection({
      entryIds: ["entry-old"],
      characterIds: [],
      sceneIds: [],
    });

    const resetMessages = coordinator.resetForProject("新しい作品");

    const state = get(coordinator);
    expect(state.mode).toBe("guide");
    expect(state.draft).toBe("");
    expect(state.inlineError).toBe("");
    expect(state.projectFocusSelection.sceneIds).toEqual([]);
    expect(state.projectFocusSelection.characterIds).toEqual([]);
    expect(state.storyBibleContextSelection.entryIds).toEqual([]);
    expect(state.messages).toHaveLength(1);
    expect(state.messages[0].content).toContain("新しい作品");
    expect(resetMessages).toEqual(state.messages);
  });

  it("restores a snapshot after a failed destructive operation", () => {
    const coordinator = createAssistantSessionCoordinator();
    coordinator.setMode("ai");
    coordinator.setDraft("保持する入力");
    coordinator.appendMessages([createChatMessage("user", "保持する会話")]);
    const snapshot = coordinator.snapshot();

    coordinator.resetForProject("一時状態");
    coordinator.restore(snapshot);

    expect(get(coordinator)).toEqual(snapshot);
  });
});

function proposalPreview() {
  const result = previewAiProposal(sampleProject, {
    provider: "browser-demo",
    model: "demo",
    summary: "作品名を変更します",
    commands: [
      {
        type: "project.rename",
        payload: { title: "変更後の作品" },
      },
    ],
  });
  if (!result.ok) throw new Error(result.error.message);
  return result.preview;
}
