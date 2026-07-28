import type { Scene, StoryNode } from "./types";

export type SceneTransitionKind = "choice" | "jump" | "branch-true" | "branch-false";

export interface SceneTransition {
  sourceSceneId: string;
  nodeId: string;
  targetSceneId: string;
  kind: SceneTransitionKind;
  label: string;
}

export interface SceneEnding {
  sceneId: string;
  nodeId?: string;
  endingName?: string;
  implicit: boolean;
}

export function executableSceneNodes(scene: Scene): StoryNode[] {
  const terminalIndex = scene.nodes.findIndex(isSceneTerminalNode);
  return terminalIndex < 0
    ? scene.nodes
    : scene.nodes.slice(0, terminalIndex + 1);
}

export function firstSceneTerminal(
  scene: Scene,
): Extract<
  StoryNode,
  { type: "choice" | "jump" | "branch" | "end" }
> | undefined {
  return scene.nodes.find(isSceneTerminalNode);
}

export function sceneTransitions(scene: Scene): SceneTransition[] {
  const terminal = firstSceneTerminal(scene);
  if (terminal?.type === "choice") {
    return terminal.choices.map((choice) => ({
      sourceSceneId: scene.id,
      nodeId: terminal.id,
      targetSceneId: choice.targetSceneId,
      kind: "choice",
      label: choice.label,
    }));
  }
  if (terminal?.type === "jump") {
    return [
      {
        sourceSceneId: scene.id,
        nodeId: terminal.id,
        targetSceneId: terminal.targetSceneId,
        kind: "jump",
        label: "移動",
      },
    ];
  }
  if (terminal?.type === "branch") {
    return [
      {
        sourceSceneId: scene.id,
        nodeId: terminal.id,
        targetSceneId: terminal.trueSceneId,
        kind: "branch-true",
        label: "成立",
      },
      {
        sourceSceneId: scene.id,
        nodeId: terminal.id,
        targetSceneId: terminal.falseSceneId,
        kind: "branch-false",
        label: "不成立",
      },
    ];
  }
  return [];
}

export function sceneEnding(scene: Scene): SceneEnding | null {
  const terminal = firstSceneTerminal(scene);
  if (terminal?.type === "end") {
    return {
      sceneId: scene.id,
      nodeId: terminal.id,
      endingName: terminal.endingName,
      implicit: false,
    };
  }
  if (!terminal) {
    return {
      sceneId: scene.id,
      implicit: true,
    };
  }
  return null;
}

function isSceneTerminalNode(
  node: StoryNode,
): node is Extract<
  StoryNode,
  { type: "choice" | "jump" | "branch" | "end" }
> {
  return (
    node.type === "choice" ||
    node.type === "jump" ||
    node.type === "branch" ||
    node.type === "end"
  );
}
