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
});
