import { describe, expect, it } from "vitest";
import { getLaunchContext } from "./gateway";

describe("runtime launch gateway", () => {
  it("uses editor mode for the browser development environment", async () => {
    await expect(getLaunchContext()).resolves.toEqual({ mode: "editor" });
  });
});
