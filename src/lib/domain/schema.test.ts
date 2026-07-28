import { describe, expect, it } from "vitest";
import { sampleProject } from "./sample-project";
import { parseProject } from "./schema";

describe("Project JSON Schema", () => {
  it("accepts the TypeScript sample project", () => {
    expect(parseProject(sampleProject)).toMatchObject({ ok: true });
  });

  it("rejects v1 projects", () => {
    const input = { ...structuredClone(sampleProject), schemaVersion: 1 };
    expect(parseProject(input)).toMatchObject({ ok: false });
  });

  it("accepts a Jump Node and requires its target scene", () => {
    const input = structuredClone(sampleProject);
    input.story.scenes[0].nodes.push({
      id: "jump-home",
      type: "jump",
      targetSceneId: "scene-prologue",
    });
    expect(parseProject(input)).toMatchObject({ ok: true });

    const jump = input.story.scenes[0].nodes.at(-1) as unknown as Record<string, unknown>;
    delete jump.targetSceneId;
    expect(parseProject(input)).toMatchObject({ ok: false });
  });

  it("accepts Branch Nodes with bounded compound conditions", () => {
    const input = structuredClone(sampleProject);
    input.variables.push({
      id: "flag",
      name: "フラグ",
      type: "boolean",
      initialValue: true,
      description: "",
    });
    input.story.scenes[0].nodes.push({
      id: "branch-home",
      type: "branch",
      condition: {
        operator: "and",
        conditions: [
          { variableId: "flag", operator: "eq", value: true },
          { variableId: "flag", operator: "neq", value: false },
        ],
      },
      trueSceneId: "scene-prologue",
      falseSceneId: "scene-prologue",
    });
    expect(parseProject(input)).toMatchObject({ ok: true });

    const branch = input.story.scenes[0].nodes.at(-1);
    if (
      !branch ||
      branch.type !== "branch" ||
      !("conditions" in branch.condition)
    ) {
      throw new Error("branch group fixture expected");
    }
    branch.condition.conditions.pop();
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
