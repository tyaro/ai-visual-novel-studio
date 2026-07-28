import type { Project } from "./types";
import {
  sceneEnding,
  sceneTransitions,
  type SceneEnding,
  type SceneTransition,
} from "./story-graph";

export const DEFAULT_BRANCH_PATH_LIMIT = 1_000;

export interface BranchSceneSummary {
  sceneId: string;
  title: string;
  isStart: boolean;
  reachable: boolean;
  ending: SceneEnding | null;
  transitions: SceneTransition[];
}

export interface EndingRoute extends SceneEnding {
  sceneTitle: string;
  reachable: boolean;
  representativePath: string[];
}

export interface BranchCycle {
  id: string;
  sceneIds: string[];
}

export interface BranchAnalysis {
  scenes: BranchSceneSummary[];
  transitions: SceneTransition[];
  endings: EndingRoute[];
  cycles: BranchCycle[];
  exploredSceneCount: number;
  pathLimitReached: boolean;
}

export interface BranchAnalysisOptions {
  maxExploredScenes?: number;
}

export function analyzeBranching(
  project: Project,
  options: BranchAnalysisOptions = {},
): BranchAnalysis {
  const maxExploredScenes = normalizeLimit(options.maxExploredScenes);
  const sceneById = new Map(
    project.story.scenes.map((scene) => [scene.id, scene]),
  );
  const transitions = project.story.scenes.flatMap(sceneTransitions);
  const transitionsByScene = new Map<string, SceneTransition[]>();
  for (const transition of transitions) {
    transitionsByScene.set(transition.sourceSceneId, [
      ...(transitionsByScene.get(transition.sourceSceneId) ?? []),
      transition,
    ]);
  }

  const paths = new Map<string, string[]>();
  const pending: string[] = [];
  let exploredSceneCount = 0;
  let pathLimitReached = false;
  const startSceneId = project.story.startSceneId;
  if (startSceneId && sceneById.has(startSceneId)) {
    paths.set(startSceneId, [startSceneId]);
    pending.push(startSceneId);
  }

  while (pending.length > 0) {
    if (exploredSceneCount >= maxExploredScenes) {
      pathLimitReached = true;
      break;
    }
    const sceneId = pending.shift()!;
    exploredSceneCount += 1;
    const path = paths.get(sceneId) ?? [sceneId];
    for (const transition of transitionsByScene.get(sceneId) ?? []) {
      if (
        !sceneById.has(transition.targetSceneId) ||
        paths.has(transition.targetSceneId)
      ) {
        continue;
      }
      if (paths.size >= maxExploredScenes) {
        pathLimitReached = true;
        continue;
      }
      paths.set(transition.targetSceneId, [
        ...path,
        transition.targetSceneId,
      ]);
      pending.push(transition.targetSceneId);
    }
  }

  const scenes = project.story.scenes.map((scene): BranchSceneSummary => ({
    sceneId: scene.id,
    title: scene.title,
    isStart: scene.id === startSceneId,
    reachable: paths.has(scene.id),
    ending: sceneEnding(scene),
    transitions: transitionsByScene.get(scene.id) ?? [],
  }));
  const endings = scenes
    .filter(
      (scene): scene is BranchSceneSummary & { ending: SceneEnding } =>
        scene.ending !== null,
    )
    .map(
      (scene): EndingRoute => ({
        ...scene.ending,
        sceneTitle: scene.title,
        reachable: scene.reachable,
        representativePath: paths.get(scene.sceneId) ?? [],
      }),
    )
    .sort(
      (left, right) =>
        Number(right.reachable) - Number(left.reachable) ||
        left.sceneTitle.localeCompare(right.sceneTitle),
    );

  return {
    scenes,
    transitions,
    endings,
    cycles: findCycles(project, transitionsByScene),
    exploredSceneCount,
    pathLimitReached,
  };
}

function normalizeLimit(value: number | undefined): number {
  return Number.isInteger(value) && (value ?? 0) > 0
    ? value!
    : DEFAULT_BRANCH_PATH_LIMIT;
}

function findCycles(
  project: Project,
  transitionsByScene: Map<string, SceneTransition[]>,
): BranchCycle[] {
  const sceneOrder = new Map(
    project.story.scenes.map((scene, index) => [scene.id, index]),
  );
  const sceneIds = new Set(sceneOrder.keys());
  const indexes = new Map<string, number>();
  const lowLinks = new Map<string, number>();
  const stack: string[] = [];
  const onStack = new Set<string>();
  const components: string[][] = [];
  let nextIndex = 0;

  function connect(sceneId: string): void {
    indexes.set(sceneId, nextIndex);
    lowLinks.set(sceneId, nextIndex);
    nextIndex += 1;
    stack.push(sceneId);
    onStack.add(sceneId);

    for (const transition of transitionsByScene.get(sceneId) ?? []) {
      const target = transition.targetSceneId;
      if (!sceneIds.has(target)) continue;
      if (!indexes.has(target)) {
        connect(target);
        lowLinks.set(
          sceneId,
          Math.min(lowLinks.get(sceneId)!, lowLinks.get(target)!),
        );
      } else if (onStack.has(target)) {
        lowLinks.set(
          sceneId,
          Math.min(lowLinks.get(sceneId)!, indexes.get(target)!),
        );
      }
    }

    if (lowLinks.get(sceneId) !== indexes.get(sceneId)) return;
    const component: string[] = [];
    while (stack.length > 0) {
      const member = stack.pop()!;
      onStack.delete(member);
      component.push(member);
      if (member === sceneId) break;
    }
    components.push(component);
  }

  for (const scene of project.story.scenes) {
    if (!indexes.has(scene.id)) connect(scene.id);
  }

  return components
    .filter((component) => {
      if (component.length > 1) return true;
      const sceneId = component[0];
      return (transitionsByScene.get(sceneId) ?? []).some(
        (transition) => transition.targetSceneId === sceneId,
      );
    })
    .map((component) => {
      const sceneIdsInOrder = [...component].sort(
        (left, right) => sceneOrder.get(left)! - sceneOrder.get(right)!,
      );
      return {
        id: `cycle:${sceneIdsInOrder.join(",")}`,
        sceneIds: sceneIdsInOrder,
      };
    })
    .sort(
      (left, right) =>
        sceneOrder.get(left.sceneIds[0])! -
        sceneOrder.get(right.sceneIds[0])!,
    );
}
