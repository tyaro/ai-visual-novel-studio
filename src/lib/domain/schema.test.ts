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

  it("accepts SE Assets and the eight strict Stage Action shapes", () => {
    const input = structuredClone(sampleProject);
    input.assets.push({
      id: "asset-se",
      type: "se",
      name: "SE",
      relativePath: "assets/se/chime.ogg",
    });
    input.story.scenes[0].nodes.unshift(
      {
        id: "stage-clear",
        type: "stage",
        action: { type: "background.set", assetId: null },
      },
      {
        id: "stage-bgm",
        type: "stage",
        action: {
          type: "bgm.play",
          assetId: "asset-akari-prologue-voice",
        },
      },
      {
        id: "stage-stop",
        type: "stage",
        action: { type: "bgm.stop" },
      },
      {
        id: "stage-se",
        type: "stage",
        action: { type: "se.play", assetId: "asset-se" },
      },
      {
        id: "stage-portrait-show",
        type: "stage",
        action: {
          type: "portrait.show",
          characterId: "character-akari",
          expression: "smile",
          position: "center",
        },
      },
      {
        id: "stage-portrait-hide",
        type: "stage",
        action: {
          type: "portrait.hide",
          characterId: "character-akari",
        },
      },
      {
        id: "stage-portrait-move",
        type: "stage",
        action: {
          type: "portrait.move",
          characterId: "character-akari",
          position: "left",
        },
      },
      {
        id: "stage-portrait-expression",
        type: "stage",
        action: {
          type: "portrait.expression",
          characterId: "character-akari",
          expression: "smile",
        },
      },
      {
        id: "stage-fade-out",
        type: "stage",
        action: { type: "fade.out", durationMs: 500 },
      },
      {
        id: "stage-fade-in",
        type: "stage",
        action: { type: "fade.in", durationMs: 0 },
      },
      {
        id: "stage-wait",
        type: "stage",
        action: { type: "wait", durationMs: 1000 },
      },
    );
    expect(parseProject(input)).toMatchObject({ ok: true });

    const malformed = structuredClone(input) as unknown as {
      story: {
        scenes: Array<{
          nodes: Array<Record<string, unknown>>;
        }>;
      };
    };
    malformed.story.scenes[0].nodes[0].action = {
      type: "background.set",
    };
    expect(parseProject(malformed)).toMatchObject({ ok: false });

    malformed.story.scenes[0].nodes[0].action = {
      type: "portrait.show",
      characterId: "character-akari",
      expression: "smile",
      position: "top",
    };
    expect(parseProject(malformed)).toMatchObject({ ok: false });

    malformed.story.scenes[0].nodes[0].action = {
      type: "portrait.hide",
      characterId: "character-akari",
      extra: true,
    };
    expect(parseProject(malformed)).toMatchObject({ ok: false });

    for (const action of [
      {
        type: "portrait.show",
        characterId: "",
        expression: "smile",
        position: "center",
      },
      {
        type: "portrait.show",
        characterId: "character-akari",
        expression: "",
        position: "center",
      },
      { type: "portrait.hide", characterId: "" },
      { type: "portrait.move", characterId: "", position: "left" },
      {
        type: "portrait.expression",
        characterId: "",
        expression: "smile",
      },
      {
        type: "portrait.expression",
        characterId: "character-akari",
        expression: "",
      },
    ]) {
      malformed.story.scenes[0].nodes[0].action = action;
      expect(parseProject(malformed)).toMatchObject({ ok: false });
    }
  });
});
