import { analyzeBranching } from "../domain/branch-analysis";
import { assessBuildReadiness } from "../domain/build-readiness";
import type { Project } from "../domain/types";

export type ProjectCompletionStepId =
  | "settings"
  | "protagonist"
  | "opening"
  | "ending"
  | "preview"
  | "build";

export type ProjectCompletionStepStatus =
  | "complete"
  | "current"
  | "pending";

export interface ProjectCompletionStep {
  id: ProjectCompletionStepId;
  label: string;
  description: string;
  status: ProjectCompletionStepStatus;
  actionLabel: string;
}

export interface ProjectCompletionState {
  steps: ProjectCompletionStep[];
  currentStepId: ProjectCompletionStepId | null;
  completedCount: number;
  totalCount: number;
}

interface CompletionDefinition {
  id: ProjectCompletionStepId;
  label: string;
  description: string;
  actionLabel: string;
  complete: boolean;
}

export function assessProjectCompletion(
  project: Project,
  runtimePreviewed: boolean,
): ProjectCompletionState {
  const startSceneExists =
    project.story.startSceneId !== null &&
    project.story.scenes.some(
      (scene) => scene.id === project.story.startSceneId,
    );
  const reachableEndingExists = analyzeBranching(project).endings.some(
    (ending) => ending.reachable,
  );
  const buildReady = assessBuildReadiness(project).errors.length === 0;

  const definitions: CompletionDefinition[] = [
    {
      id: "settings",
      label: "基本設定",
      description: "作品名と画面設定を確認します。",
      actionLabel: "作品設定へ",
      complete: hasValidBasicSettings(project),
    },
    {
      id: "protagonist",
      label: "主人公",
      description: "物語の中心になる主人公を作ります。",
      actionLabel: project.characters.some(
        (character) => character.role === "protagonist",
      )
        ? "キャラクターへ"
        : "主人公ガイド",
      complete: project.characters.some(
        (character) => character.role === "protagonist",
      ),
    },
    {
      id: "opening",
      label: "開始シーン",
      description: "プレイヤーが最初に読むシーンを作ります。",
      actionLabel: startSceneExists ? "ストーリーへ" : "開始シーンガイド",
      complete: startSceneExists,
    },
    {
      id: "ending",
      label: "Ending",
      description: "開始地点から到達できる終わりを確認します。",
      actionLabel: "分岐を確認",
      complete: reachableEndingExists,
    },
    {
      id: "preview",
      label: "試遊",
      description: "Runtimeで開始からEndingまで確認します。",
      actionLabel: "試遊へ",
      complete: runtimePreviewed,
    },
    {
      id: "build",
      label: "Build準備",
      description: buildReady
        ? "Buildを止めるエラーはありません。"
        : "検査エラーを解消してBuildに備えます。",
      actionLabel: "Buildを確認",
      complete: buildReady,
    },
  ];

  const current = definitions.find((step) => !step.complete);
  const steps = definitions.map(
    (step): ProjectCompletionStep => ({
      id: step.id,
      label: step.label,
      description: step.description,
      actionLabel: step.actionLabel,
      status: step.complete
        ? "complete"
        : step.id === current?.id
          ? "current"
          : "pending",
    }),
  );

  return {
    steps,
    currentStepId: current?.id ?? null,
    completedCount: definitions.filter((step) => step.complete).length,
    totalCount: definitions.length,
  };
}

function hasValidBasicSettings(project: Project): boolean {
  return (
    project.title.trim().length > 0 &&
    project.settings.windowTitle.trim().length > 0 &&
    Number.isInteger(project.settings.gameWidth) &&
    project.settings.gameWidth > 0 &&
    Number.isInteger(project.settings.gameHeight) &&
    project.settings.gameHeight > 0
  );
}
