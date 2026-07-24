import { invoke } from "@tauri-apps/api/core";
import { assertProject } from "../domain/schema";
import type { RuntimeState } from "../domain/types";
import { isTauriRuntime } from "../project/gateway";
import type {
  GameProgressLoadRequest,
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
  return {
    loadAsset(relativePath: string): Promise<string> {
      return invoke<string>("load_game_asset", { relativePath });
    },
    saveProgress(request: GameProgressRequest): Promise<GameProgressReceipt> {
      return invoke<GameProgressReceipt>("save_game_progress", { request });
    },
    loadProgress(request: GameProgressLoadRequest): Promise<RuntimeState> {
      return invoke<RuntimeState>("load_game_progress", { request });
    },
  };
}
