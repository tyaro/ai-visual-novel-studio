import {
  applyProjectCommand,
  type CommandError,
  type ProjectCommand,
} from "../domain/commands";
import type { Project, Scene, StoryNode } from "../domain/types";
import type { AiProposal } from "./types";

export type AiDiffKind = "added" | "updated" | "deleted";
export type AiDiffEntity =
  | "project"
  | "character"
  | "scene"
  | "node"
  | "variable"
  | "settings";

/** AI提案の1件分の差分。 */
export interface AiDiffItem {
  kind: AiDiffKind;
  entity: AiDiffEntity;
  id: string;
  label: string;
  /** Node差分の所属Scene ID。 */
  sceneId?: string;
}

export interface AiProposalPreview {
  proposal: AiProposal;
  nextProject: Project;
  changes: AiDiffItem[];
}

export type PreviewResult =
  | { ok: true; preview: AiProposalPreview }
  | { ok: false; commandIndex: number; error: CommandError };

const NODE_TYPE_LABELS: Record<StoryNode["type"], string> = {
  narration: "ナレーション",
  dialogue: "台詞",
  choice: "選択肢",
  command: "変数操作",
  jump: "シーン移動",
  branch: "条件分岐",
  stage: "演出",
  end: "終了",
};

/** AI提案を試適用し、差分プレビューを返す。 */
export function previewAiProposal(source: Project, proposal: AiProposal): PreviewResult {
  let nextProject = structuredClone(source);
  for (const [commandIndex, command] of proposal.commands.entries()) {
    let result;
    try {
      result = applyProjectCommand(nextProject, command);
    } catch {
      return {
        ok: false,
        commandIndex,
        error: {
          code: "INVALID_COMMAND",
          message: "Project Commandのpayload形式が不正です。",
        },
      };
    }
    if (!result.ok) return { ok: false, commandIndex, error: result.error };
    nextProject = result.project;
  }
  return {
    ok: true,
    preview: {
      proposal: structuredClone(proposal),
      nextProject,
      changes: diffProjects(source, nextProject),
    },
  };
}

/** Project Commandの短い日本語ラベルを返す。 */
export function commandLabel(command: ProjectCommand): string {
  switch (command.type) {
    case "project.rename":
      return `作品名を「${command.payload.title}」へ変更`;
    case "character.upsert":
      return `キャラクター「${command.payload.name}」を追加・更新`;
    case "asset.upsert":
      return `アセット「${command.payload.name}」を追加・更新`;
    case "story.scene.upsert":
      return `シーン「${command.payload.title}」を追加・更新`;
    case "story.scene.duplicate":
      return `シーン「${command.payload.sourceSceneId}」を複製`;
    case "story.node.duplicate":
      return `Node「${command.payload.sourceNodeId}」を複製`;
    case "story.start.set":
      return command.payload.sceneId
        ? `開始シーンを ${command.payload.sceneId} へ変更`
        : "開始シーンを解除";
    case "variable.upsert":
      return `変数「${command.payload.name}」を追加・更新`;
    case "settings.update":
      return "作品設定を更新";
    case "entity.delete":
      return `${command.payload.entityType}「${command.payload.id}」を削除`;
  }
}

/** 2つのProjectから表示用差分一覧を作る。 */
export function diffProjects(source: Project, target: Project): AiDiffItem[] {
  const changes: AiDiffItem[] = [];
  if (source.title !== target.title || source.description !== target.description) {
    const label =
      source.title !== target.title
        ? `作品名: ${source.title} → ${target.title}`
        : "作品説明";
    changes.push({
      kind: "updated",
      entity: "project",
      id: source.id,
      label,
    });
  }
  diffEntities(
    source.characters,
    target.characters,
    "character",
    (item) => item.name,
    changes,
  );
  diffScenes(source.story.scenes, target.story.scenes, changes);
  diffEntities(
    source.variables,
    target.variables,
    "variable",
    (item) => item.name,
    changes,
  );
  if (JSON.stringify(source.settings) !== JSON.stringify(target.settings)) {
    changes.push({
      kind: "updated",
      entity: "settings",
      id: "settings",
      label: "ゲーム表示設定",
    });
  }
  return changes;
}

