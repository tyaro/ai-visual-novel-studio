import { invoke } from "@tauri-apps/api/core";
import { assertProject } from "../domain/schema";
import { createBlankProject } from "../domain/project";
import type { Project, RuntimeState, VariableValue } from "../domain/types";
import type {
  AutosaveReceipt,
  BuildReceipt,
  BuildWindowsGameRequest,
  CreateProjectRequest,
  ImportAssetRequest,
  ImportedAsset,
  ProjectGateway,
  ProjectOperationError,
  ProjectSession,
  RuntimeLoadRequest,
  RuntimeSaveReceipt,
  RuntimeSaveRequest,
  SaveProjectRequest,
} from "./types";

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && window.__TAURI_INTERNALS__ !== undefined;
}

export function createProjectGateway(): ProjectGateway {
  return isTauriRuntime() ? new TauriProjectGateway() : new BrowserProjectGateway();
}

export class TauriProjectGateway implements ProjectGateway {
  readonly native = true;

  async createProject(request: CreateProjectRequest): Promise<ProjectSession> {
    return validateSession(await invoke("create_project", { request }));
  }

  async openProject(path: string): Promise<ProjectSession> {
    return validateSession(await invoke("open_project", { path }));
  }

  async saveProject(request: SaveProjectRequest): Promise<ProjectSession> {
    return validateSession(await invoke("save_project", { request }));
  }

  async autosaveProject(request: SaveProjectRequest): Promise<AutosaveReceipt> {
    return invoke("autosave_project", { request });
  }

  async recoverProject(rootPath: string): Promise<Project> {
    return assertProject(await invoke("recover_project", { rootPath }));
  }

  async discardRecovery(rootPath: string): Promise<void> {
    await invoke("discard_recovery", { rootPath });
  }

  async importAsset(request: ImportAssetRequest): Promise<ImportedAsset> {
    return invoke("import_asset", { request });
  }

  async loadAssetThumbnail(rootPath: string, relativePath: string): Promise<string | null> {
    return invoke("load_asset_thumbnail", { rootPath, relativePath });
  }

  async saveRuntimeState(request: RuntimeSaveRequest): Promise<RuntimeSaveReceipt> {
    return invoke("save_runtime_state", { request });
  }

  async loadRuntimeState(request: RuntimeLoadRequest): Promise<RuntimeState> {
    return assertRuntimeState(await invoke("load_runtime_state", { request }));
  }

  async buildWindowsGame(request: BuildWindowsGameRequest): Promise<BuildReceipt> {
    return invoke<BuildReceipt>("build_windows_game", { request });
  }
}

export class BrowserProjectGateway implements ProjectGateway {
  readonly native = false;
  private readonly records = new Map<string, string>();
  private lastRootPath: string | null = null;

  async createProject(request: CreateProjectRequest): Promise<ProjectSession> {
    const project = createBlankProject(request.title);
    const rootPath = `browser://projects/${slug(request.title)}`;
    this.records.set(mainKey(rootPath), JSON.stringify(project));
    this.lastRootPath = rootPath;
    return makeSession(rootPath, project);
  }

  async openProject(path: string): Promise<ProjectSession> {
    const rootPath = path === "browser://last" ? this.lastRootPath : path;
    if (!rootPath) throw operationError("PROJECT_NOT_FOUND", "ブラウザー内に保存済み作品がありません。");
    const raw = this.records.get(mainKey(rootPath));
    if (!raw) throw operationError("PROJECT_NOT_FOUND", "ブラウザー内に保存済み作品がありません。");
    const project = assertProject(JSON.parse(raw));
    const autosaveRaw = this.records.get(autosaveKey(rootPath));
    const recoveryProject = autosaveRaw ? assertProject(JSON.parse(autosaveRaw)) : null;
    this.lastRootPath = rootPath;
    return {
      ...makeSession(rootPath, project),
      recovery:
        recoveryProject && recoveryProject.updatedAt > project.updatedAt
          ? { savedAt: recoveryProject.updatedAt }
          : undefined,
    };
  }

  async saveProject(request: SaveProjectRequest): Promise<ProjectSession> {
    const project = assertProject({ ...structuredClone(request.project), updatedAt: new Date().toISOString() });
    this.records.set(mainKey(request.rootPath), JSON.stringify(project));
    this.records.delete(autosaveKey(request.rootPath));
    this.lastRootPath = request.rootPath;
    return makeSession(request.rootPath, project);
  }

  async autosaveProject(request: SaveProjectRequest): Promise<AutosaveReceipt> {
    const project = assertProject(request.project);
    this.records.set(autosaveKey(request.rootPath), JSON.stringify(project));
    return { savedAt: project.updatedAt };
  }

