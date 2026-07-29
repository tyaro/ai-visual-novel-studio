import {
  GUIDED_WORKFLOWS,
  recommendGuidedWorkflow,
  type GuidedRecommendation,
  type GuidedWorkflowId,
} from "../guided/workflows";
import type { Project } from "../domain/types";
import type {
  AiProviderConfig,
  GenerateAiProposalRequest,
} from "./types";

export type AiFailureCategory =
  | "configuration"
  | "unavailable"
  | "invalid-response"
  | "unexpected";

export interface AiFailureError {
  code: string;
  message: string;
}

export interface AiFallbackPlan {
  category: AiFailureCategory;
  title: string;
  statusMessage: string;
  workflowId: GuidedWorkflowId | null;
  workflowLabel: string;
  workflowReason: string;
  settingsRecommended: boolean;
}

export interface AiFailureRecovery {
  request: GenerateAiProposalRequest;
  error: AiFailureError;
  plan: AiFallbackPlan;
}

const CONFIGURATION_CODES = new Set([
  "AI_CREDENTIAL_MISSING",
  "AI_CREDENTIAL_ERROR",
  "AI_CONFIG_ERROR",
]);
const UNAVAILABLE_CODES = new Set([
  "AI_PROVIDER_UNAVAILABLE",
  "AI_PROVIDER_ERROR",
]);
const INVALID_RESPONSE_CODES = new Set(["AI_RESPONSE_INVALID"]);

const PROTAGONIST_INTENT =
  /主人公|主役|プレイヤーキャラクター|player\s*character/i;
const OPENING_SCENE_INTENT =
  /開始シーン|冒頭|導入|オープニング|プロローグ|最初の(?:シーン|場面)|opening/i;
const SUB_CHARACTER_INTENT =
  /サブキャラ|サポートキャラ|登場人物|ヒロイン|ライバル|仲間|脇役|サイドキャラ|supporting\s*character|side\s*character/i;

export function createAiFailureRecovery(
  request: GenerateAiProposalRequest,
  error: AiFailureError,
): AiFailureRecovery {
  const category = classifyAiFailure(error.code);
  const recommendation = recommendAiFallbackWorkflow(request.prompt, request.project);
  return {
    request: structuredClone(request),
    error: { ...error },
    plan: {
      category,
      ...categoryCopy(category),
      workflowId: recommendation.workflowId,
      workflowLabel: workflowLabel(recommendation.workflowId),
      workflowReason: recommendation.message,
      settingsRecommended:
        category === "configuration" || category === "unavailable",
    },
  };
}

export function createAiRetryRequest(
  recovery: AiFailureRecovery,
  provider: AiProviderConfig,
): GenerateAiProposalRequest {
  return {
    ...structuredClone(recovery.request),
    provider: structuredClone(provider),
  };
}

export function classifyAiFailure(code: string): AiFailureCategory {
  if (CONFIGURATION_CODES.has(code)) return "configuration";
  if (UNAVAILABLE_CODES.has(code)) return "unavailable";
  if (INVALID_RESPONSE_CODES.has(code)) return "invalid-response";
  return "unexpected";
}

export function recommendAiFallbackWorkflow(
  prompt: string,
  project: Project,
): GuidedRecommendation {
  if (PROTAGONIST_INTENT.test(prompt)) {
    return {
      workflowId: "protagonist",
      message:
        "依頼に主人公づくりが含まれているため、3つの質問で設定を組み立てる固定ガイドへ引き継げます。",
    };
  }
  if (OPENING_SCENE_INTENT.test(prompt)) {
    return {
      workflowId: "openingScene",
      message:
        "依頼に物語の開始・冒頭づくりが含まれているため、3つの質問で開始シーンを組み立てる固定ガイドへ引き継げます。",
    };
  }
  if (SUB_CHARACTER_INTENT.test(prompt)) {
    return {
      workflowId: "subCharacter",
      message:
        "依頼にサブキャラクター追加が含まれているため、3つの質問でキャラクターを組み立てる固定ガイドへ引き継げます。",
    };
  }
  return recommendGuidedWorkflow(project);
}

function categoryCopy(
  category: AiFailureCategory,
): Pick<AiFallbackPlan, "title" | "statusMessage"> {
  switch (category) {
    case "configuration":
      return {
        title: "AIの準備を確認してください",
        statusMessage:
          "設定を直して再試行するか、外部通信を使わない制作ガイドで続けられます。",
      };
    case "unavailable":
      return {
        title: "AIに接続できませんでした",
        statusMessage:
          "接続の回復を待って再試行するか、外部通信を使わない制作ガイドで続けられます。",
      };
    case "invalid-response":
      return {
        title: "AIの応答を安全に使えませんでした",
        statusMessage:
          "不正な応答はProjectへ反映していません。再試行または制作ガイドを選べます。",
      };
    case "unexpected":
      return {
        title: "AI処理を完了できませんでした",
        statusMessage:
          "Projectを維持したまま、再試行または制作ガイドを選べます。",
      };
  }
}

function workflowLabel(workflowId: GuidedWorkflowId | null): string {
  if (!workflowId) return "制作ガイドへ切り替える";
  return (
    GUIDED_WORKFLOWS.find((workflow) => workflow.id === workflowId)?.label ??
    "制作ガイドで続ける"
  );
}
