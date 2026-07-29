import { describe, expect, it } from "vitest";
import { sampleProject } from "../domain/sample-project";
import { createRuntimeState } from "./engine";
import { BrowserGameRuntimeGateway, getLaunchContext } from "./gateway";

describe("runtime launch gateway", () => {
  it("uses editor mode for the browser development environment", async () => {
    await expect(getLaunchContext()).resolves.toEqual({ mode: "editor" });
  });

  it("manages browser demo progress in multiple slots", async () => {
    const project = structuredClone(sampleProject);
    project.variables = [{
      id: "affection",
      name: "好感度",
      type: "number",
      initialValue: 0,
      description: "",
    }];
    project.story.startSceneId = "scene-start";
    project.story.scenes = [{
      id: "scene-start",
      title: "開始",
      nodes: [
        { id: "node-a", type: "narration", text: "一行目" },
        { id: "node-b", type: "narration", text: "二行目" },
      ],
    }];
    const gateway = new BrowserGameRuntimeGateway(project);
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
      projectId: project.id,
      slot: "quick",
      state,
    });
    await expect(
      gateway.saveProgress({
        projectId: project.id,
        slot: "save-2",
        state: { ...state, nodeIndex: 4 },
      }),
    ).rejects.toThrow("範囲外");

    expect(
      await gateway.loadProgress({
        projectId: project.id,
        slot: "quick",
      }),
    ).toMatchObject({ nodeIndex: 2 });

    project.story.scenes[0].nodes.push(
      { id: "node-c", type: "narration", text: "三行目" },
      { id: "node-d", type: "narration", text: "四行目" },
    );
    await gateway.saveProgress({
      projectId: project.id,
      slot: "save-2",
      state: { ...state, nodeIndex: 4 },
    });
    project.story.scenes[0].nodes.splice(2);

    await expect(
      gateway.loadProgress({
        projectId: project.id,
        slot: "save-2",
      }),
    ).rejects.toThrow("範囲外");
    await expect(
      gateway.listProgress({ projectId: project.id }),
    ).resolves.toEqual([
      expect.objectContaining({ slot: "quick", status: "ready" }),
      expect.objectContaining({ slot: "save-2", status: "invalid" }),
    ]);

    await gateway.deleteProgress({
      projectId: project.id,
      slot: "quick",
    });
    await expect(
      gateway.loadProgress({
        projectId: project.id,
        slot: "quick",
      }),
    ).rejects.toThrow("セーブデータがありません");
  });

  it("round-trips explicit empty portraits and validates Project references", async () => {
    const project = structuredClone(sampleProject);
    const gateway = new BrowserGameRuntimeGateway(project);
    const started = createRuntimeState(project);
    if (!started.ok) throw new Error(started.error.message);
    const state = {
      ...started.value,
      presentation: {
        ...started.value.presentation,
        portraits: [],
      },
    };
    await gateway.saveProgress({
      projectId: project.id,
      slot: "quick",
      state,
    });
    await expect(
      gateway.loadProgress({ projectId: project.id, slot: "quick" }),
    ).resolves.toEqual(state);
    await expect(
      gateway.saveProgress({
        projectId: project.id,
        slot: "save-1",
        state: {
          ...state,
          presentation: {
            ...state.presentation,
            portraits: [{
              characterId: "missing",
              expression: "smile",
              position: "left",
            }],
          },
        },
      }),
    ).rejects.toThrow("立ち絵");
  });
});
