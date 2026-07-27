import { invoke } from "@tauri-apps/api/core";
import type { ProjectCommand } from "../domain/commands";
import { isTauriRuntime } from "../project/gateway";
import type {
  AiGateway,
  AiProposal,
  GenerateAiProposalRequest,
} from "./types";

const ALLOWED_AI_COMMANDS = new Set<ProjectCommand["type"]>([
  "project.rename",
  "character.upsert",
  "story.scene.upsert",
  "story.start.set",
  "variable.upsert",
  "settings.update",
  "entity.delete",
]);

export function createAiGateway(): AiGateway {
  return isTauriRuntime() ? new TauriAiGateway() : new BrowserAiGateway();
}

export class TauriAiGateway implements AiGateway {
  readonly native = true;

  async generateProposal(request: GenerateAiProposalRequest): Promise<AiProposal> {
    return assertAiProposal(await invoke("generate_ai_proposal", { request }));
  }

  async hasCredential(): Promise<boolean> {
    return invoke("has_ai_credential");
  }

  async setCredential(apiKey: string): Promise<void> {
    await invoke("set_ai_credential", { apiKey });
  }

  async deleteCredential(): Promise<void> {
    await invoke("delete_ai_credential");
  }
}

export class BrowserAiGateway implements AiGateway {
  readonly native = false;

  async generateProposal(request: GenerateAiProposalRequest): Promise<AiProposal> {
    if (shouldSimulateBrowserAiFailure()) {
      throw operationError(
        "AI_PROVIDER_UNAVAILABLE",
        "障害デモ: 外部AI Providerへ接続できません。",
      );
    }
    const quotedName = request.prompt.match(/[「『](.+?)[」』]/)?.[1];
    const existing = request.project.characters.find(
      (character) => character.role === "protagonist",
    );
    const hasPriorUserTurn = request.conversation.some(
      (turn) => turn.role === "user",
    );
    if (!existing && !quotedName && !hasPriorUserTurn) {
      return {
        provider: "browser-demo",
        model: "deterministic-demo",
        summary: "主人公はどんな人物ですか？ 名前、立場、性格を教えてください。",
        commands: [],
      };
    }
    const name = quotedName || existing?.name || "一樹";
    return {
      provider: "browser-demo",
      model: "deterministic-demo",
      summary: existing
        ? `主人公「${name}」の人物設定を整えます。`
        : `主人公「${name}」をProjectへ追加します。`,
      commands: [
        {
          type: "character.upsert",
          payload: {
            id: existing?.id ?? "character-ai-protagonist",
            name,
            role: "protagonist",
            summary: "物語の中心となり、読者の視点を担う主人公。",
            traits: ["誠実", "観察力がある"],
            portraits: existing?.portraits ?? [],
          },
        },
      ],
    };
  }

  async hasCredential(): Promise<boolean> {
    return false;
  }

  async setCredential(_apiKey: string): Promise<void> {
    throw operationError(
      "TAURI_REQUIRED",
      "APIキーの保存はデスクトップアプリで利用できます。",
    );
  }

  async deleteCredential(): Promise<void> {
    throw operationError(
      "TAURI_REQUIRED",
      "APIキーの削除はデスクトップアプリで利用できます。",
    );
  }
}

let browserAiFailureDemoConsumed = false;

function shouldSimulateBrowserAiFailure(): boolean {
  if (typeof window === "undefined") return false;
  const mode = new URLSearchParams(window.location.search).get("aiFallbackDemo");
  if (mode === "unavailable") return true;
  if (mode !== "once" || browserAiFailureDemoConsumed) return false;
  browserAiFailureDemoConsumed = true;
  return true;
}

export function assertAiProposal(input: unknown): AiProposal {
  if (typeof input !== "object" || input === null) {
    throw operationError("AI_RESPONSE_INVALID", "AIの変更案がobjectではありません。");
  }
  const proposal = input as Partial<AiProposal>;
  if (
    !["openai", "ollama", "browser-demo"].includes(proposal.provider ?? "") ||
    typeof proposal.model !== "string" ||
    !proposal.model.trim() ||
    typeof proposal.summary !== "string" ||
    !proposal.summary.trim() ||
    !Array.isArray(proposal.commands) ||
    proposal.commands.length > 20 ||
    proposal.commands.some((command) => !isAllowedCommandShell(command))
  ) {
    throw operationError("AI_RESPONSE_INVALID", "AIの変更案の形式が不正です。");
  }
  return structuredClone(proposal as AiProposal);
}

function isAllowedCommandShell(command: unknown): command is ProjectCommand {
  if (typeof command !== "object" || command === null) return false;
  const candidate = command as Partial<ProjectCommand>;
  return (
    typeof candidate.type === "string" &&
    ALLOWED_AI_COMMANDS.has(candidate.type as ProjectCommand["type"]) &&
    typeof candidate.payload === "object" &&
    candidate.payload !== null
  );
}

function operationError(code: string, message: string): { code: string; message: string } {
  return { code, message };
}
