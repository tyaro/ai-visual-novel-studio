import { describe, expect, it } from "vitest";
import type { Scene } from "./types";
import {
  executableSceneNodes,
  firstSceneTerminal,
  sceneEnding,
  sceneTransitions,
} from "./story-graph";

describe("story graph", () => {
  it("stops at the first Choice just like Runtime", () => {
    const scene: Scene = {
      id: "start",
      title: "開始",
      nodes: [
        {
          id: "choice-route",
          type: "choice",
          choices: [
            { id: "choice-a", label: "寄り道", targetSceneId: "side" },
          ],
        },
        {
          id: "branch-after",
          type: "branch",
          condition: { variableId: "flag", operator: "eq", value: true },
          trueSceneId: "good",
          falseSceneId: "bad",
        },
      ],
    };

    expect(executableSceneNodes(scene).map((node) => node.id)).toEqual([
      "choice-route",
    ]);
    expect(firstSceneTerminal(scene)?.id).toBe("choice-route");
    expect(sceneTransitions(scene)).toEqual([
      {
        sourceSceneId: "start",
        nodeId: "choice-route",
        targetSceneId: "side",
        kind: "choice",
        label: "寄り道",
      },
    ]);
    expect(sceneEnding(scene)).toBeNull();
  });

  it("collects both Branch targets with readable labels", () => {
    const scene: Scene = {
      id: "start",
      title: "開始",
      nodes: [
        {
          id: "branch-route",
          type: "branch",
          condition: { variableId: "flag", operator: "eq", value: true },
          trueSceneId: "good",
          falseSceneId: "bad",
        },
      ],
    };

    expect(sceneTransitions(scene)).toEqual([
      {
        sourceSceneId: "start",
        nodeId: "branch-route",
        targetSceneId: "good",
        kind: "branch-true",
        label: "成立",
      },
      {
        sourceSceneId: "start",
        nodeId: "branch-route",
        targetSceneId: "bad",
        kind: "branch-false",
        label: "不成立",
      },
    ]);
  });

  it("distinguishes explicit and implicit endings", () => {
    const explicit: Scene = {
      id: "explicit",
      title: "明示",
      nodes: [
        { id: "end", type: "end", endingName: "約束END" },
        { id: "after", type: "narration", text: "到達不能" },
      ],
    };
    const implicit: Scene = {
      id: "implicit",
      title: "暗黙",
      nodes: [{ id: "text", type: "narration", text: "おわり" }],
    };

    expect(sceneEnding(explicit)).toEqual({
      sceneId: "explicit",
      nodeId: "end",
      endingName: "約束END",
      implicit: false,
    });
    expect(executableSceneNodes(explicit).map((node) => node.id)).toEqual([
      "end",
    ]);
    expect(sceneEnding(implicit)).toEqual({
      sceneId: "implicit",
      implicit: true,
    });
  });
});
