import { describe, expect, it } from "vitest";
import { BrowserGameRuntimeGateway, getLaunchContext } from "./gateway";

describe("runtime launch gateway", () => {
  it("uses editor mode for the browser development environment", async () => {
    await expect(getLaunchContext()).resolves.toEqual({ mode: "editor" });
  });

  it("manages browser demo progress in multiple slots", async () => {
    const gateway = new BrowserGameRuntimeGateway();
    const state = {
      currentSceneId: "scene-start",
      nodeIndex: 2,
      variables: { affection: 3 },
      history: [
        {
          sceneId: "scene-start",
          nodeId: "node-1",
          text: "約束を思い出した。",
        },
      ],
      presentation: {},
    };

    await gateway.saveProgress({
      projectId: "game-1",
      slot: "quick",
      state,
    });
    await gateway.saveProgress({
      projectId: "game-1",
      slot: "save-2",
      state: { ...state, nodeIndex: 4 },
    });

    expect(
      (await gateway.listProgress({ projectId: "game-1" })).map(
        (summary) => summary.slot,
      ),
    ).toEqual(["quick", "save-2"]);
    expect(
      await gateway.loadProgress({
        projectId: "game-1",
        slot: "save-2",
      }),
    ).toMatchObject({ nodeIndex: 4 });

    await gateway.deleteProgress({
      projectId: "game-1",
      slot: "quick",
    });
    await expect(
      gateway.loadProgress({
        projectId: "game-1",
        slot: "quick",
      }),
    ).rejects.toThrow("セーブデータがありません");
  });
});
