import type { Project, Scene } from "./types";

export type InspectionSeverity = "error" | "warning" | "info";
export type InspectionCategory = "story" | "consistency" | "asset" | "variable";

export interface ProjectFinding {
  id: string;
  severity: InspectionSeverity;
  category: InspectionCategory;
  target: string;
  message: string;
}

export function inspectProject(project: Project): ProjectFinding[] {
  const findings: ProjectFinding[] = [];
  inspectStartAndReachability(project, findings);
  inspectSceneCompletion(project, findings);
  inspectDuplicateNames(project, findings);
  inspectAssets(project, findings);
  inspectVariables(project, findings);
  return findings.sort(
    (left, right) =>
      severityRank(left.severity) - severityRank(right.severity) ||
      left.id.localeCompare(right.id),
  );
}

function inspectStartAndReachability(project: Project, findings: ProjectFinding[]): void {
  if (!project.story.startSceneId) {
    findings.push({
      id: "story.start.missing",
      severity: "error",
      category: "story",
      target: "Story",
      message: "開始シーンが設定されていません。",
    });
    return;
  }
  const reachable = collectReachableScenes(project, project.story.startSceneId);
  for (const scene of project.story.scenes) {
    if (!reachable.has(scene.id)) {
      findings.push({
        id: `story.scene.unreachable:${scene.id}`,
        severity: "warning",
        category: "story",
        target: scene.title,
        message: "開始シーンから到達できません。",
      });
    }
  }
}

function inspectSceneCompletion(project: Project, findings: ProjectFinding[]): void {
  const canReachEnd = collectScenesThatCanReachEnd(project);
  for (const scene of project.story.scenes) {
    if (scene.nodes.length === 0) {
      findings.push({
        id: `story.scene.empty:${scene.id}`,
        severity: "warning",
        category: "story",
        target: scene.title,
        message: "シーンにノードがありません。",
      });
    }
    const jumpIndex = scene.nodes.findIndex((node) => node.type === "jump");
    if (jumpIndex >= 0 && jumpIndex < scene.nodes.length - 1) {
      const jump = scene.nodes[jumpIndex];
      findings.push({
        id: `story.node.unreachable-after-jump:${scene.id}:${jump.id}`,
        severity: "warning",
        category: "story",
        target: scene.title,
        message: `Jump Node以降の${scene.nodes.length - jumpIndex - 1}個のNodeには到達しません。`,
      });
    }
    if (!canReachEnd.has(scene.id)) {
      findings.push({
        id: `story.scene.no-ending-path:${scene.id}`,
        severity: "warning",
        category: "story",
        target: scene.title,
        message: "このシーンから終了ノードへ到達できません。",
      });
    }
  }
}

function inspectDuplicateNames(project: Project, findings: ProjectFinding[]): void {
  pushDuplicateFindings(
    project.characters,
    (item) => item.name,
    "character",
    "キャラクター表示名",
    findings,
  );
  pushDuplicateFindings(
    project.story.scenes,
    (item) => item.title,
    "scene",
    "シーン名",
    findings,
  );
  pushDuplicateFindings(
    project.variables,
    (item) => item.name,
    "variable",
    "変数表示名",
    findings,
  );
}

function inspectAssets(project: Project, findings: ProjectFinding[]): void {
  for (const scene of project.story.scenes) {
    if (!scene.backgroundAssetId) {
      findings.push({
        id: `asset.background.missing:${scene.id}`,
        severity: "warning",
        category: "asset",
        target: scene.title,
        message: "背景アセットが設定されていません。",
      });
    }
  }

  const usedCharacterIds = new Set<string>();
  const expressionsByCharacter = new Map<string, Set<string>>();
  for (const scene of project.story.scenes) {
    for (const node of scene.nodes) {
      if (node.type !== "dialogue") continue;
      usedCharacterIds.add(node.characterId);
      if (node.expression) {
        const expressions = expressionsByCharacter.get(node.characterId) ?? new Set<string>();
        expressions.add(node.expression);
        expressionsByCharacter.set(node.characterId, expressions);
      }
    }
  }

  for (const character of project.characters) {
    if (!usedCharacterIds.has(character.id)) continue;
    if (character.portraits.length === 0) {
      findings.push({
        id: `asset.portrait.missing:${character.id}`,
        severity: "warning",
        category: "asset",
        target: character.name,
        message: "台詞で使われていますが、立ち絵が1件もありません。",
      });
      continue;
    }
    const availableExpressions = new Set(
      character.portraits.map((portrait) => portrait.expression),
    );
    for (const expression of expressionsByCharacter.get(character.id) ?? []) {
      if (!availableExpressions.has(expression)) {
        findings.push({
          id: `asset.expression.missing:${character.id}:${expression}`,
          severity: "warning",
          category: "asset",
          target: character.name,
          message: `表情「${expression}」に対応する立ち絵がありません。`,
        });
      }
    }
  }
}

