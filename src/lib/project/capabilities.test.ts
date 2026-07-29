import { describe, expect, it } from "vitest";
import { getStudioCapabilities } from "./capabilities";

describe("getStudioCapabilities", () => {
  it("describes the native desktop capabilities", () => {
    const capabilities = getStudioCapabilities(true);

    expect(capabilities.surface).toBe("desktop");
    expect(capabilities.projectStorageLabel).toBe("保存先");
    expect(capabilities.assetImportAvailable).toBe(true);
    expect(capabilities.windowsBuildAvailable).toBe(true);
    expect(capabilities.newProjectDescription).toContain("通常のフォルダ");
  });

  it("describes browser storage as a temporary demo", () => {
    const capabilities = getStudioCapabilities(false);

    expect(capabilities.surface).toBe("browser-demo");
    expect(capabilities.projectStorageLabel).toBe("デモ保存先");
    expect(capabilities.assetImportAvailable).toBe(false);
    expect(capabilities.windowsBuildAvailable).toBe(false);
    expect(capabilities.newProjectDescription).toContain("一時Project");
    expect(capabilities.newProjectDescription).not.toContain("通常のフォルダ");
    expect(capabilities.saveSuccessMessage).toContain("一時保存");
  });
});
