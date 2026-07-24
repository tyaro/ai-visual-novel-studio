import type { ProjectCommand } from "../domain/commands";
import type { Project } from "../domain/types";

export type AiProviderConfig =
  | { type: "openai"; model: string }
  | { type: "ollama"; model: string; endpoint: string };

export interface GenerateAiProposalRequest {
  provider: AiProviderConfig;
  prompt: string;
  project: Project;
}

export interface AiProposal {
  provider: "openai" | "ollama" | "browser-demo";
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
