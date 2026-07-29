import type { Project } from "./types";
import { conditionLeaves } from "./conditions";
import {
  firstSceneTerminal,
  sceneEnding,
  sceneTransitions,
} from "./story-graph";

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
    const terminal = firstSceneTerminal(scene);
    const terminalIndex = terminal
      ? scene.nodes.findIndex((node) => node.id === terminal.id)
      : -1;
    if (terminal && terminalIndex < scene.nodes.length - 1) {
      const label = {
        choice: "選択肢",
        jump: "Jump",
        branch: "条件分岐",
        end: "End",
      }[terminal.type];
      findings.push({
        id: `story.node.unreachable-after-${terminal.type}:${scene.id}:${terminal.id}`,
        severity: "warning",
        category: "story",
        target: scene.title,
        message: `${label} Node以降の${scene.nodes.length - terminalIndex - 1}個のNodeには到達しません。`,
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
    for (const node of scene.nodes) {
      if (node.type !== "stage") continue;
      const action = node.action;
      if (
        action.type === "bgm.stop" ||
        action.type === "fade.out" ||
        action.type === "fade.in" ||
        action.type === "wait" ||
        (action.type === "background.set" &&
          action.assetId === null)
      ) {
        continue;
      }
      if (
        action.type === "portrait.show" ||
        action.type === "portrait.hide" ||
        action.type === "portrait.move" ||
        action.type === "portrait.expression"
      ) {
        const character = project.characters.find(
          (candidate) => candidate.id === action.characterId,
        );
        const portrait =
          character &&
          (action.type === "portrait.show" ||
            action.type === "portrait.expression")
            ? character.portraits.find(
                (candidate) =>
                  candidate.expression === action.expression,
              )
            : undefined;
        const portraitAsset = portrait
          ? project.assets.find(
              (candidate) => candidate.id === portrait.assetId,
            )
          : undefined;
        if (
          character &&
          (action.type === "portrait.hide" ||
            action.type === "portrait.move" ||
            (portrait && portraitAsset?.type === "character"))
        ) {
          continue;
        }
        findings.push({
          id: `asset.stage.portrait.invalid:${scene.id}:${node.id}`,
          severity: "error",
          category: "asset",
          target: scene.title,
          message:
            "立ち絵演出が存在しないキャラクター、表情、または立ち絵アセットを参照しています。",
        });
        continue;
      }
      const expectedType =
        action.type === "background.set"
          ? "background"
          : action.type === "bgm.play"
            ? "bgm"
            : "se";
      const assetId = action.assetId;
      const asset = project.assets.find(
        (candidate) => candidate.id === assetId,
      );
      if (asset?.type === expectedType) continue;
      findings.push({
        id: `asset.stage.invalid:${scene.id}:${node.id}`,
        severity: "error",
        category: "asset",
        target: scene.title,
        message:
          "演出Nodeが存在しないアセット、または種別の異なるアセットを参照しています。",
      });
    }
  }

  const usedCharacterIds = new Set<string>();
  const dialoguePortraitCharacterIds = new Set<string>();
  const stagePortraitCharacterIds = new Set<string>();
  const expressionsByCharacter = new Map<string, Set<string>>();
  for (const scene of project.story.scenes) {
    for (const node of scene.nodes) {
      if (node.type === "dialogue") {
        usedCharacterIds.add(node.characterId);
        dialoguePortraitCharacterIds.add(node.characterId);
        if (node.expression) {
          const expressions =
            expressionsByCharacter.get(node.characterId) ??
            new Set<string>();
          expressions.add(node.expression);
          expressionsByCharacter.set(node.characterId, expressions);
        }
      } else if (
        node.type === "stage" &&
        "characterId" in node.action
      ) {
        usedCharacterIds.add(node.action.characterId);
        if (
          node.action.type === "portrait.show" ||
          node.action.type === "portrait.expression"
        ) {
          stagePortraitCharacterIds.add(node.action.characterId);
          const expressions =
            expressionsByCharacter.get(node.action.characterId) ??
            new Set<string>();
          expressions.add(node.action.expression);
          expressionsByCharacter.set(
            node.action.characterId,
            expressions,
          );
        }
      }
    }
  }

  for (const character of project.characters) {
    if (!usedCharacterIds.has(character.id)) continue;
    const usedInDialogue = dialoguePortraitCharacterIds.has(character.id);
    const usedInPortraitStage = stagePortraitCharacterIds.has(character.id);
    if (
      character.portraits.length === 0 &&
      (usedInDialogue || usedInPortraitStage)
    ) {
      const usage =
        usedInDialogue && usedInPortraitStage
          ? "台詞または立ち絵の表示・表情変更演出"
          : usedInDialogue
            ? "台詞"
            : "立ち絵の表示・表情変更演出";
      findings.push({
        id: `asset.portrait.missing:${character.id}`,
        severity: "warning",
        category: "asset",
        target: character.name,
        message: `${usage}で使われていますが、立ち絵が1件もありません。`,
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
          for (const condition of choice.condition
            ? conditionLeaves(choice.condition)
            : []) {
            usedVariableIds.add(condition.variableId);
          }
          for (const effect of choice.effects ?? []) usedVariableIds.add(effect.variableId);
        }
      } else if (node.type === "branch") {
        for (const condition of conditionLeaves(node.condition)) {
          usedVariableIds.add(condition.variableId);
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
    for (const target of sceneTransitions(scene).map(
      (transition) => transition.targetSceneId,
    )) {
      if (!reachable.has(target)) pending.push(target);
    }
  }
  return reachable;
}

function collectScenesThatCanReachEnd(project: Project): Set<string> {
  const canReachEnd = new Set(
    project.story.scenes
      .filter((scene) => sceneEnding(scene) !== null)
      .map((scene) => scene.id),
  );
  let changed = true;
  while (changed) {
    changed = false;
    for (const scene of project.story.scenes) {
      if (
        !canReachEnd.has(scene.id) &&
        sceneTransitions(scene).some((transition) =>
          canReachEnd.has(transition.targetSceneId),
        )
      ) {
        canReachEnd.add(scene.id);
        changed = true;
      }
    }
  }
  return canReachEnd;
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
