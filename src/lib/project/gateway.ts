import { invoke } from "@tauri-apps/api/core";
import {
  CHAT_HISTORY_MAX_BYTES,
  CHAT_HISTORY_MAX_MESSAGES,
  CHAT_MESSAGE_MAX_CHARS,
  CHAT_MESSAGE_LABEL_MAX_CHARS,
} from "../ai/conversation";
import type { ChatMessage } from "../ai/types";
import {
  assertStoryBible,
  createEmptyStoryBible,
  reconcileStoryBible,
} from "../bible/story-bible";
import type {
  SaveStoryBibleRequest,
  StoryBibleRequest,
  StudioStoryBible,
} from "../bible/types";
import { assertProject } from "../domain/schema";
import { createBlankProject } from "../domain/project";
import type {
  Project,
  RuntimeSaveSummary,
  RuntimeState,
  VariableValue,
} from "../domain/types";
import {
  RUNTIME_SAVE_SLOTS,
  RUNTIME_SAVE_VERSION,
} from "../runtime/saves";
import { resumeRuntimeState } from "../runtime/engine";
import type {
  AutosaveReceipt,
  BuildReceipt,
  BuildWindowsGameRequest,
  ChatHistoryRequest,
  CreateProjectRequest,
  ImportAssetRequest,
  ImportedAsset,
  ProjectGateway,
  ProjectOperationError,
  ProjectSession,
  RuntimeLoadRequest,
  RuntimeSaveListRequest,
  RuntimeSaveReceipt,
  RuntimeSaveRequest,
  SaveProjectRequest,
  SaveChatHistoryRequest,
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

  async loadProjectAsset(
    rootPath: string,
    relativePath: string,
  ): Promise<string> {
    return invoke("load_project_asset", { rootPath, relativePath });
  }

  async saveRuntimeState(request: RuntimeSaveRequest): Promise<RuntimeSaveReceipt> {
    return invoke("save_runtime_state", { request });
  }

  async loadRuntimeState(request: RuntimeLoadRequest): Promise<RuntimeState> {
    return assertRuntimeState(await invoke("load_runtime_state", { request }));
  }

  async listRuntimeSaves(
    request: RuntimeSaveListRequest,
  ): Promise<RuntimeSaveSummary[]> {
    return assertRuntimeSaveSummaries(
      await invoke("list_runtime_saves", { rootPath: request.rootPath }),
    );
  }

  async deleteRuntimeState(request: RuntimeLoadRequest): Promise<void> {
    await invoke("delete_runtime_state", { request });
  }

  async loadChatHistory(request: ChatHistoryRequest): Promise<ChatMessage[]> {
    return assertChatMessages(await invoke("load_chat_history", { request }));
  }

  async saveChatHistory(request: SaveChatHistoryRequest): Promise<void> {
    await invoke("save_chat_history", { request });
  }

  async clearChatHistory(request: ChatHistoryRequest): Promise<void> {
    await invoke("clear_chat_history", { request });
  }

  async loadStoryBible(
    request: StoryBibleRequest,
    project: Project,
  ): Promise<StudioStoryBible> {
    return reconcileStoryBible(
      assertStoryBible(await invoke("load_story_bible", { request })),
      project,
    );
  }

  async saveStoryBible(
    request: SaveStoryBibleRequest,
    project: Project,
  ): Promise<StudioStoryBible> {
    return assertStoryBible(
      await invoke("save_story_bible", { request }),
      project,
    );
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

  async loadProjectAsset(
    _rootPath: string,
    _relativePath: string,
  ): Promise<string> {
    throw operationError(
      "TAURI_REQUIRED",
      "ブラウザープレビューでは音声アセットを読み込めません。",
    );
  }

  async saveRuntimeState(request: RuntimeSaveRequest): Promise<RuntimeSaveReceipt> {
    if (!this.records.has(mainKey(request.rootPath))) {
      throw operationError("PROJECT_NOT_FOUND", "保存先のプロジェクトが見つかりません。");
    }
    const state = this.assertRuntimeStateForProject(
      request.rootPath,
      request.state,
    );
    const savedAt = new Date().toISOString();
    this.records.set(
      runtimeKey(request.rootPath, request.slot),
      JSON.stringify({ version: RUNTIME_SAVE_VERSION, savedAt, state }),
    );
    return { slot: request.slot, savedAt };
  }

  async loadRuntimeState(request: RuntimeLoadRequest): Promise<RuntimeState> {
    const raw = this.records.get(runtimeKey(request.rootPath, request.slot));
    if (!raw) throw operationError("SAVE_NOT_FOUND", "セーブデータがありません。");
    return this.assertRuntimeStateForProject(
      request.rootPath,
      parseBrowserRuntimeSave(raw).state,
    );
  }

  async listRuntimeSaves(
    request: RuntimeSaveListRequest,
  ): Promise<RuntimeSaveSummary[]> {
    if (!this.records.has(mainKey(request.rootPath))) {
      throw operationError("PROJECT_NOT_FOUND", "保存先のプロジェクトが見つかりません。");
    }
    return RUNTIME_SAVE_SLOTS.flatMap((slot): RuntimeSaveSummary[] => {
      const raw = this.records.get(runtimeKey(request.rootPath, slot));
      if (!raw) return [];
      try {
        const saved = parseBrowserRuntimeSave(raw);
        const state = this.assertRuntimeStateForProject(
          request.rootPath,
          saved.state,
        );
        return [{
          slot,
          status: "ready",
          savedAt: saved.savedAt,
          currentSceneId: state.currentSceneId,
          historyCount: state.history.length,
        }];
      } catch {
        return [{
          slot,
          status: "invalid",
          errorMessage: "セーブデータの形式が不正です。",
        }];
      }
    });
  }

  async deleteRuntimeState(request: RuntimeLoadRequest): Promise<void> {
    this.records.delete(runtimeKey(request.rootPath, request.slot));
  }

  async loadChatHistory(request: ChatHistoryRequest): Promise<ChatMessage[]> {
    this.assertProjectId(request);
    const raw = this.records.get(chatHistoryKey(request.rootPath));
    return raw ? assertChatMessages(JSON.parse(raw)) : [];
  }

  async saveChatHistory(request: SaveChatHistoryRequest): Promise<void> {
    this.assertProjectId(request);
    this.records.set(
      chatHistoryKey(request.rootPath),
      JSON.stringify(assertChatMessages(request.messages)),
    );
  }

  async clearChatHistory(request: ChatHistoryRequest): Promise<void> {
    this.assertProjectId(request);
    this.records.delete(chatHistoryKey(request.rootPath));
  }

  async loadStoryBible(
    request: StoryBibleRequest,
    project: Project,
  ): Promise<StudioStoryBible> {
    this.assertProjectId(request);
    const raw = this.records.get(storyBibleKey(request.rootPath));
    return raw
      ? reconcileStoryBible(assertStoryBible(JSON.parse(raw)), project)
      : createEmptyStoryBible(project.id);
  }

  async saveStoryBible(
    request: SaveStoryBibleRequest,
    project: Project,
  ): Promise<StudioStoryBible> {
    this.assertProjectId(request);
    const bible = assertStoryBible(request.bible, project);
    this.records.set(storyBibleKey(request.rootPath), JSON.stringify(bible));
    return structuredClone(bible);
  }

  async buildWindowsGame(_request: BuildWindowsGameRequest): Promise<BuildReceipt> {
    throw operationError("TAURI_REQUIRED", "Windows向けBuildはデスクトップアプリで利用できます。");
  }

  private assertProjectId(request: ChatHistoryRequest): void {
    const raw = this.records.get(mainKey(request.rootPath));
    if (!raw) {
      throw operationError("PROJECT_NOT_FOUND", "保存先のプロジェクトが見つかりません。");
    }
    if (assertProject(JSON.parse(raw)).id !== request.projectId) {
      throw operationError("CHAT_PROJECT_MISMATCH", "会話履歴は別のProjectのデータです。");
    }
  }

  private assertRuntimeStateForProject(
    rootPath: string,
    input: unknown,
  ): RuntimeState {
    const raw = this.records.get(mainKey(rootPath));
    if (!raw) {
      throw operationError(
        "PROJECT_NOT_FOUND",
        "保存先のプロジェクトが見つかりません。",
      );
    }
    const project = assertProject(JSON.parse(raw));
    const state = assertRuntimeState(input);
    const resumed = resumeRuntimeState(project, state);
    if (!resumed.ok) {
      throw operationError(
        "INVALID_RUNTIME_STATE",
        resumed.error.message,
      );
    }
    return state;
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

function parseBrowserRuntimeSave(raw: string): {
  savedAt: string;
  state: unknown;
} {
  const parsed = JSON.parse(raw) as {
    version?: unknown;
    savedAt?: unknown;
    state?: unknown;
  };
  if (
    typeof parsed !== "object" ||
    parsed === null ||
    parsed.version !== RUNTIME_SAVE_VERSION ||
    typeof parsed.savedAt !== "string" ||
    !parsed.savedAt.trim() ||
    !("state" in parsed)
  ) {
    throw operationError("INVALID_RUNTIME_SAVE", "Runtime Saveの形式が不正です。");
  }
  return { savedAt: parsed.savedAt, state: parsed.state };
}

function chatHistoryKey(rootPath: string): string {
  return `${rootPath}::chat-history`;
}

function storyBibleKey(rootPath: string): string {
  return `${rootPath}::story-bible`;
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

export function assertRuntimeState(input: unknown): RuntimeState {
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
    !isRuntimePresentation(state.presentation) ||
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

function isRuntimePresentation(
  input: unknown,
): input is RuntimeState["presentation"] {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return false;
  }
  const presentation = input as {
    backgroundAssetId?: unknown;
    bgmAssetId?: unknown;
    portraits?: unknown;
  };
  const keys = Object.keys(presentation);
  return (
    keys.every((key) =>
      ["backgroundAssetId", "bgmAssetId", "portraits"].includes(key),
    ) &&
    (presentation.backgroundAssetId === undefined ||
      (typeof presentation.backgroundAssetId === "string" &&
        presentation.backgroundAssetId.trim().length > 0)) &&
    (presentation.bgmAssetId === undefined ||
      (typeof presentation.bgmAssetId === "string" &&
        presentation.bgmAssetId.trim().length > 0)) &&
    (presentation.portraits === undefined ||
      isRuntimePortraits(presentation.portraits))
  );
}

function isRuntimePortraits(input: unknown): boolean {
  if (!Array.isArray(input) || input.length > 3) return false;
  const characterIds = new Set<string>();
  const positions = new Set<string>();
  for (const candidate of input) {
    if (
      typeof candidate !== "object" ||
      candidate === null ||
      Array.isArray(candidate)
    ) {
      return false;
    }
    const portrait = candidate as Record<string, unknown>;
    if (
      !hasExactObjectKeys(
        portrait,
        ["characterId", "expression", "position"],
      ) ||
      typeof portrait.characterId !== "string" ||
      !portrait.characterId.trim() ||
      typeof portrait.expression !== "string" ||
      !portrait.expression.trim() ||
      (portrait.position !== "left" &&
        portrait.position !== "center" &&
        portrait.position !== "right") ||
      characterIds.has(portrait.characterId) ||
      positions.has(portrait.position)
    ) {
      return false;
    }
    characterIds.add(portrait.characterId);
    positions.add(portrait.position);
  }
  return true;
}

function hasExactObjectKeys(
  input: Record<string, unknown>,
  expected: string[],
): boolean {
  const keys = Object.keys(input).sort();
  const expectedKeys = [...expected].sort();
  return (
    keys.length === expectedKeys.length &&
    keys.every((key, index) => key === expectedKeys[index])
  );
}

export function assertRuntimeSaveSummaries(
  input: unknown,
): RuntimeSaveSummary[] {
  if (
    !Array.isArray(input) ||
    input.some(
      (summary) =>
        typeof summary !== "object" ||
        summary === null ||
        typeof summary.slot !== "string" ||
        !["ready", "invalid"].includes(summary.status) ||
        (summary.savedAt !== undefined &&
          typeof summary.savedAt !== "string") ||
        (summary.currentSceneId !== undefined &&
          typeof summary.currentSceneId !== "string") ||
        (summary.historyCount !== undefined &&
          (!Number.isInteger(summary.historyCount) ||
            summary.historyCount < 0)) ||
        (summary.errorMessage !== undefined &&
          typeof summary.errorMessage !== "string"),
    )
  ) {
    throw operationError(
      "INVALID_RUNTIME_SAVE_LIST",
      "Runtime Save一覧の形式が不正です。",
    );
  }
  return structuredClone(input as RuntimeSaveSummary[]);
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

function assertChatMessages(input: unknown): ChatMessage[] {
  if (
    !Array.isArray(input) ||
    input.length > CHAT_HISTORY_MAX_MESSAGES ||
    new TextEncoder().encode(JSON.stringify(input)).length > CHAT_HISTORY_MAX_BYTES ||
    input.some(
      (message) =>
        typeof message !== "object" ||
        message === null ||
        typeof message.id !== "string" ||
        !message.id.trim() ||
        !["user", "assistant"].includes(message.role) ||
        typeof message.content !== "string" ||
        !message.content.trim() ||
        message.content.length > CHAT_MESSAGE_MAX_CHARS ||
        typeof message.createdAt !== "string" ||
        !message.createdAt.trim() ||
        (message.commandLabel !== undefined &&
          (typeof message.commandLabel !== "string" ||
            !message.commandLabel.trim() ||
            message.commandLabel.length > CHAT_MESSAGE_LABEL_MAX_CHARS)),
    )
  ) {
    throw operationError("INVALID_CHAT_HISTORY", "会話履歴の形式が不正です。");
  }
  const messages = input as ChatMessage[];
  if (
    new Set(messages.map((message) => message.id)).size !== messages.length ||
    messages.some((message) => !isRfc3339Timestamp(message.createdAt))
  ) {
    throw operationError("INVALID_CHAT_HISTORY", "会話履歴の形式が不正です。");
  }
  return structuredClone(messages);
}

function isRfc3339Timestamp(value: string): boolean {
  return (
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) &&
    !Number.isNaN(Date.parse(value))
  );
}
