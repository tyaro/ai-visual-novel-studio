import {
  createConversationGreeting,
  trimChatHistory,
} from "../ai/conversation";
import type { ChatMessage } from "../ai/types";
import type { ProjectGateway, ProjectSession } from "../project/types";

export interface ChatHistoryTarget {
  rootPath: string;
  projectId: string;
  projectTitle: string;
}

export type ChatHistoryOperationResult =
  | { ok: true }
  | { ok: false; error: unknown };

export interface ChatHistoryLoadResult {
  target: ChatHistoryTarget;
  messages: ChatMessage[];
  loadError?: unknown;
  seedSaveError?: unknown;
}

export interface ChatHistoryCoordinator {
  load: (target: ChatHistoryTarget) => Promise<ChatHistoryLoadResult>;
  queueSave: (
    target: ChatHistoryTarget,
    messages: readonly ChatMessage[],
  ) => Promise<ChatHistoryOperationResult>;
  flush: () => Promise<void>;
  reset: (
    target: ChatHistoryTarget,
    messages: readonly ChatMessage[],
  ) => Promise<ChatHistoryOperationResult>;
}

type ChatHistoryGateway = Pick<
  ProjectGateway,
  "loadChatHistory" | "saveChatHistory" | "clearChatHistory"
>;

export function createChatHistoryCoordinator(
  gateway: ChatHistoryGateway,
): ChatHistoryCoordinator {
  let operationChain: Promise<void> = Promise.resolve();

  function enqueue(
    operation: () => Promise<void>,
  ): Promise<ChatHistoryOperationResult> {
    const result = operationChain.then(async () => {
      try {
        await operation();
        return { ok: true } as const;
      } catch (error) {
        return { ok: false, error } as const;
      }
    });
    operationChain = result.then(() => undefined);
    return result;
  }

  function queueSave(
    target: ChatHistoryTarget,
    messages: readonly ChatMessage[],
  ): Promise<ChatHistoryOperationResult> {
    const request = {
      ...historyRequest(target),
      messages: trimChatHistory(messages),
    };
    return enqueue(() => gateway.saveChatHistory(request));
  }

  async function flush(): Promise<void> {
    await operationChain;
  }

  async function load(
    target: ChatHistoryTarget,
  ): Promise<ChatHistoryLoadResult> {
    const frozenTarget = cloneTarget(target);
    const greeting = createConversationGreeting(frozenTarget.projectTitle);

    try {
      const restored = trimChatHistory(
        await gateway.loadChatHistory(historyRequest(frozenTarget)),
      );
      if (restored.length > 0) {
        return {
          target: frozenTarget,
          messages: restored,
        };
      }

      const seedResult = await queueSave(frozenTarget, [greeting]);
      return {
        target: frozenTarget,
        messages: [greeting],
        ...(!seedResult.ok ? { seedSaveError: seedResult.error } : {}),
      };
    } catch (loadError) {
      return {
        target: frozenTarget,
        messages: [greeting],
        loadError,
      };
    }
  }

  function reset(
    target: ChatHistoryTarget,
    messages: readonly ChatMessage[],
  ): Promise<ChatHistoryOperationResult> {
    const request = historyRequest(target);
    const snapshot = trimChatHistory(messages);
    return enqueue(async () => {
      await gateway.clearChatHistory(request);
      await gateway.saveChatHistory({
        ...request,
        messages: snapshot,
      });
    });
  }

  return {
    load,
    queueSave,
    flush,
    reset,
  };
}

export function createChatHistoryTarget(
  session: ProjectSession,
): ChatHistoryTarget {
  return {
    rootPath: session.rootPath,
    projectId: session.project.id,
    projectTitle: session.project.title,
  };
}

export function isChatHistoryTargetActive(
  target: ChatHistoryTarget,
  session: ProjectSession | null,
): boolean {
  return (
    session?.rootPath === target.rootPath &&
    session.project.id === target.projectId
  );
}

function cloneTarget(target: ChatHistoryTarget): ChatHistoryTarget {
  return {
    rootPath: target.rootPath,
    projectId: target.projectId,
    projectTitle: target.projectTitle,
  };
}

function historyRequest(
  target: ChatHistoryTarget,
): Pick<ChatHistoryTarget, "rootPath" | "projectId"> {
  return {
    rootPath: target.rootPath,
    projectId: target.projectId,
  };
}
