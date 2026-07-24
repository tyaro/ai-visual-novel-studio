import type { Asset, AssetType, Project, RuntimeState } from "../domain/types";

export interface RecoveryInfo {
  savedAt: string;
}

export interface ProjectSession {
  project: Project;
  rootPath: string;
  projectFilePath: string;
  lastSavedAt: string;
  recovery?: RecoveryInfo;
}

export interface AutosaveReceipt {
  savedAt: string;
}

export interface ImportedAsset {
  asset: Asset;
  thumbnailDataUrl?: string;
}

export interface CreateProjectRequest {
  parentPath: string;
  title: string;
}

export interface SaveProjectRequest {
  rootPath: string;
  project: Project;
}

export interface ImportAssetRequest {
  rootPath: string;
  sourcePath: string;
  assetType: AssetType;
}

export interface RuntimeSaveRequest {
  rootPath: string;
  slot: string;
  state: RuntimeState;
}

export interface RuntimeLoadRequest {
  rootPath: string;
  slot: string;
}

export interface RuntimeSaveReceipt {
  slot: string;
  savedAt: string;
}

export interface BuildWindowsGameRequest {
  rootPath: string;
  outputParent: string;
}

export interface BuildReceipt {
  outputPath: string;
  builtAt: string;
  assetCount: number;
  sceneCount: number;
  executableBytes: number;
}

export interface ProjectGateway {
  readonly native: boolean;
  createProject(request: CreateProjectRequest): Promise<ProjectSession>;
  openProject(path: string): Promise<ProjectSession>;
  saveProject(request: SaveProjectRequest): Promise<ProjectSession>;
  autosaveProject(request: SaveProjectRequest): Promise<AutosaveReceipt>;
  recoverProject(rootPath: string): Promise<Project>;
  discardRecovery(rootPath: string): Promise<void>;
  importAsset(request: ImportAssetRequest): Promise<ImportedAsset>;
  loadAssetThumbnail(rootPath: string, relativePath: string): Promise<string | null>;
  saveRuntimeState(request: RuntimeSaveRequest): Promise<RuntimeSaveReceipt>;
  loadRuntimeState(request: RuntimeLoadRequest): Promise<RuntimeState>;
  buildWindowsGame(request: BuildWindowsGameRequest): Promise<BuildReceipt>;
}

export interface ProjectOperationError {
  code: string;
  message: string;
}