  async recoverProject(rootPath: string): Promise<Project> {
    const raw = this.records.get(autosaveKey(rootPath));
    if (!raw) throw operationError("RECOVERY_NOT_FOUND", "復旧可能な自動保存データがありません。");
    return assertProject(JSON.parse(raw));
  }

  async discardRecovery(rootPath: string): Promise<void> {
    this.records.delete(autosaveKey(rootPath));
  }

  async importAsset(_request: ImportAssetRequest): Promise<ImportedAsset> {
    throw operationError("TAURI_REQUIRED", "アセット取込はデスクトップアプリで利用できます。");
  }

  async loadAssetThumbnail(_rootPath: string, _relativePath: string): Promise<string | null> {
    return null;
  }

  async saveRuntimeState(request: RuntimeSaveRequest): Promise<RuntimeSaveReceipt> {
    if (!this.records.has(mainKey(request.rootPath))) {
      throw operationError("PROJECT_NOT_FOUND", "保存先のプロジェクトが見つかりません。");
    }
    const state = assertRuntimeState(request.state);
    this.records.set(runtimeKey(request.rootPath, request.slot), JSON.stringify(state));
    return { slot: request.slot, savedAt: new Date().toISOString() };
  }

  async loadRuntimeState(request: RuntimeLoadRequest): Promise<RuntimeState> {
    const raw = this.records.get(runtimeKey(request.rootPath, request.slot));
    if (!raw) throw operationError("SAVE_NOT_FOUND", "クイックセーブがありません。");
    return assertRuntimeState(JSON.parse(raw));
  }

  async buildWindowsGame(_request: BuildWindowsGameRequest): Promise<BuildReceipt> {
    throw operationError("TAURI_REQUIRED", "Windows向けBuildはデスクトップアプリで利用できます。");
  }
}

export function normalizeProjectError(error: unknown): ProjectOperationError {
  if (typeof error === "object" && error !== null) {
    const candidate = error as Partial<ProjectOperationError>;
    if (typeof candidate.code === "string" && typeof candidate.message === "string") {
      return { code: candidate.code, message: candidate.message };
    }
  }
  if (error instanceof Error) return operationError("UNEXPECTED", error.message);
  return operationError("UNEXPECTED", String(error));
}

function validateSession(input: unknown): ProjectSession {
  if (typeof input !== "object" || input === null) {
    throw operationError("INVALID_RESPONSE", "Rustから不正なProject Sessionが返されました。");
  }
  const session = input as ProjectSession;
  return { ...session, project: assertProject(session.project) };
}

function makeSession(rootPath: string, project: Project): ProjectSession {
  return {
    project: structuredClone(project),
    rootPath,
    projectFilePath: `${rootPath}/project.json`,
    lastSavedAt: project.updatedAt,
  };
}

function mainKey(rootPath: string): string {
  return `${rootPath}::main`;
}

function autosaveKey(rootPath: string): string {
  return `${rootPath}::autosave`;
}

function runtimeKey(rootPath: string, slot: string): string {
  return `${rootPath}::runtime::${slot}`;
}

function slug(value: string): string {
  const normalized = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\p{L}]+/gu, "-")
    .replace(/^-|-$/g, "");
  return normalized || "visual-novel";
}

function operationError(code: string, message: string): ProjectOperationError {
  return { code, message };
}

function assertRuntimeState(input: unknown): RuntimeState {
  if (typeof input !== "object" || input === null) {
    throw operationError("INVALID_RUNTIME_STATE", "Runtime Stateの形式が不正です。");
  }
  const state = input as Partial<RuntimeState>;
  if (
    typeof state.currentSceneId !== "string" ||
    !Number.isInteger(state.nodeIndex) ||
    (state.nodeIndex ?? -1) < 0 ||
    !isVariableRecord(state.variables) ||
    !Array.isArray(state.history) ||
    state.history.some(
      (entry) =>
        typeof entry !== "object" ||
        entry === null ||
        typeof entry.sceneId !== "string" ||
        typeof entry.nodeId !== "string" ||
        typeof entry.text !== "string" ||
        (entry.characterId !== undefined && typeof entry.characterId !== "string"),
    )
  ) {
    throw operationError("INVALID_RUNTIME_STATE", "Runtime Stateの形式が不正です。");
  }
  return structuredClone(state as RuntimeState);
}

function isVariableRecord(input: unknown): input is Record<string, VariableValue> {
  return (
    typeof input === "object" &&
    input !== null &&
    Object.values(input).every(
      (value) =>
        typeof value === "string" ||
        typeof value === "number" ||
        typeof value === "boolean",
    )
  );
}
