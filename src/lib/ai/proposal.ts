import {
  applyProjectCommand,
  type CommandError,
  type ProjectCommand,
} from "../domain/commands";
import type { Project } from "../domain/types";
import type { AiProposal } from "./types";

export type AiDiffKind = "added" | "updated" | "deleted";
export type AiDiffEntity = "project" | "character" | "scene" | "variable" | "settings";

export interface AiDiffItem {
  kind: AiDiffKind;
  entity: AiDiffEntity;
  id: string;
  label: string;
}
export interface AiProposalPreview {
  proposal: AiProposal;
  nextProject: Project;
  changes: AiDiffItem[];
}

export type PreviewResult =
  | { ok: true; preview: AiProposalPreview }
  | { ok: false; commandIndex: number; error: CommandError };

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

function diffProjects(source: Project, target: Project): AiDiffItem[] {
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
  diffEntities(
    source.story.scenes,
    target.story.scenes,
    "scene",
    (item) => item.title,
    changes,
  );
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

function diffEntities<T extends { id: string }>(
  source: T[],
  target: T[],
  entity: Exclude<AiDiffEntity, "project" | "settings">,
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