function diffScenes(source: Scene[], target: Scene[], output: AiDiffItem[]): void {
  const sourceById = new Map(source.map((scene) => [scene.id, scene]));
  const targetById = new Map(target.map((scene) => [scene.id, scene]));

  for (const scene of target) {
    const previous = sourceById.get(scene.id);
    if (!previous) {
      output.push({
        kind: "added",
        entity: "scene",
        id: scene.id,
        label: scene.title,
      });
      continue;
    }
    if (JSON.stringify(previous) === JSON.stringify(scene)) continue;

    if (sceneMetadataChanged(previous, scene)) {
      output.push({
        kind: "updated",
        entity: "scene",
        id: scene.id,
        label: scene.title,
      });
    }
    diffNodes(previous, scene, output);
  }

  for (const scene of source) {
    if (!targetById.has(scene.id)) {
      output.push({
        kind: "deleted",
        entity: "scene",
        id: scene.id,
        label: scene.title,
      });
    }
  }
}

function sceneMetadataChanged(source: Scene, target: Scene): boolean {
  return (
    source.title !== target.title ||
    source.backgroundAssetId !== target.backgroundAssetId ||
    source.bgmAssetId !== target.bgmAssetId
  );
}

function diffNodes(source: Scene, target: Scene, output: AiDiffItem[]): void {
  const sourceById = new Map(source.nodes.map((node) => [node.id, node]));
  const targetById = new Map(target.nodes.map((node) => [node.id, node]));
  const sceneTitle = target.title || source.title;

  for (const node of target.nodes) {
    const previous = sourceById.get(node.id);
    if (!previous) {
      output.push({
        kind: "added",
        entity: "node",
        id: node.id,
        sceneId: target.id,
        label: nodeDiffLabel(sceneTitle, node),
      });
    } else if (JSON.stringify(previous) !== JSON.stringify(node)) {
      output.push({
        kind: "updated",
        entity: "node",
        id: node.id,
        sceneId: target.id,
        label: nodeDiffLabel(sceneTitle, node),
      });
    }
  }

  for (const node of source.nodes) {
    if (!targetById.has(node.id)) {
      output.push({
        kind: "deleted",
        entity: "node",
        id: node.id,
        sceneId: source.id,
        label: nodeDiffLabel(source.title, node),
      });
    }
  }
}

/** Node差分の表示ラベルを返す。 */
export function nodeDiffLabel(sceneTitle: string, node: StoryNode): string {
  const typeLabel = NODE_TYPE_LABELS[node.type];
  const summary = nodeSummary(node);
  return summary
    ? `${sceneTitle} · ${typeLabel} · ${summary}`
    : `${sceneTitle} · ${typeLabel}`;
}

function nodeSummary(node: StoryNode): string {
  switch (node.type) {
    case "dialogue":
    case "narration":
      return truncateText(node.text);
    case "choice":
      return node.choices.map((choice) => choice.label).filter(Boolean).join(" / ") || "";
    case "command":
      return `${node.effects.length}件の効果`;
    case "jump":
      return `→ ${node.targetSceneId}`;
    case "branch":
      return `成立 ${node.trueSceneId} / 不成立 ${node.falseSceneId}`;
    case "stage":
      return node.action.type;
    case "end":
      return node.endingName?.trim() || "";
  }
}

function truncateText(value: string, maxChars = 24): string {
  const normalized = value.trim().replace(/\s+/g, " ");
  if (normalized.length <= maxChars) return normalized;
  return `${[...normalized].slice(0, maxChars).join("")}…`;
}

function diffEntities<T extends { id: string }>(
  source: T[],
  target: T[],
  entity: Exclude<AiDiffEntity, "project" | "settings" | "node" | "scene">,
  labelFor: (item: T) => string,
  output: AiDiffItem[],
): void {
  const sourceById = new Map(source.map((item) => [item.id, item]));
  const targetById = new Map(target.map((item) => [item.id, item]));
  for (const item of target) {
    const previous = sourceById.get(item.id);
    if (!previous) {
      output.push({ kind: "added", entity, id: item.id, label: labelFor(item) });
    } else if (JSON.stringify(previous) !== JSON.stringify(item)) {
      output.push({ kind: "updated", entity, id: item.id, label: labelFor(item) });
    }
  }
  for (const item of source) {
    if (!targetById.has(item.id)) {
      output.push({ kind: "deleted", entity, id: item.id, label: labelFor(item) });
    }
  }
}
