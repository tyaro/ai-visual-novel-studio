import {
  buildAiConversationContext,
  createChatMessage,
} from "../ai/conversation";
import {
  createAiFailureRecovery,
  createAiRetryRequest,
  type AiFailureError,
} from "../ai/fallback";
import {
  buildFocusedProject,
  isProjectFocusSelectionEmpty,
} from "../ai/project-focus";
import { previewAiProposal } from "../ai/proposal";
import {
  buildSelectedStoryBibleContext,
  isSelectedStoryBibleContextEmpty,
  selectedStoryBibleContextHasSensitiveFields,
} from "../ai/story-bible-context";
import type {
  AiGateway,
  AiProposal,
  AiProviderConfig,
  ChatMessage,
  GenerateAiProposalRequest,
} from "../ai/types";
import type { StudioStoryBible } from "../bible/types";
import type { Project } from "../domain/types";
import {
  GUIDED_WORKFLOWS,
  advanceGuidedWorkflow,
  recommendGuidedWorkflow,
  startGuidedWorkflow,
  type GuidedWorkflowId,
} from "../guided/workflows";
import type {
  AssistantMode,
  AssistantSessionCoordinator,
} from "./assistant-session";

export interface AssistantLifecycleUpdate {
  historyMessages?: ChatMessage[];
  notificationError?: AiFailureError;
}

export interface AssistantRequestInput {
  project: Project;
  storyBible: StudioStoryBible;
  provider: AiProviderConfig;
}

export interface PreparedAssistantRequest {
  preparationId: number;
  kind: "new" | "retry";
  request: GenerateAiProposalRequest;
  requiresSensitiveConfirmation: boolean;
}

export type PrepareAssistantRequestResult =
  | { status: "ignored" }
  | { status: "invalid"; error: AiFailureError }
  | { status: "ready"; prepared: PreparedAssistantRequest };

export interface BegunAssistantRequest {
  requestId: number;
  generation: number;
  request: GenerateAiProposalRequest;
  historyMessages?: ChatMessage[];
}

export type AssistantAiExecutionResult =
  | { status: "stale" }
  | { status: "pending" }
  | { status: "completed"; historyMessages: ChatMessage[] }
  | { status: "failure"; error: AiFailureError };

export interface ApplyAssistantProposal {
  label: string;
  nextProject: Project;
  notification: string;
}

export interface AssistantLifecycleCoordinator {
  setMode: (mode: AssistantMode) => AssistantLifecycleUpdate;
  beginGuidedWorkflow: (
    workflowId: GuidedWorkflowId,
    project: Project,
    recommendation?: string,
  ) => AssistantLifecycleUpdate;
  beginRecommendedWorkflow: (project: Project) => AssistantLifecycleUpdate;
  submitGuidedAnswer: (project: Project) => AssistantLifecycleUpdate;
  prepareAiRequest: (
    input: AssistantRequestInput,
  ) => PrepareAssistantRequestResult;
  beginAiRequest: (
    prepared: PreparedAssistantRequest,
  ) => BegunAssistantRequest | null;
  executeAiRequest: (
    begun: BegunAssistantRequest,
  ) => Promise<AssistantAiExecutionResult>;
  prepareRetry: (
    provider: AiProviderConfig,
  ) => PreparedAssistantRequest | null;
  continueOffline: (project: Project) => AssistantLifecycleUpdate;
  dismissFailure: () => void;
  prepareProposalApply: () => ApplyAssistantProposal | null;
  confirmProposalApplied: () => AssistantLifecycleUpdate;
  discardProposal: (label?: string) => AssistantLifecycleUpdate;
  invalidate: (resetMode?: boolean) => void;
}

type AssistantAiGateway = Pick<AiGateway, "generateProposal">;
type NormalizeAssistantError = (error: unknown) => AiFailureError;

