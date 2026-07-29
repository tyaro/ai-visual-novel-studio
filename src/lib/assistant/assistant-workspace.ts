import type { GuidedWorkflowId } from "../guided/workflows";
import type { AssistantMode } from "./assistant-session";

export interface AssistantWorkspaceActions {
  resetConversation: () => void | Promise<void>;
  openSettings: () => void;
  setMode: (mode: AssistantMode) => void;
  retryFailedRequest: () => void | Promise<void>;
  continueOffline: () => void;
  dismissFailure: () => void;
  applyProposal: () => void;
  discardProposal: () => void;
  beginRecommendedWorkflow: () => void;
  beginWorkflow: (workflowId: GuidedWorkflowId) => void;
  openInspector: () => void;
  closeInspector: () => void;
  refreshInspector: () => void;
  sendMessage: () => void | Promise<void>;
}
