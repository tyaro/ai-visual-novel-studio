import { invoke } from "@tauri-apps/api/core";
import { isTauriRuntime } from "../project/gateway";

export interface PlayerSettings {
  bgmVolume: number;
  voiceVolume: number;
  seVolume: number;
  autoDelayMs: number;
  skipUnread: boolean;
  fullscreen: boolean;
}

export interface ReadProgressRequest {
  projectId: string;
  nodeKeys: string[];
}

export interface PlayerSettingsGateway {
  readonly native: boolean;
  loadSettings(): Promise<PlayerSettings>;
  saveSettings(settings: PlayerSettings): Promise<PlayerSettings>;
  loadReadProgress(projectId: string): Promise<string[]>;
  saveReadProgress(request: ReadProgressRequest): Promise<string[]>;
  setWindowFullscreen(enabled: boolean): Promise<void>;
}

export const DEFAULT_PLAYER_SETTINGS: Readonly<PlayerSettings> = {
  bgmVolume: 0.7,
  voiceVolume: 1,
  seVolume: 1,
  autoDelayMs: 1_800,
  skipUnread: false,
  fullscreen: false,
};

const PLAYER_SETTINGS_STORAGE_KEY =
  "ai-visual-novel-studio:player-settings:v1";
const READ_PROGRESS_STORAGE_PREFIX =
  "ai-visual-novel-studio:read-progress:v1:";
const MAX_READ_NODE_KEYS = 100_000;
const MAX_READ_NODE_KEY_CHARS = 512;

let memorySettings = createDefaultPlayerSettings();
const memoryReadProgress = new Map<string, string[]>();

export function createDefaultPlayerSettings(): PlayerSettings {
  return { ...DEFAULT_PLAYER_SETTINGS };
}

export function createPlayerSettingsGateway(): PlayerSettingsGateway {
  return isTauriRuntime()
    ? new TauriPlayerSettingsGateway()
    : new BrowserPlayerSettingsGateway();
}

class TauriPlayerSettingsGateway implements PlayerSettingsGateway {
  readonly native = true;

  async loadSettings(): Promise<PlayerSettings> {
    return assertPlayerSettings(await invoke("load_player_settings"));
  }

  async saveSettings(settings: PlayerSettings): Promise<PlayerSettings> {
    return assertPlayerSettings(
      await invoke("save_player_settings", {
        settings: assertPlayerSettings(settings),
      }),
    );
  }

  async loadReadProgress(projectId: string): Promise<string[]> {
    assertReadProgressProjectId(projectId);
    return assertReadNodeKeys(
      await invoke("load_read_progress", { projectId }),
    );
  }

  async saveReadProgress(
    request: ReadProgressRequest,
  ): Promise<string[]> {
    assertReadProgressProjectId(request.projectId);
    return assertReadNodeKeys(
      await invoke("save_read_progress", {
        request: {
          projectId: request.projectId,
          nodeKeys: assertReadNodeKeys(request.nodeKeys),
        },
      }),
    );
  }

  async setWindowFullscreen(enabled: boolean): Promise<void> {
    await invoke("set_runtime_fullscreen", { enabled });
  }
}

export class BrowserPlayerSettingsGateway implements PlayerSettingsGateway {
  readonly native = false;

  async loadSettings(): Promise<PlayerSettings> {
    const storage = getBrowserStorage();
    if (storage) {
      try {
        const raw = storage.getItem(PLAYER_SETTINGS_STORAGE_KEY);
        if (raw) {
          const envelope = JSON.parse(raw) as {
            version?: unknown;
            settings?: unknown;
          };
          if (envelope.version === 1) {
            memorySettings = assertPlayerSettings(envelope.settings);
          } else {
            memorySettings = createDefaultPlayerSettings();
          }
        }
      } catch {
        memorySettings = createDefaultPlayerSettings();
      }
    }
    return structuredClone(memorySettings);
  }

  async saveSettings(settings: PlayerSettings): Promise<PlayerSettings> {
    memorySettings = assertPlayerSettings(settings);
    try {
      getBrowserStorage()?.setItem(
        PLAYER_SETTINGS_STORAGE_KEY,
        JSON.stringify({ version: 1, settings: memorySettings }),
      );
    } catch {
      // The in-memory copy remains available when storage is blocked or full.
    }
    return structuredClone(memorySettings);
  }

