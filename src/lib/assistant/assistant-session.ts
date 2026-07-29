import { writable, type Readable } from "svelte/store";
import {
  createConversationGreeting,
  trimChatHistory,
} from "../ai/conversation";
import type { AiFailureRecovery } from "../ai/fallback";
import type { AiProposalPreview } from "../ai/proposal";
import {
  createEmptyProjectFocusSelection,
  type ProjectFocusSelection,
} from "../ai/project-focus";
import {
  createEmptyStoryBibleContextSelection,
  type StoryBibleContextSelection,
} from "../ai/story-bible-context";
import type { ChatMessage } from "../ai/types";
import type { GuidedWorkflowSession } from "../guided/workflows";

export type AssistantMode = "guide" | "ai";

export interface PendingAssistantProposal {
  preview: AiProposalPreview;
  messageId: string;
}

export interface AssistantSessionState {
  mode: AssistantMode;
  draft: string;
  messages: ChatMessage[];
  guidedWorkflow: GuidedWorkflowSession | null;
  inlineError: string;
  failureRecovery: AiFailureRecovery | null;
  pendingProposal: PendingAssistantProposal | null;
  aiBusy: boolean;
  chatHistoryBusy: boolean;
  storyBibleContextSelection: StoryBibleContextSelection;
  projectFocusSelection: ProjectFocusSelection;
}

export interface AssistantSessionCoordinator
  extends Readable<AssistantSessionState> {
  setMode: (mode: AssistantMode) => void;
  setDraft: (draft: string) => void;
  setMessages: (messages: readonly ChatMessage[]) => ChatMessage[];
  appendMessages: (messages: readonly ChatMessage[]) => ChatMessage[];
  setGuidedWorkflow: (session: GuidedWorkflowSession | null) => void;
  setInlineError: (message: string) => void;
  setFailureRecovery: (recovery: AiFailureRecovery | null) => void;
  stageProposal: (
    preview: AiProposalPreview,
    message: ChatMessage,
  ) => PendingAssistantProposal;
  settlePendingProposal: (commandLabel: string) => ChatMessage[] | null;
  takePendingProposal: () => PendingAssistantProposal | null;
  setAiBusy: (busy: boolean) => void;
  setChatHistoryBusy: (busy: boolean) => void;
  setStoryBibleContextSelection: (
    selection: StoryBibleContextSelection,
  ) => void;
  setProjectFocusSelection: (selection: ProjectFocusSelection) => void;
  clearTransient: (resetMode?: boolean) => void;
  resetForProject: (projectTitle: string) => ChatMessage[];
  snapshot: () => AssistantSessionState;
  restore: (snapshot: AssistantSessionState) => void;
}

