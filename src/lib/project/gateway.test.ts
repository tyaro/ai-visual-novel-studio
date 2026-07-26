import { describe, expect, it } from "vitest";
import { BrowserProjectGateway } from "./gateway";

describe("BrowserProjectGateway", () => {
  it("creates, autosaves, recovers, and saves a project", async () => {
    const gateway = new BrowserProjectGateway();
    const created = await gateway.createProject({
      parentPath: "browser://projects",
      title: "M1テスト",
    });
    const changed = {
      ...created.project,
      description: "未保存の変更",
      updatedAt: "2099-01-01T00:00:00.000Z",
    };
    await gateway.autosaveProject({ rootPath: created.rootPath, project: changed });

    const reopened = await gateway.openProject("browser://last");
    expect(reopened.recovery).toBeDefined();
    expect((await gateway.recoverProject(created.rootPath)).description).toBe("未保存の変更");

    const saved = await gateway.saveProject({ rootPath: created.rootPath, project: changed });
    expect(saved.project.description).toBe("未保存の変更");
    expect((await gateway.openProject("browser://last")).recovery).toBeUndefined();
  });

  it("saves and loads runtime state per project", async () => {
    const gateway = new BrowserProjectGateway();
    const created = await gateway.createProject({
      parentPath: "browser://projects",
      title: "Runtimeテスト",
    });
    const state = {
      currentSceneId: "scene-start",
      nodeIndex: 2,
      variables: { affection: 3, promised: true },
      history: [
        {
          sceneId: "scene-start",
          nodeId: "node-1",
          text: "約束を思い出した。",
        },
      ],
    };

    const receipt = await gateway.saveRuntimeState({
      rootPath: created.rootPath,
      slot: "quick",
      state,
    });

    expect(receipt.slot).toBe("quick");
    expect(await gateway.loadRuntimeState({ rootPath: created.rootPath, slot: "quick" })).toEqual(
      state,
    );
  });

  it("saves, loads, and clears chat history per project", async () => {
    const gateway = new BrowserProjectGateway();
    const created = await gateway.createProject({
      parentPath: "browser://projects",
      title: "会話テスト",
    });
    const messages = [
      {
        id: "message-1",
        role: "assistant" as const,
        content: "主人公について教えてください。",
        createdAt: "2026-01-01T00:00:00Z",
      },
      {
        id: "message-2",
        role: "user" as const,
        content: "内気な高校生です。",
        createdAt: "2026-01-01T00:01:00Z",
      },
    ];

    await gateway.saveChatHistory({
      rootPath: created.rootPath,
      projectId: created.project.id,
      messages,
    });
    expect(
      await gateway.loadChatHistory({
        rootPath: created.rootPath,
        projectId: created.project.id,
      }),
    ).toEqual(messages);

    await gateway.clearChatHistory({
      rootPath: created.rootPath,
      projectId: created.project.id,
    });
    expect(
      await gateway.loadChatHistory({
        rootPath: created.rootPath,
        projectId: created.project.id,
      }),
    ).toEqual([]);
  });

  it("rejects invalid or oversized browser chat history", async () => {
    const gateway = new BrowserProjectGateway();
    const created = await gateway.createProject({
      parentPath: "browser://projects",
      title: "会話上限テスト",
    });
    const request = {
      rootPath: created.rootPath,
      projectId: created.project.id,
    };

    await expect(
      gateway.saveChatHistory({
        ...request,
        messages: [
          {
            id: "duplicate",
            role: "user",
            content: "first",
            createdAt: "2026-01-01T00:00:00Z",
          },
          {
            id: "duplicate",
            role: "assistant",
            content: "second",
            createdAt: "2026-01-01T00:01:00Z",
          },
        ],
      }),
    ).rejects.toMatchObject({ code: "INVALID_CHAT_HISTORY" });

    await expect(
      gateway.saveChatHistory({
        ...request,
        messages: [
          {
            id: "bad-date",
            role: "assistant",
            content: "invalid timestamp",
            createdAt: "2026-01-01",
          },
        ],
      }),
    ).rejects.toMatchObject({ code: "INVALID_CHAT_HISTORY" });

    await expect(
      gateway.saveChatHistory({
        ...request,
        messages: Array.from({ length: 70 }, (_, index) => ({
          id: `message-${index}`,
          role: "user" as const,
          content: "あ".repeat(3_000),
          createdAt: "2026-01-01T00:00:00Z",
        })),
      }),
    ).rejects.toMatchObject({ code: "INVALID_CHAT_HISTORY" });
  });

  it("keeps Windows packaging behind the native gateway boundary", async () => {
    const gateway = new BrowserProjectGateway();

    await expect(
      gateway.buildWindowsGame({
        rootPath: "browser://projects/sample",
        outputParent: "browser://output",
      }),
    ).rejects.toMatchObject({ code: "TAURI_REQUIRED" });
  });
});
