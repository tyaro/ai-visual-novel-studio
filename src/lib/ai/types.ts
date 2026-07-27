import type { ProjectCommand } from "../domain/commands";
import type { Project } from "../domain/types";

export type AiProviderConfig =
  | { type: "openai"; model: string }
  | { type: "ollama"; model: string; endpoint: string };

export type AiConversationRole = "user" | "assistant";

export interface AiConversationTurn {
  role: AiConversationRole;
  content: string;
}

export interface ChatMessage extends AiConversationTurn {
  id: string;
  createdAt: string;
  commandLabel?: string;
}

export interface GenerateAiProposalRequest {
  provider: AiProviderConfig;
  prompt: string;
  conversation: AiConversationTurn[];
  project: Project;
}

export interface AiProposal {
  provider: "openai" | "ollama" | "browser-demo" | "guided-workflow";
  model: string;
  summary: string;
  commands: ProjectCommand[];
}

export interface AiGateway {
  readonly native: boolean;
  generateProposal(request: GenerateAiProposalRequest): Promise<AiProposal>;
  hasCredential(): Promise<boolean>;
  setCredential(apiKey: string): Promise<void>;
  deleteCredential(): Promise<void>;
}

export const DEFAULT_AI_PROVIDER: AiProviderConfig = {
  type: "openai",
  model: "gpt-5.6-sol",
};
