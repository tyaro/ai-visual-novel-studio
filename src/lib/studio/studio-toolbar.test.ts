import { describe, expect, it } from "vitest";
import {
  getSaveStateLabel,
  type StudioAutosaveState,
  type StudioBusyAction,
} from "./studio-toolbar";

function label(
  action: StudioBusyAction = null,
  autosave: StudioAutosaveState = "idle",
  dirty = false,
  hasSession = true,
  native = true,
): string {
  return getSaveStateLabel(action, autosave, dirty, hasSession, native);
}

describe("getSaveStateLabel", () => {
  it("prioritizes an explicit save over autosave and dirty state", () => {
    expect(label("save", "error", true)).toBe("保存中…");
  });

  it.each([
    ["saving", "自動保存中…"],
    ["pending", "自動保存待ち"],
    ["saved", "自動保存済み"],
    ["error", "自動保存エラー"],
  ] as const)("labels the %s autosave state", (state, expected) => {
    expect(label(null, state, true)).toBe(expected);
  });

  it("labels a dirty session after autosave becomes idle", () => {
    expect(label(null, "idle", true)).toBe("未保存");
  });

  it("labels a clean persisted session", () => {
    expect(label()).toBe("保存済み");
  });

  it("distinguishes native and browser samples without a session", () => {
    expect(label(null, "idle", false, false, true)).toBe(
      "未保存のサンプル",
    );
    expect(label(null, "idle", false, false, false)).toBe(
      "サンプル表示中",
    );
  });
});
