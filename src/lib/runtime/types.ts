import type {
  Project,
  RuntimeSaveSummary,
  RuntimeState,
} from "../domain/types";

export interface LaunchContext {
  mode: "editor" | "game";
  project?: Project;
}

export interface GameProgressRequest {
  projectId: string;
  slot: string;
  state: RuntimeState;
}

export interface GameProgressLoadRequest {
  projectId: string;
  slot: string;
}

export interface GameProgressListRequest {
  projectId: string;
}

export interface GameProgressReceipt {
  slot: string;
  savedAt: string;
}

export interface GameRuntimeGateway {
  loadAsset(relativePath: string): Promise<string>;
  saveProgress(request: GameProgressRequest): Promise<GameProgressReceipt>;
  loadProgress(request: GameProgressLoadRequest): Promise<RuntimeState>;
  listProgress(request: GameProgressListRequest): Promise<RuntimeSaveSummary[]>;
  deleteProgress(request: GameProgressLoadRequest): Promise<void>;
}
