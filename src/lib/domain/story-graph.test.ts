import { describe, expect, it } from "vitest";
import type { Scene } from "./types";
import {
  executableSceneNodes,
  firstTerminalTransfer,
  sceneTransitions,
} from "./story-graph";

describe("story graph", () => {
  it("collects choices and both Branch targets through the first transfer", () => {
    const scene: Scene = {
      id: "start",
      title: "開始",
      nodes: [
        {
          id: "choice-before",
          type: "choice",
          choices: [
            { id: "choice-a", label: "寄り道", targetSceneId: "side" },
          ],
        },
        {
          id: "branch-route",
          type: "branch",
          condition: { variableId: "flag", operator: "eq", value: true },
          trueSceneId: "good",
          falseSceneId: "bad",
        },
        { id: "jump-after", type: "jump", targetSceneId: "unreachable" },
      ],
    };

    expect(executableSceneNodes(scene).map((node) => node.id)).toEqual([
      "choice-before",
      "branch-route",
    ]);
    expect(firstTerminalTransfer(scene)?.id).toBe("branch-route");
    expect(sceneTransitions(scene)).toEqual([
      {
        nodeId: "choice-before",
        targetSceneId: "side",
        kind: "choice",
      },
      {
        nodeId: "branch-route",
        targetSceneId: "good",
        kind: "branch-true",
      },
      {
        nodeId: "branch-route",
        targetSceneId: "bad",
        kind: "branch-false",
      },
    ]);
  });
});