export function createAssistantLifecycleCoordinator(
  assistant: AssistantSessionCoordinator,
  aiGateway: AssistantAiGateway,
  normalizeError: NormalizeAssistantError = normalizeAssistantError,
): AssistantLifecycleCoordinator {
  let generation = 0;
  let nextPreparationId = 0;
  let latestPreparationId = 0;
  let nextRequestId = 0;
  let activeRequest: { requestId: number; generation: number } | null = null;

  function setMode(mode: AssistantMode): AssistantLifecycleUpdate {
    const current = assistant.snapshot();
    if (current.mode === mode) return {};

    assistant.setMode(mode);
    assistant.setDraft("");
    assistant.setInlineError("");
    if (mode !== "ai" || !current.guidedWorkflow) return {};

    assistant.setGuidedWorkflow(null);
    const historyMessages = assistant.appendMessages([
      createChatMessage(
        "assistant",
        "固定ガイドを中断しました。必要なら制作ガイドから最初から再開できます。",
        "固定ガイド · 中断",
      ),
    ]);
    return { historyMessages };
  }

  function beginGuidedWorkflow(
    workflowId: GuidedWorkflowId,
    project: Project,
    recommendation?: string,
  ): AssistantLifecycleUpdate {
    return startGuide(
      workflowId,
      project,
      recommendation,
      "変更案 · 新しいガイドにより破棄",
    );
  }

  function startGuide(
    workflowId: GuidedWorkflowId,
    project: Project,
    recommendation: string | undefined,
    discardLabel: string,
  ): AssistantLifecycleUpdate {
    const current = assistant.snapshot();
    if (current.aiBusy || current.chatHistoryBusy) return {};

    assistant.setFailureRecovery(null);
    if (current.pendingProposal) {
      assistant.settlePendingProposal(discardLabel);
    }
    const definition = GUIDED_WORKFLOWS.find(
      (workflow) => workflow.id === workflowId,
    );
    if (!definition) return {};

    const guidedWorkflow = startGuidedWorkflow(workflowId, project);
    assistant.setMode("guide");
    assistant.setGuidedWorkflow(guidedWorkflow);
    assistant.setDraft("");
    assistant.setInlineError("");
    const prompt = recommendation
      ? `${recommendation}\n\n${guidedWorkflow.prompt.message}`
      : guidedWorkflow.prompt.message;
    const historyMessages = assistant.appendMessages([
      createChatMessage("user", `固定ガイド「${definition.label}」を開始`),
      createChatMessage(
        "assistant",
        prompt,
        guidedWorkflow.prompt.progressLabel,
      ),
    ]);
    return { historyMessages };
  }

  function beginRecommendedWorkflow(
    project: Project,
  ): AssistantLifecycleUpdate {
    const current = assistant.snapshot();
    if (current.aiBusy || current.chatHistoryBusy) return {};

    assistant.setFailureRecovery(null);
    if (current.pendingProposal) {
      assistant.settlePendingProposal("変更案 · 次作業確認により破棄");
    }
    const recommendation = recommendGuidedWorkflow(project);
    if (recommendation.workflowId) {
      return startGuide(
        recommendation.workflowId,
        project,
        recommendation.message,
        "変更案 · 次作業確認により破棄",
      );
    }

    assistant.setGuidedWorkflow(null);
    assistant.setDraft("");
    assistant.setInlineError("");
    const historyMessages = assistant.appendMessages([
      createChatMessage("user", "おすすめの次作業を確認"),
      createChatMessage(
        "assistant",
        recommendation.message,
        "固定ガイド · Project診断",
      ),
    ]);
    return { historyMessages };
  }

  function submitGuidedAnswer(project: Project): AssistantLifecycleUpdate {
    const current = assistant.snapshot();
    const answer = current.draft.trim();
    if (!answer || !current.guidedWorkflow || current.chatHistoryBusy) {
      return {};
    }

    const result = advanceGuidedWorkflow(
      current.guidedWorkflow.state,
      answer,
      project,
    );
    if (!result.ok) {
      assistant.setInlineError(result.error);
      return {};
    }

    const userHistory = assistant.appendMessages([
      createChatMessage("user", answer),
    ]);
    assistant.setDraft("");
    assistant.setInlineError("");
    if (result.kind === "prompt") {
      assistant.setGuidedWorkflow(result.session);
      const historyMessages = assistant.appendMessages([
        createChatMessage(
          "assistant",
          result.session.prompt.message,
          result.session.prompt.progressLabel,
        ),
      ]);
      return { historyMessages };
    }

    const presentation = presentProposal(
      project,
      result.proposal,
      `${result.proposal.commands.length}件の変更案 · 固定ガイド`,
      "固定ガイド · Projectへの差分なし",
    );
    if (presentation.notificationError) {
      assistant.setInlineError(
        `固定ガイドの変更案を検証できませんでした。${presentation.notificationError.message}`,
      );
      return {
        historyMessages: userHistory,
        notificationError: presentation.notificationError,
      };
    }
    assistant.setGuidedWorkflow(null);
    return {
      ...presentation,
      historyMessages: presentation.historyMessages ?? userHistory,
    };
  }

  function prepareAiRequest(
    input: AssistantRequestInput,
  ): PrepareAssistantRequestResult {
    const current = assistant.snapshot();
    const prompt = current.draft.trim();
    if (
      current.mode !== "ai" ||
      !prompt ||
      current.aiBusy ||
      current.chatHistoryBusy
    ) {
      return { status: "ignored" };
    }

    const contextResult = buildSelectedStoryBibleContext(
      input.storyBible,
      current.storyBibleContextSelection,
    );
    if (!contextResult.ok) {
      const error = { ...contextResult.error };
      assistant.setInlineError(error.message);
      return { status: "invalid", error };
    }
    const focusResult = buildFocusedProject(
      input.project,
      current.projectFocusSelection,
    );
    if (!focusResult.ok) {
      const error = { ...focusResult.error };
      assistant.setInlineError(error.message);
      return { status: "invalid", error };
    }

    const storyBibleContext = isSelectedStoryBibleContextEmpty(
      contextResult.context,
    )
      ? undefined
      : contextResult.context;
    const prepared = prepareRequest("new", {
      provider: structuredClone(input.provider),
      prompt,
      conversation: buildAiConversationContext(current.messages),
      project: structuredClone(input.project),
      storyBibleContext: storyBibleContext
        ? structuredClone(storyBibleContext)
        : undefined,
      projectFocus: isProjectFocusSelectionEmpty(
        current.projectFocusSelection,
      )
        ? undefined
        : structuredClone(current.projectFocusSelection),
    }, Boolean(
      storyBibleContext &&
        selectedStoryBibleContextHasSensitiveFields(storyBibleContext),
    ));
    return { status: "ready", prepared };
  }

  function prepareRequest(
    kind: PreparedAssistantRequest["kind"],
    request: GenerateAiProposalRequest,
    requiresSensitiveConfirmation: boolean,
  ): PreparedAssistantRequest {
    nextPreparationId += 1;
    latestPreparationId = nextPreparationId;
    return {
      preparationId: nextPreparationId,
      kind,
      request: structuredClone(request),
      requiresSensitiveConfirmation,
    };
  }

  function beginAiRequest(
    prepared: PreparedAssistantRequest,
  ): BegunAssistantRequest | null {
    const current = assistant.snapshot();
    if (
      prepared.preparationId !== latestPreparationId ||
      current.aiBusy ||
      current.chatHistoryBusy
    ) {
      return null;
    }
    latestPreparationId = 0;

    let historyMessages: ChatMessage[] | undefined;
    if (prepared.kind === "new") {
      if (current.pendingProposal) {
        assistant.settlePendingProposal(
          "変更案 · 新しい依頼により破棄",
        );
      }
      assistant.setFailureRecovery(null);
      historyMessages = assistant.appendMessages([
        createChatMessage("user", prepared.request.prompt),
      ]);
      assistant.setDraft("");
    }

    assistant.setInlineError("");
    assistant.setAiBusy(true);
    nextRequestId += 1;
    activeRequest = {
      requestId: nextRequestId,
      generation,
    };
    return {
      ...activeRequest,
      request: structuredClone(prepared.request),
      ...(historyMessages ? { historyMessages } : {}),
    };
  }

  async function executeAiRequest(
    begun: BegunAssistantRequest,
  ): Promise<AssistantAiExecutionResult> {
    try {
      const proposal = await aiGateway.generateProposal(
        structuredClone(begun.request),
      );
      if (!isActive(begun)) return { status: "stale" };

      const presentation = presentProposal(
        begun.request.project,
        proposal,
        `${proposal.commands.length}件の変更案 · AI相談`,
        "AI相談 · Projectへの差分なし",
      );
      if (presentation.notificationError) {
        return failActiveRequest(begun, presentation.notificationError);
      }

      assistant.setFailureRecovery(null);
      finishActiveRequest(begun);
      return presentation.historyMessages
        ? {
            status: "completed",
            historyMessages: presentation.historyMessages,
          }
        : { status: "pending" };
    } catch (error) {
      if (!isActive(begun)) return { status: "stale" };
      return failActiveRequest(begun, normalizeError(error));
    }
  }

  function failActiveRequest(
    begun: BegunAssistantRequest,
    error: AiFailureError,
  ): AssistantAiExecutionResult {
    assistant.setFailureRecovery(
      createAiFailureRecovery(begun.request, error),
    );
    finishActiveRequest(begun);
    return { status: "failure", error };
  }

  function finishActiveRequest(begun: BegunAssistantRequest): void {
    if (!isActive(begun)) return;
    activeRequest = null;
    assistant.setAiBusy(false);
  }

  function isActive(begun: BegunAssistantRequest): boolean {
    return (
      activeRequest?.requestId === begun.requestId &&
      activeRequest.generation === begun.generation &&
      begun.generation === generation
    );
  }

  function prepareRetry(
    provider: AiProviderConfig,
  ): PreparedAssistantRequest | null {
    const current = assistant.snapshot();
    if (
      !current.failureRecovery ||
      current.aiBusy ||
      current.chatHistoryBusy
    ) {
      return null;
    }
    return prepareRequest(
      "retry",
      createAiRetryRequest(current.failureRecovery, provider),
      false,
    );
  }

  function continueOffline(project: Project): AssistantLifecycleUpdate {
    const current = assistant.snapshot();
    const recovery = current.failureRecovery;
    if (!recovery || current.aiBusy || current.chatHistoryBusy) return {};

    assistant.setFailureRecovery(null);
    if (recovery.plan.workflowId) {
      return startGuide(
        recovery.plan.workflowId,
        project,
        `AI相談の依頼は履歴に保持されています。${recovery.plan.workflowReason}`,
        "変更案 · 制作ガイド切替により破棄",
      );
    }

    assistant.setMode("guide");
    assistant.setGuidedWorkflow(null);
    assistant.setDraft("");
    assistant.setInlineError("");
    const historyMessages = assistant.appendMessages([
      createChatMessage(
        "assistant",
        `AI相談の依頼は履歴に保持されています。${recovery.plan.workflowReason} 外部AIが利用できるようになったら、AI相談から同じ内容を再度依頼できます。`,
        "AI障害 · 制作ガイドへ切替",
      ),
    ]);
    return { historyMessages };
  }

  function dismissFailure(): void {
    if (assistant.snapshot().aiBusy) return;
    assistant.setFailureRecovery(null);
  }

  function presentProposal(
    project: Project,
    proposal: AiProposal,
    pendingLabel: string,
    emptyLabel: string,
  ): AssistantLifecycleUpdate {
    const result = previewAiProposal(project, proposal);
    if (!result.ok) {
      return {
        notificationError: {
          code: result.error.code,
          message: `${result.commandIndex + 1}件目の変更を検証できません: ${result.error.message}`,
        },
      };
    }
    const assistantMessage = createChatMessage(
      "assistant",
      proposal.summary,
      result.preview.changes.length > 0 ? pendingLabel : emptyLabel,
    );
    if (result.preview.changes.length > 0) {
      assistant.stageProposal(result.preview, assistantMessage);
      return {};
    }
    return {
      historyMessages: assistant.appendMessages([assistantMessage]),
    };
  }

  function prepareProposalApply(): ApplyAssistantProposal | null {
    const pending = assistant.snapshot().pendingProposal;
    if (!pending) return null;

    const guided = pending.preview.proposal.provider === "guided-workflow";
    const appliedCount = pending.preview.proposal.commands.length;
    return {
      label: guided
        ? `固定ガイド変更（${appliedCount}件）`
        : `AI変更（${appliedCount}件）`,
      nextProject: structuredClone(pending.preview.nextProject),
      notification: guided
        ? "固定ガイドの変更案を適用しました。"
        : "AIの変更案を適用しました。",
    };
  }

  function confirmProposalApplied(): AssistantLifecycleUpdate {
    const pending = assistant.snapshot().pendingProposal;
    if (!pending) return {};
    const appliedCount = pending.preview.proposal.commands.length;
    const historyMessages = assistant.settlePendingProposal(
      `${appliedCount}件の変更 · 適用済み`,
    );
    return historyMessages ? { historyMessages } : {};
  }

  function discardProposal(
    label = "変更案 · 破棄済み",
  ): AssistantLifecycleUpdate {
    const historyMessages = assistant.settlePendingProposal(label);
    return historyMessages ? { historyMessages } : {};
  }

  function invalidate(resetMode = false): void {
    generation += 1;
    latestPreparationId = 0;
    activeRequest = null;
    assistant.setAiBusy(false);
    assistant.clearTransient(resetMode);
  }

  return {
    setMode,
    beginGuidedWorkflow,
    beginRecommendedWorkflow,
    submitGuidedAnswer,
    prepareAiRequest,
    beginAiRequest,
    executeAiRequest,
    prepareRetry,
    continueOffline,
    dismissFailure,
    prepareProposalApply,
    confirmProposalApplied,
    discardProposal,
    invalidate,
  };
}

function normalizeAssistantError(error: unknown): AiFailureError {
  if (typeof error === "object" && error !== null) {
    const candidate = error as Partial<AiFailureError>;
    if (
      typeof candidate.code === "string" &&
      typeof candidate.message === "string"
    ) {
      return { code: candidate.code, message: candidate.message };
    }
  }
  if (error instanceof Error) {
    return { code: "UNEXPECTED", message: error.message };
  }
  return { code: "UNEXPECTED", message: String(error) };
}
