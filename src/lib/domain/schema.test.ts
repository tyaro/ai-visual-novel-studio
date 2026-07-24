import { describe, expect, it } from "vitest";
import { sampleProject } from "./sample-project";
import { parseProject } from "./schema";

describe("Project JSON Schema", () => {
  it("accepts the TypeScript sample project", () => {
    expect(parseProject(sampleProject)).toMatchObject({ ok: true });
  });

  it("rejects an unknown schema version", () => {
    const input = { ...structuredClone(sampleProject), schemaVersion: 99 };
    expect(parseProject(input)).toMatchObject({ ok: false });
  });

  it("rejects an asset without a relative path", () => {
    const input = structuredClone(sampleProject) as unknown as {
      assets: Array<Record<string, unknown>>;
    };
    delete input.assets[0].relativePath;
    expect(parseProject(input)).toMatchObject({ ok: false });
  });
});