export function createAssistantSessionCoordinator(
  projectTitle?: string,
): AssistantSessionCoordinator {
  const initial = createInitialState(projectTitle);
  const store = writable<AssistantSessionState>(initial);
  let current = initial;

  function publish(next: AssistantSessionState): void {
    current = next;
    store.set(next);
  }

  function setMode(mode: AssistantMode): void {
    publish({ ...current, mode });
  }

  function setDraft(draft: string): void {
    publish({ ...current, draft });
  }

  function setMessages(messages: readonly ChatMessage[]): ChatMessage[] {
    const nextMessages = trimChatHistory(messages);
    publish({ ...current, messages: nextMessages });
    return structuredClone(nextMessages);
  }

  function appendMessages(messages: readonly ChatMessage[]): ChatMessage[] {
    return setMessages([...current.messages, ...messages]);
  }

  function setGuidedWorkflow(
    guidedWorkflow: GuidedWorkflowSession | null,
  ): void {
    publish({
      ...current,
      guidedWorkflow: cloneOrNull(guidedWorkflow),
    });
  }

  function setInlineError(inlineError: string): void {
    publish({ ...current, inlineError });
  }

  function setFailureRecovery(
    failureRecovery: AiFailureRecovery | null,
  ): void {
    publish({
      ...current,
      failureRecovery: cloneOrNull(failureRecovery),
    });
  }

  function stageProposal(
    preview: AiProposalPreview,
    message: ChatMessage,
  ): PendingAssistantProposal {
    const pendingProposal = {
      preview: structuredClone(preview),
      messageId: message.id,
    };
    publish({
      ...current,
      messages: trimChatHistory([...current.messages, message]),
      pendingProposal,
    });
    return structuredClone(pendingProposal);
  }

  function settlePendingProposal(
    commandLabel: string,
  ): ChatMessage[] | null {
    const pending = current.pendingProposal;
    if (!pending) return null;
    const messages = trimChatHistory(
      current.messages.map((message) =>
        message.id === pending.messageId
          ? { ...message, commandLabel }
          : message,
      ),
    );
    publish({ ...current, messages, pendingProposal: null });
    return structuredClone(messages);
  }

  function takePendingProposal(): PendingAssistantProposal | null {
    const pending = current.pendingProposal;
    if (!pending) return null;
    publish({ ...current, pendingProposal: null });
    return structuredClone(pending);
  }

  function setAiBusy(aiBusy: boolean): void {
    publish({ ...current, aiBusy });
  }

  function setChatHistoryBusy(chatHistoryBusy: boolean): void {
    publish({ ...current, chatHistoryBusy });
  }

  function setStoryBibleContextSelection(
    storyBibleContextSelection: StoryBibleContextSelection,
  ): void {
    publish({
      ...current,
      storyBibleContextSelection: structuredClone(
        storyBibleContextSelection,
      ),
    });
  }

  function setProjectFocusSelection(
    projectFocusSelection: ProjectFocusSelection,
  ): void {
    publish({
      ...current,
      projectFocusSelection: structuredClone(projectFocusSelection),
    });
  }

  function clearTransient(resetMode = false): void {
    const hadGuidedWorkflow = current.guidedWorkflow !== null;
    publish({
      ...current,
      pendingProposal: null,
      failureRecovery: null,
      guidedWorkflow: null,
      ...(resetMode
        ? {
            mode: "guide" as const,
            storyBibleContextSelection:
              createEmptyStoryBibleContextSelection(),
            projectFocusSelection: createEmptyProjectFocusSelection(),
          }
        : {}),
      draft: resetMode || hadGuidedWorkflow ? "" : current.draft,
    });
  }

  function resetForProject(projectTitle: string): ChatMessage[] {
    const next = createInitialState(projectTitle);
    publish(next);
    return structuredClone(next.messages);
  }

  function snapshot(): AssistantSessionState {
    return structuredClone(current);
  }

  function restore(snapshot: AssistantSessionState): void {
    publish(cloneState(snapshot));
  }

  return {
    subscribe: store.subscribe,
    setMode,
    setDraft,
    setMessages,
    appendMessages,
    setGuidedWorkflow,
    setInlineError,
    setFailureRecovery,
    stageProposal,
    settlePendingProposal,
    takePendingProposal,
    setAiBusy,
    setChatHistoryBusy,
    setStoryBibleContextSelection,
    setProjectFocusSelection,
    clearTransient,
    resetForProject,
    snapshot,
    restore,
  };
}

function createInitialState(projectTitle?: string): AssistantSessionState {
  return {
    mode: "guide",
    draft: "",
    messages: [createConversationGreeting(projectTitle)],
    guidedWorkflow: null,
    inlineError: "",
    failureRecovery: null,
    pendingProposal: null,
    aiBusy: false,
    chatHistoryBusy: false,
    storyBibleContextSelection: createEmptyStoryBibleContextSelection(),
    projectFocusSelection: createEmptyProjectFocusSelection(),
  };
}

function cloneState(source: AssistantSessionState): AssistantSessionState {
  return {
    ...structuredClone(source),
    messages: trimChatHistory(source.messages),
  };
}

function cloneOrNull<T>(value: T | null): T | null {
  return value === null ? null : structuredClone(value);
}