  async loadReadProgress(projectId: string): Promise<string[]> {
    assertReadProgressProjectId(projectId);
    const storage = getBrowserStorage();
    if (storage) {
      try {
        const raw = storage.getItem(readProgressStorageKey(projectId));
        if (raw) {
          const envelope = JSON.parse(raw) as {
            version?: unknown;
            projectId?: unknown;
            nodeKeys?: unknown;
          };
          if (envelope.version === 1 && envelope.projectId === projectId) {
            memoryReadProgress.set(
              projectId,
              assertReadNodeKeys(envelope.nodeKeys),
            );
          } else {
            memoryReadProgress.set(projectId, []);
          }
        }
      } catch {
        memoryReadProgress.set(projectId, []);
      }
    }
    return structuredClone(memoryReadProgress.get(projectId) ?? []);
  }

  async saveReadProgress(
    request: ReadProgressRequest,
  ): Promise<string[]> {
    assertReadProgressProjectId(request.projectId);
    const nodeKeys = assertReadNodeKeys(request.nodeKeys);
    memoryReadProgress.set(request.projectId, nodeKeys);
    try {
      getBrowserStorage()?.setItem(
        readProgressStorageKey(request.projectId),
        JSON.stringify({
          version: 1,
          projectId: request.projectId,
          nodeKeys,
        }),
      );
    } catch {
      // The in-memory copy remains available when storage is blocked or full.
    }
    return structuredClone(nodeKeys);
  }

  async setWindowFullscreen(enabled: boolean): Promise<void> {
    if (typeof document === "undefined") {
      throw new Error("この環境では全画面を利用できません。");
    }
    if (enabled) {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      }
      await waitForFullscreenState();
      if (document.fullscreenElement !== document.documentElement) {
        throw new Error("ブラウザーが全画面表示を許可しませんでした。");
      }
      return;
    }
    if (document.fullscreenElement) await document.exitFullscreen();
    await waitForFullscreenState();
    if (document.fullscreenElement) {
      throw new Error("ブラウザーが全画面解除を完了できませんでした。");
    }
  }
}

export async function setElementFullscreen(
  element: HTMLElement,
  enabled: boolean,
): Promise<void> {
  if (enabled) {
    if (!document.fullscreenElement) await element.requestFullscreen();
    await waitForFullscreenState();
    if (document.fullscreenElement !== element) {
      throw new Error("ブラウザーが全画面表示を許可しませんでした。");
    }
    return;
  }
  if (document.fullscreenElement) await document.exitFullscreen();
  await waitForFullscreenState();
  if (document.fullscreenElement) {
    throw new Error("ブラウザーが全画面解除を完了できませんでした。");
  }
}

export function readNodeKey(sceneId: string, nodeId: string): string {
  return JSON.stringify([sceneId, nodeId]);
}

export function assertPlayerSettings(input: unknown): PlayerSettings {
  if (typeof input !== "object" || input === null) {
    throw new Error("Player Settingsの形式が不正です。");
  }
  const settings = input as Partial<PlayerSettings>;
  if (
    !isVolume(settings.bgmVolume) ||
    !isVolume(settings.voiceVolume) ||
    !isVolume(settings.seVolume) ||
    !Number.isInteger(settings.autoDelayMs) ||
    (settings.autoDelayMs ?? 0) < 500 ||
    (settings.autoDelayMs ?? 0) > 5_000 ||
    typeof settings.skipUnread !== "boolean" ||
    typeof settings.fullscreen !== "boolean"
  ) {
    throw new Error("Player Settingsの値が不正です。");
  }
  return structuredClone(settings as PlayerSettings);
}

export function assertReadNodeKeys(input: unknown): string[] {
  if (
    !Array.isArray(input) ||
    input.length > MAX_READ_NODE_KEYS ||
    input.some(
      (nodeKey) =>
        typeof nodeKey !== "string" ||
        !nodeKey.trim() ||
        [...nodeKey].length > MAX_READ_NODE_KEY_CHARS,
    )
  ) {
    throw new Error("既読台帳の形式が不正です。");
  }
  return [...new Set(input.map((nodeKey) => nodeKey.trim()))].sort();
}

function assertReadProgressProjectId(projectId: string): void {
  if (!projectId.trim() || [...projectId].length > 512) {
    throw new Error("既読台帳のProject IDが不正です。");
  }
}

function isVolume(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= 1
  );
}

function getBrowserStorage(): Storage | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

function readProgressStorageKey(projectId: string): string {
  return `${READ_PROGRESS_STORAGE_PREFIX}${encodeURIComponent(projectId)}`;
}

function waitForFullscreenState(): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, 300));
}
