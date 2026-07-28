import type { Scene, StoryNode } from "./types";

export type SceneTransitionKind = "choice" | "jump" | "branch-true" | "branch-false";

export interface SceneTransition {
  nodeId: string;
  targetSceneId: string;
  kind: SceneTransitionKind;
}

export function executableSceneNodes(scene: Scene): StoryNode[] {
  const transferIndex = scene.nodes.findIndex(isTerminalTransferNode);
  return transferIndex < 0
    ? scene.nodes
    : scene.nodes.slice(0, transferIndex + 1);
}

export function firstTerminalTransfer(
  scene: Scene,
): Extract<StoryNode, { type: "jump" | "branch" }> | undefined {
  return scene.nodes.find(isTerminalTransferNode);
}

export function sceneTransitions(scene: Scene): SceneTransition[] {
  return executableSceneNodes(scene).flatMap(
    (node): SceneTransition[] => {
      if (node.type === "choice") {
        return node.choices.map((choice) => ({
          nodeId: node.id,
          targetSceneId: choice.targetSceneId,
          kind: "choice" as const,
        }));
      }
      if (node.type === "jump") {
        return [
          {
            nodeId: node.id,
            targetSceneId: node.targetSceneId,
            kind: "jump" as const,
          },
        ];
      }
      if (node.type === "branch") {
        return [
          {
            nodeId: node.id,
            targetSceneId: node.trueSceneId,
            kind: "branch-true" as const,
          },
          {
            nodeId: node.id,
            targetSceneId: node.falseSceneId,
            kind: "branch-false" as const,
          },
        ];
      }
      return [];
    },
  );
}

function isTerminalTransferNode(
  node: StoryNode,
): node is Extract<StoryNode, { type: "jump" | "branch" }> {
  return node.type === "jump" || node.type === "branch";
}
