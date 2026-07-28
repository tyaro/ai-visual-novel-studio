import { describe, expect, it } from "vitest";
import type { RuntimeState } from "../domain/types";
import type { RuntimeFrame } from "./engine";
import {
  createDefaultPlayerSettings,
  readNodeKey,
} from "./player-settings";
import { decidePlayback, SKIP_DELAY_MS } from "./playback";

const state: RuntimeState = {
  currentSceneId: "scene-start",
  nodeIndex: 0,
  variables: {},
  history: [],
  presentation: {},
};
const frame: RuntimeFrame = {
  type: "text",
  sceneId: "scene-start",
  sceneTitle: "Start",
  nodeId: "node-1",
  text: "本文",
};

describe("runtime playback decisions", () => {
  it("waits for completed text before Auto advances", () => {
    const settings = createDefaultPlayerSettings();
    expect(
      decidePlayback({
        mode: "auto",
        frame,
        state,
        settings,
        readNodeKeys: new Set(),
        textComplete: false,
        blocked: false,
      }),
    ).toEqual({ action: "none" });
    expect(
      decidePlayback({
        mode: "auto",
        frame,
        state,
        settings,
        readNodeKeys: new Set(),
        textComplete: true,
        blocked: false,
      }),
    ).toEqual({ action: "advance", delayMs: settings.autoDelayMs });
  });

  it("stops safe Skip at unread text and advances known text", () => {
    const settings = createDefaultPlayerSettings();
    expect(
      decidePlayback({
        mode: "skip",
        frame,
        state,
        settings,
        readNodeKeys: new Set(),
        textComplete: false,
        blocked: false,
      }),
    ).toEqual({ action: "stop-skip", reason: "unread" });
    expect(
      decidePlayback({
        mode: "skip",
        frame,
        state,
        settings,
        readNodeKeys: new Set([
          readNodeKey(frame.sceneId, frame.nodeId),
        ]),
        textComplete: false,
        blocked: false,
      }),
    ).toEqual({ action: "advance", delayMs: SKIP_DELAY_MS });
  });

  it("pauses overlays and never advances choice frames", () => {
    const settings = createDefaultPlayerSettings();
    expect(
      decidePlayback({
        mode: "auto",
        frame,
        state,
        settings,
        readNodeKeys: new Set(),
        textComplete: true,
        blocked: true,
      }),
    ).toEqual({ action: "none" });
    expect(
      decidePlayback({
        mode: "skip",
        frame: {
          type: "choice",
          sceneId: "scene-start",
          sceneTitle: "Start",
          nodeId: "choice-1",
          choices: [],
        },
        state,
        settings,
        readNodeKeys: new Set(),
        textComplete: true,
        blocked: false,
      }),
    ).toEqual({ action: "stop-skip", reason: "boundary" });
  });
});
