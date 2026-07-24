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
