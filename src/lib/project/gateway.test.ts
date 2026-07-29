import { describe, expect, it } from "vitest";
import { createEmptyStoryBible } from "../bible/story-bible";
import { sampleProject } from "../domain/sample-project";
import { createRuntimeState } from "../runtime/engine";
import {
  assertRuntimeState,
  BrowserProjectGateway,
} from "./gateway";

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

  it("lists, loads, and deletes multiple runtime saves per project", async () => {
    const gateway = new BrowserProjectGateway();
    const created = await gateway.createProject({
      parentPath: "browser://projects",
      title: "Runtimeテスト",
    });
    await gateway.saveProject({
      rootPath: created.rootPath,
      project: {
        ...created.project,
        story: {
          startSceneId: "scene-start",
          scenes: [{
            id: "scene-start",
            title: "開始",
            nodes: [
              { id: "node-1", type: "narration", text: "本文1" },
              { id: "node-2", type: "narration", text: "本文2" },
            ],
          }],
        },
        variables: [
          {
            id: "affection",
            name: "好感度",
            type: "number",
            initialValue: 0,
            description: "",
          },
          {
            id: "promised",
            name: "約束",
            type: "boolean",
            initialValue: false,
            description: "",
          },
        ],
      },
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
      presentation: {},
    };

    const receipt = await gateway.saveRuntimeState({
      rootPath: created.rootPath,
      slot: "quick",
      state,
    });

    expect(receipt.slot).toBe("quick");
    await gateway.saveRuntimeState({
      rootPath: created.rootPath,
      slot: "save-1",
      state: { ...state, nodeIndex: 1 },
    });

    const summaries = await gateway.listRuntimeSaves({
      rootPath: created.rootPath,
    });
    expect(summaries.map((summary) => summary.slot)).toEqual([
      "quick",
      "save-1",
    ]);
    expect(summaries[0]).toMatchObject({
      status: "ready",
      currentSceneId: "scene-start",
      historyCount: 1,
    });
    expect(await gateway.loadRuntimeState({ rootPath: created.rootPath, slot: "quick" })).toEqual(
      state,
    );
    await gateway.deleteRuntimeState({
      rootPath: created.rootPath,
      slot: "quick",
    });
    await expect(
      gateway.loadRuntimeState({
        rootPath: created.rootPath,
        slot: "quick",
      }),
    ).rejects.toMatchObject({ code: "SAVE_NOT_FOUND" });
    expect(
      await gateway.loadRuntimeState({
        rootPath: created.rootPath,
        slot: "save-1",
      }),
    ).toMatchObject({ nodeIndex: 1 });
  });

  it("marks a version 1 Runtime Save invalid without affecting another slot", async () => {
    const gateway = new BrowserProjectGateway();
    const created = await gateway.createProject({
      parentPath: "browser://projects",
      title: "Runtime versionテスト",
    });
    await gateway.saveProject({
      rootPath: created.rootPath,
      project: {
        ...created.project,
        story: {
          startSceneId: "scene-start",
          scenes: [{
            id: "scene-start",
            title: "開始",
            nodes: [],
          }],
        },
      },
    });
    const state = {
      currentSceneId: "scene-start",
      nodeIndex: 0,
      variables: {},
      history: [],
      presentation: {},
    };
    await gateway.saveRuntimeState({
      rootPath: created.rootPath,
      slot: "quick",
      state,
    });
    const records = (
      gateway as unknown as { records: Map<string, string> }
    ).records;
    records.set(
      `${created.rootPath}::runtime::save-2`,
      JSON.stringify({
        version: 1,
        savedAt: "2026-07-29T00:00:00.000Z",
        state,
      }),
    );

    expect(await gateway.listRuntimeSaves({ rootPath: created.rootPath }))
      .toMatchObject([
        { slot: "quick", status: "ready" },
        { slot: "save-2", status: "invalid" },
      ]);
    await expect(
      gateway.loadRuntimeState({
        rootPath: created.rootPath,
        slot: "quick",
      }),
    ).resolves.toEqual(state);
    await expect(
      gateway.loadRuntimeState({
        rootPath: created.rootPath,
        slot: "save-2",
      }),
    ).rejects.toMatchObject({ code: "INVALID_RUNTIME_SAVE" });
  });

  it("requires a normalized Runtime presentation state", () => {
    const base = {
      currentSceneId: "scene-start",
      nodeIndex: 0,
      variables: {},
      history: [],
    };
    expect(() => assertRuntimeState(base)).toThrow();
    expect(() =>
      assertRuntimeState({
        ...base,
        presentation: { backgroundAssetId: "" },
      }),
    ).toThrow();
    expect(
      assertRuntimeState({
        ...base,
        presentation: {
          backgroundAssetId: "background-a",
          bgmAssetId: "bgm-a",
        },
      }),
    ).toMatchObject({
      presentation: {
        backgroundAssetId: "background-a",
        bgmAssetId: "bgm-a",
      },
    });
    expect(
      assertRuntimeState({
        ...base,
        presentation: { portraits: [] },
      }).presentation.portraits,
    ).toEqual([]);
    for (const portraits of [
      [
        {
          characterId: "character-akari",
          expression: "smile",
          position: "center",
          extra: true,
        },
      ],
      [
        {
          characterId: "character-akari",
          expression: "smile",
          position: "center",
        },
        {
          characterId: "character-akari",
          expression: "smile",
          position: "left",
        },
      ],
      [
        {
          characterId: "character-akari",
          expression: "smile",
          position: "top",
        },
      ],
    ]) {
      expect(() =>
        assertRuntimeState({
          ...base,
          presentation: { portraits },
        }),
      ).toThrow();
    }
  });

  it("round-trips explicit empty portraits in Runtime Save version 2", async () => {
    const gateway = new BrowserProjectGateway();
    const created = await gateway.createProject({
      parentPath: "browser://projects",
      title: "立ち絵Save",
    });
    const saved = await gateway.saveProject({
      rootPath: created.rootPath,
      project: structuredClone(sampleProject),
    });
    const started = createRuntimeState(saved.project);
    if (!started.ok) throw new Error(started.error.message);
    const state = {
      ...started.value,
      presentation: {
        ...started.value.presentation,
        portraits: [],
      },
    };

    await gateway.saveRuntimeState({
      rootPath: created.rootPath,
      slot: "quick",
      state,
    });
    await expect(
      gateway.loadRuntimeState({
        rootPath: created.rootPath,
        slot: "quick",
      }),
    ).resolves.toEqual(state);
  });

  it("rejects a pending Stage state on browser save, list, and load", async () => {
    const gateway = new BrowserProjectGateway();
    const created = await gateway.createProject({
      parentPath: "browser://projects",
      title: "Pending Stage",
    });
    await gateway.saveProject({
      rootPath: created.rootPath,
      project: {
        ...created.project,
        story: {
          startSceneId: "scene-start",
          scenes: [{
            id: "scene-start",
            title: "開始",
            nodes: [
              {
                id: "stage-clear",
                type: "stage",
                action: { type: "background.set", assetId: null },
              },
              { id: "end", type: "end" },
            ],
          }],
        },
      },
    });
    const pending = {
      currentSceneId: "scene-start",
      nodeIndex: 0,
      variables: {},
      history: [],
      presentation: {},
    };
    const completed = { ...pending, nodeIndex: 1 };

    await expect(
      gateway.saveRuntimeState({
        rootPath: created.rootPath,
        slot: "save-2",
        state: pending,
      }),
    ).rejects.toMatchObject({ code: "INVALID_RUNTIME_STATE" });
    await gateway.saveRuntimeState({
      rootPath: created.rootPath,
      slot: "quick",
      state: completed,
    });
    const records = (
      gateway as unknown as { records: Map<string, string> }
    ).records;
    records.set(
      `${created.rootPath}::runtime::save-2`,
      JSON.stringify({
        version: 2,
        savedAt: "2026-07-29T00:00:00.000Z",
        state: pending,
      }),
    );

    expect(await gateway.listRuntimeSaves({ rootPath: created.rootPath }))
      .toMatchObject([
        { slot: "quick", status: "ready" },
        { slot: "save-2", status: "invalid" },
      ]);
    await expect(
      gateway.loadRuntimeState({
        rootPath: created.rootPath,
        slot: "save-2",
      }),
    ).rejects.toMatchObject({ code: "INVALID_RUNTIME_STATE" });
    await expect(
      gateway.loadRuntimeState({
        rootPath: created.rootPath,
        slot: "quick",
      }),
    ).resolves.toEqual(completed);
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

  it("saves an isolated Story Bible and returns an empty one for a new Project", async () => {
    const gateway = new BrowserProjectGateway();
    const first = await gateway.createProject({
      parentPath: "browser://projects",
      title: "設定資料A",
    });
    const second = await gateway.createProject({
      parentPath: "browser://projects",
      title: "設定資料B",
    });
    const empty = await gateway.loadStoryBible(
      { rootPath: first.rootPath, projectId: first.project.id },
      first.project,
    );
    expect(empty.entries).toEqual([]);

    const bible = createEmptyStoryBible(first.project.id, "2026-07-27T00:00:00Z");
    bible.entries.push({
      id: "world-rule",
      category: "world",
      name: "星の契約",
      summary: "世界のルール",
      details: "",
      tags: ["魔法"],
    });
    await gateway.saveStoryBible(
      {
        rootPath: first.rootPath,
        projectId: first.project.id,
        bible,
      },
      first.project,
    );

    expect(
      (
        await gateway.loadStoryBible(
          { rootPath: first.rootPath, projectId: first.project.id },
          first.project,
        )
      ).entries[0].name,
    ).toBe("星の契約");
    expect(
      (
        await gateway.loadStoryBible(
          { rootPath: second.rootPath, projectId: second.project.id },
          second.project,
        )
      ).entries,
    ).toEqual([]);
  });

  it("rejects Story Bible data for another Project", async () => {
    const gateway = new BrowserProjectGateway();
    const session = await gateway.createProject({
      parentPath: "browser://projects",
      title: "設定資料",
    });
    const bible = createEmptyStoryBible("another-project");

    await expect(
      gateway.saveStoryBible(
        {
          rootPath: session.rootPath,
          projectId: session.project.id,
          bible,
        },
        session.project,
      ),
    ).rejects.toThrow();
  });

  it("reconciles Story Bible notes when Project entities have changed", async () => {
    const gateway = new BrowserProjectGateway();
    const session = await gateway.createProject({
      parentPath: "browser://projects",
      title: "設定資料の整合",
    });
    const character = {
      id: "character-temporary",
      name: "仮の人物",
      role: "supporting" as const,
      summary: "",
      traits: [],
      portraits: [],
    };
    const projectWithCharacter = {
      ...session.project,
      characters: [character],
    };
    await gateway.saveProject({
      rootPath: session.rootPath,
      project: projectWithCharacter,
    });
    const bible = createEmptyStoryBible(session.project.id);
    bible.characterNotes.push({
      characterId: character.id,
      background: "削除前のメモ",
      goal: "",
      secret: "",
      speechStyle: "",
      arc: "",
      relationshipNotes: "",
      tags: [],
    });
    await gateway.saveStoryBible(
      {
        rootPath: session.rootPath,
        projectId: session.project.id,
        bible,
      },
      projectWithCharacter,
    );

    expect(
      (
        await gateway.loadStoryBible(
          { rootPath: session.rootPath, projectId: session.project.id },
          session.project,
        )
      ).characterNotes,
    ).toEqual([]);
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
