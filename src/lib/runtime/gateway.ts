import { invoke } from "@tauri-apps/api/core";
import { assertProject } from "../domain/schema";
import type { RuntimeSaveSummary, RuntimeState } from "../domain/types";
import {
  assertRuntimeSaveSummaries,
  assertRuntimeState,
  isTauriRuntime,
} from "../project/gateway";
import { RUNTIME_SAVE_SLOTS, RUNTIME_SAVE_VERSION } from "./saves";
import type {
  GameProgressLoadRequest,
  GameProgressListRequest,
  GameProgressReceipt,
  GameProgressRequest,
  GameRuntimeGateway,
  LaunchContext,
} from "./types";

export async function getLaunchContext(): Promise<LaunchContext> {
  if (!isTauriRuntime()) {
    if (
      import.meta.env.DEV &&
      typeof window !== "undefined" &&
      new URLSearchParams(window.location.search).get("gameRuntimeDemo") === "sample"
    ) {
      const sample = await import("../../../examples/spring-memory-15min/project.json");
      return { mode: "game", project: assertProject(sample.default) };
    }
    return { mode: "editor" };
  }
  const input = await invoke("get_launch_context");
  if (typeof input !== "object" || input === null) {
    throw new Error("起動情報の形式が不正です。");
  }
  const context = input as Partial<LaunchContext>;
  if (context.mode !== "editor" && context.mode !== "game") {
    throw new Error("起動モードを判定できません。");
  }
  if (context.mode === "game") {
    return { mode: "game", project: assertProject(context.project) };
  }
  return { mode: "editor" };
}

export function createGameRuntimeGateway(): GameRuntimeGateway {
  return isTauriRuntime()
    ? new TauriGameRuntimeGateway()
    : new BrowserGameRuntimeGateway();
}

class TauriGameRuntimeGateway implements GameRuntimeGateway {
  loadAsset(relativePath: string): Promise<string> {
    return invoke<string>("load_game_asset", { relativePath });
  }

  saveProgress(request: GameProgressRequest): Promise<GameProgressReceipt> {
    return invoke<GameProgressReceipt>("save_game_progress", { request });
  }

  async loadProgress(
    request: GameProgressLoadRequest,
  ): Promise<RuntimeState> {
    return assertRuntimeState(await invoke("load_game_progress", { request }));
  }

  async listProgress(
    request: GameProgressListRequest,
  ): Promise<RuntimeSaveSummary[]> {
    return assertRuntimeSaveSummaries(
      await invoke("list_game_progress", { request }),
    );
  }

  async deleteProgress(request: GameProgressLoadRequest): Promise<void> {
    await invoke("delete_game_progress", { request });
  }
}

interface BrowserGameSave {
  version: number;
  savedAt: string;
  state: RuntimeState;
}

const browserGameSaves = new Map<string, BrowserGameSave>();

export class BrowserGameRuntimeGateway implements GameRuntimeGateway {
  async loadAsset(_relativePath: string): Promise<string> {
    throw new Error("ブラウザーデモではパッケージ内アセットを読み込めません。");
  }

  async saveProgress(
    request: GameProgressRequest,
  ): Promise<GameProgressReceipt> {
    const savedAt = new Date().toISOString();
    browserGameSaves.set(gameSaveKey(request.projectId, request.slot), {
      version: RUNTIME_SAVE_VERSION,
      savedAt,
      state: assertRuntimeState(request.state),
    });
    return { slot: request.slot, savedAt };
  }

  async loadProgress(
    request: GameProgressLoadRequest,
  ): Promise<RuntimeState> {
    const saved = browserGameSaves.get(
      gameSaveKey(request.projectId, request.slot),
    );
    if (!saved) throw new Error("セーブデータがありません。");
    if (saved.version !== RUNTIME_SAVE_VERSION) {
      throw new Error("このセーブデータのversionは読み込めません。");
    }
    return structuredClone(saved.state);
  }

  async listProgress(
    request: GameProgressListRequest,
  ): Promise<RuntimeSaveSummary[]> {
    return RUNTIME_SAVE_SLOTS.flatMap((slot): RuntimeSaveSummary[] => {
      const saved = browserGameSaves.get(
        gameSaveKey(request.projectId, slot),
      );
      return saved?.version === RUNTIME_SAVE_VERSION
        ? [{
            slot,
            status: "ready",
            savedAt: saved.savedAt,
            currentSceneId: saved.state.currentSceneId,
            historyCount: saved.state.history.length,
          }]
        : saved
          ? [{
              slot,
              status: "invalid",
              errorMessage: "セーブデータの形式が不正です。",
            }]
          : [];
    });
  }

  async deleteProgress(request: GameProgressLoadRequest): Promise<void> {
    browserGameSaves.delete(gameSaveKey(request.projectId, request.slot));
  }
}

function gameSaveKey(projectId: string, slot: string): string {
  return `${projectId}::${slot}`;
}
