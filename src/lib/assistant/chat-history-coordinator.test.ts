import { describe, expect, it, vi } from "vitest";
import { createChatMessage } from "../ai/conversation";
import type { ChatMessage } from "../ai/types";
import type {
  ProjectGateway,
  ProjectSession,
  SaveChatHistoryRequest,
} from "../project/types";
import {
  createChatHistoryCoordinator,
  createChatHistoryTarget,
  isChatHistoryTargetActive,
  type ChatHistoryTarget,
} from "./chat-history-coordinator";

type ChatHistoryGateway = Pick<
  ProjectGateway,
  "loadChatHistory" | "saveChatHistory" | "clearChatHistory"
>;

const target: ChatHistoryTarget = {
  rootPath: "browser://project-one",
  projectId: "project-one",
  projectTitle: "星空の約束",
};

describe("chat history coordinator", () => {
  it("loads and snapshots stored messages", async () => {
    const stored = [message("assistant", "保存済み")];
    const gateway = createGateway({
      loadChatHistory: vi.fn(async () => stored),
    });
    const coordinator = createChatHistoryCoordinator(gateway);

    const result = await coordinator.load(target);
    stored[0].content = "変更後";

    expect(result).toMatchObject({
      target,
      messages: [{ content: "保存済み" }],
    });
    expect(result.loadError).toBeUndefined();
    expect(gateway.saveChatHistory).not.toHaveBeenCalled();
  });

  it("seeds an empty history with a Project greeting and reports seed failure separately", async () => {
    const seedError = new Error("seed failed");
    const gateway = createGateway({
      saveChatHistory: vi.fn(async () => {
        throw seedError;
      }),
    });
    const coordinator = createChatHistoryCoordinator(gateway);

    const result = await coordinator.load(target);

    expect(result.messages).toHaveLength(1);
    expect(result.messages[0].content).toContain(target.projectTitle);
    expect(result.loadError).toBeUndefined();
    expect(result.seedSaveError).toBe(seedError);
  });

  it("returns a greeting and a distinct error when loading fails", async () => {
    const loadError = new Error("load failed");
    const gateway = createGateway({
      loadChatHistory: vi.fn(async () => {
        throw loadError;
      }),
    });
    const coordinator = createChatHistoryCoordinator(gateway);

    const result = await coordinator.load(target);

    expect(result.messages[0].content).toContain(target.projectTitle);
    expect(result.loadError).toBe(loadError);
    expect(result.seedSaveError).toBeUndefined();
    expect(gateway.saveChatHistory).not.toHaveBeenCalled();
  });

  it("serializes saves in queue order", async () => {
    const firstGate = deferred<void>();
    const calls: string[] = [];
    const gateway = createGateway({
      saveChatHistory: vi.fn(async (request) => {
        calls.push(request.messages[0].content);
        if (calls.length === 1) await firstGate.promise;
      }),
    });
    const coordinator = createChatHistoryCoordinator(gateway);

    const first = coordinator.queueSave(target, [message("user", "first")]);
    const second = coordinator.queueSave(target, [message("user", "second")]);

    await vi.waitFor(() => expect(calls).toEqual(["first"]));
    firstGate.resolve();
    await Promise.all([first, second]);

    expect(calls).toEqual(["first", "second"]);
  });

  it("freezes the save target and trimmed message snapshot when enqueued", async () => {
    const firstGate = deferred<void>();
    const requests: SaveChatHistoryRequest[] = [];
    const gateway = createGateway({
      saveChatHistory: vi.fn(async (request) => {
        requests.push(structuredClone(request));
        if (requests.length === 1) await firstGate.promise;
      }),
    });
    const coordinator = createChatHistoryCoordinator(gateway);
    const mutableTarget = { ...target };
    const mutableMessages = Array.from({ length: 201 }, (_, index) =>
      message("user", `message-${index}`),
    );

    const first = coordinator.queueSave(target, [message("user", "blocker")]);
    const second = coordinator.queueSave(mutableTarget, mutableMessages);
    mutableTarget.rootPath = "browser://changed";
    mutableTarget.projectId = "changed";
    mutableMessages[200].content = "changed";

    await vi.waitFor(() => expect(requests).toHaveLength(1));
    firstGate.resolve();
    await Promise.all([first, second]);

    expect(requests[1]).toMatchObject({
      rootPath: target.rootPath,
      projectId: target.projectId,
    });
    expect(requests[1].messages).toHaveLength(200);
    expect(requests[1].messages[0].content).toBe("message-1");
    expect(requests[1].messages.at(-1)?.content).toBe("message-200");
  });

  it("continues with later saves after an earlier save fails", async () => {
    const calls: string[] = [];
    const firstError = new Error("first failed");
    const gateway = createGateway({
      saveChatHistory: vi.fn(async (request) => {
        calls.push(request.messages[0].content);
        if (calls.length === 1) throw firstError;
      }),
    });
    const coordinator = createChatHistoryCoordinator(gateway);

    const first = coordinator.queueSave(target, [message("user", "first")]);
    const second = coordinator.queueSave(target, [message("user", "second")]);

    await expect(first).resolves.toEqual({ ok: false, error: firstError });
    await expect(second).resolves.toEqual({ ok: true });
    expect(calls).toEqual(["first", "second"]);
  });

  it("runs reset after earlier saves and keeps later saves behind reset", async () => {
    const firstGate = deferred<void>();
    const calls: string[] = [];
    const gateway = createGateway({
      saveChatHistory: vi.fn(async (request) => {
        const content = request.messages[0].content;
        calls.push(`save:${content}:start`);
        if (content === "first") await firstGate.promise;
        calls.push(`save:${content}:end`);
      }),
      clearChatHistory: vi.fn(async () => {
        calls.push("clear");
      }),
    });
    const coordinator = createChatHistoryCoordinator(gateway);

    const first = coordinator.queueSave(target, [message("user", "first")]);
    const reset = coordinator.reset(target, [message("assistant", "greeting")]);
    const later = coordinator.queueSave(target, [message("user", "later")]);

    await vi.waitFor(() =>
      expect(calls).toEqual(["save:first:start"]),
    );
    firstGate.resolve();
    await Promise.all([first, reset, later]);

    expect(calls).toEqual([
      "save:first:start",
      "save:first:end",
      "clear",
      "save:greeting:start",
      "save:greeting:end",
      "save:later:start",
      "save:later:end",
    ]);
  });

  it("reports clear and seed failures without rejecting the operation chain", async () => {
    const clearError = new Error("clear failed");
    const clearGateway = createGateway({
      clearChatHistory: vi.fn(async () => {
        throw clearError;
      }),
    });
    const clearCoordinator = createChatHistoryCoordinator(clearGateway);

    await expect(
      clearCoordinator.reset(target, [message("assistant", "greeting")]),
    ).resolves.toEqual({ ok: false, error: clearError });
    expect(clearGateway.saveChatHistory).not.toHaveBeenCalled();

    const seedError = new Error("seed failed");
    const seedGateway = createGateway({
      saveChatHistory: vi.fn(async () => {
        throw seedError;
      }),
    });
    const seedCoordinator = createChatHistoryCoordinator(seedGateway);

    await expect(
      seedCoordinator.reset(target, [message("assistant", "greeting")]),
    ).resolves.toEqual({ ok: false, error: seedError });
    await expect(
      seedCoordinator.queueSave(target, [message("user", "later")]),
    ).resolves.toEqual({ ok: false, error: seedError });
  });

  it("matches active sessions by both root path and Project ID", () => {
    const session = projectSession(target);
    const snapshot = createChatHistoryTarget(session);

    expect(snapshot).toEqual(target);
    expect(isChatHistoryTargetActive(snapshot, session)).toBe(true);
    expect(
      isChatHistoryTargetActive(snapshot, {
        ...session,
        rootPath: "browser://other-root",
      }),
    ).toBe(false);
    expect(
      isChatHistoryTargetActive(snapshot, {
        ...session,
        project: { ...session.project, id: "other-project" },
      }),
    ).toBe(false);
    expect(isChatHistoryTargetActive(snapshot, null)).toBe(false);
  });
});

function createGateway(
  overrides: Partial<ChatHistoryGateway> = {},
): ChatHistoryGateway {
  return {
    loadChatHistory: vi.fn(async () => []),
    saveChatHistory: vi.fn(async () => undefined),
    clearChatHistory: vi.fn(async () => undefined),
    ...overrides,
  };
}

function message(
  role: ChatMessage["role"],
  content: string,
): ChatMessage {
  return createChatMessage(role, content, undefined, "2026-07-29T00:00:00.000Z");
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

function projectSession(historyTarget: ChatHistoryTarget): ProjectSession {
  return {
    rootPath: historyTarget.rootPath,
    project: {
      id: historyTarget.projectId,
      title: historyTarget.projectTitle,
    },
  } as ProjectSession;
}
