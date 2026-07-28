import type { RuntimeState } from "../domain/types";
import type { RuntimeFrame } from "./engine";
import type { PlayerSettings } from "./player-settings";
import { readNodeKey } from "./player-settings";

export type RuntimePlaybackMode = "manual" | "auto" | "skip";

export type PlaybackDecision =
  | { action: "none" }
  | { action: "advance"; delayMs: number }
  | { action: "stop-skip"; reason: "unread" | "boundary" };

export const SKIP_DELAY_MS = 80;

export function decidePlayback(input: {
  mode: RuntimePlaybackMode;
  frame: RuntimeFrame | null;
  state: RuntimeState | null;
  settings: PlayerSettings;
  readNodeKeys: ReadonlySet<string>;
  textComplete: boolean;
  blocked: boolean;
}): PlaybackDecision {
  if (
    input.mode === "manual" ||
    input.blocked ||
    !input.frame ||
    !input.state
  ) {
    return { action: "none" };
  }

  if (input.frame.type !== "text") {
    return input.mode === "skip"
      ? { action: "stop-skip", reason: "boundary" }
      : { action: "none" };
  }

  if (input.mode === "auto") {
    return input.textComplete
      ? { action: "advance", delayMs: input.settings.autoDelayMs }
      : { action: "none" };
  }

  const wasRead = input.readNodeKeys.has(
    readNodeKey(input.frame.sceneId, input.frame.nodeId),
  );
  if (!wasRead && !input.settings.skipUnread) {
    return { action: "stop-skip", reason: "unread" };
  }
  return { action: "advance", delayMs: SKIP_DELAY_MS };
}
