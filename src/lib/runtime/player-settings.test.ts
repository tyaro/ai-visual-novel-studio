import { describe, expect, it } from "vitest";
import {
  assertPlayerSettings,
  BrowserPlayerSettingsGateway,
  createDefaultPlayerSettings,
  readNodeKey,
} from "./player-settings";

describe("player settings", () => {
  it("uses safe defaults and validates bounded values", () => {
    expect(createDefaultPlayerSettings()).toEqual({
      bgmVolume: 0.7,
      voiceVolume: 1,
      seVolume: 1,
      autoDelayMs: 1_800,
      skipUnread: false,
      fullscreen: false,
    });
    expect(() =>
      assertPlayerSettings({
        ...createDefaultPlayerSettings(),
        bgmVolume: 1.1,
      }),
    ).toThrow("Player Settings");
  });

  it("persists browser settings and project-scoped read progress in memory", async () => {
    const gateway = new BrowserPlayerSettingsGateway();
    const settings = {
      ...createDefaultPlayerSettings(),
      voiceVolume: 0.4,
      skipUnread: true,
    };
    await gateway.saveSettings(settings);
    await gateway.saveReadProgress({
      projectId: "project-a",
      nodeKeys: [
        readNodeKey("scene-2", "node-2"),
        readNodeKey("scene-1", "node-1"),
        readNodeKey("scene-2", "node-2"),
      ],
    });

    await expect(gateway.loadSettings()).resolves.toEqual(settings);
    await expect(gateway.loadReadProgress("project-a")).resolves.toEqual([
      readNodeKey("scene-1", "node-1"),
      readNodeKey("scene-2", "node-2"),
    ]);
    await expect(gateway.loadReadProgress("project-b")).resolves.toEqual([]);
  });
});
