import type { ProjectCommand } from "../domain/commands";
import type { Project } from "../domain/types";
import type { ProjectFocusSelection } from "./project-focus";
import type { SelectedStoryBibleContext } from "./story-bible-context";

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
  /** 利用者が明示選択した Story Bible スニペット。未選択時は省略する。 */
  storyBibleContext?: SelectedStoryBibleContext;
  /** Scene フォーカス。空なら全文 Project を Provider へ送る。 */
  projectFocus?: ProjectFocusSelection;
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