function inspectVariables(project: Project, findings: ProjectFinding[]): void {
  const usedVariableIds = new Set<string>();
  for (const scene of project.story.scenes) {
    for (const node of scene.nodes) {
      if (node.type === "choice") {
        for (const choice of node.choices) {
          if (choice.condition) usedVariableIds.add(choice.condition.variableId);
          for (const effect of choice.effects ?? []) usedVariableIds.add(effect.variableId);
        }
      } else if (node.type === "command") {
        for (const effect of node.effects) usedVariableIds.add(effect.variableId);
      }
    }
  }
  for (const variable of project.variables) {
    if (!usedVariableIds.has(variable.id)) {
      findings.push({
        id: `variable.unused:${variable.id}`,
        severity: "info",
        category: "variable",
        target: variable.name,
        message: "条件や変数操作から参照されていません。",
      });
    }
  }
}

function collectReachableScenes(project: Project, startSceneId: string): Set<string> {
  const scenes = new Map(project.story.scenes.map((scene) => [scene.id, scene]));
  const reachable = new Set<string>();
  const pending = [startSceneId];
  while (pending.length > 0) {
    const sceneId = pending.pop()!;
    if (reachable.has(sceneId)) continue;
    const scene = scenes.get(sceneId);
    if (!scene) continue;
    reachable.add(sceneId);
    for (const target of transitionTargets(scene)) {
      if (!reachable.has(target)) pending.push(target);
    }
  }
  return reachable;
}

function collectScenesThatCanReachEnd(project: Project): Set<string> {
  const canReachEnd = new Set(
    project.story.scenes
      .filter((scene) => nodesThroughFirstJump(scene).some((node) => node.type === "end"))
      .map((scene) => scene.id),
  );
  let changed = true;
  while (changed) {
    changed = false;
    for (const scene of project.story.scenes) {
      if (
        !canReachEnd.has(scene.id) &&
        transitionTargets(scene).some((target) => canReachEnd.has(target))
      ) {
        canReachEnd.add(scene.id);
        changed = true;
      }
    }
  }
  return canReachEnd;
}

function transitionTargets(scene: Scene): string[] {
  return nodesThroughFirstJump(scene).flatMap((node) =>
    node.type === "choice"
      ? node.choices.map((choice) => choice.targetSceneId)
      : node.type === "jump"
        ? [node.targetSceneId]
        : [],
  );
}

function nodesThroughFirstJump(scene: Scene): Scene["nodes"] {
  const jumpIndex = scene.nodes.findIndex((node) => node.type === "jump");
  return jumpIndex < 0 ? scene.nodes : scene.nodes.slice(0, jumpIndex + 1);
}

function pushDuplicateFindings<T extends { id: string }>(
  items: T[],
  nameFor: (item: T) => string,
  entity: string,
  label: string,
  findings: ProjectFinding[],
): void {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = nameFor(item).trim().toLocaleLowerCase();
    if (!key) continue;
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  for (const duplicates of groups.values()) {
    if (duplicates.length < 2) continue;
    const name = nameFor(duplicates[0]);
    findings.push({
      id: `consistency.duplicate-name:${entity}:${duplicates.map((item) => item.id).join(",")}`,
      severity: "warning",
      category: "consistency",
      target: name,
      message: `${label}「${name}」が重複しています。`,
    });
  }
}

function severityRank(severity: InspectionSeverity): number {
  return { error: 0, warning: 1, info: 2 }[severity];
}
