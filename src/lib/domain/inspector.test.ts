import { describe, expect, it } from "vitest";
import { sampleProject } from "./sample-project";
import { inspectProject } from "./inspector";
import type { Project } from "./types";

describe("inspectProject", () => {
  it("finds missing start, empty scenes, duplicate names, and unused variables", () => {
    const project: Project = {
      ...structuredClone(sampleProject),
      characters: [
        ...structuredClone(sampleProject.characters),
        {
          ...structuredClone(sampleProject.characters[0]),
          id: "character-duplicate",
        },
      ],
      story: {
        startSceneId: null,
        scenes: [
          ...structuredClone(sampleProject.story.scenes),
          { id: "scene-empty", title: "空", nodes: [] },
        ],
      },
      variables: [
        {
          id: "variable-unused",
          name: "未使用",
          type: "boolean",
          initialValue: false,
          description: "",
        },
      ],
    };

    const ids = inspectProject(project).map((finding) => finding.id);
    expect(ids).toContain("story.start.missing");
    expect(ids).toContain("story.scene.empty:scene-empty");
    expect(ids.some((id) => id.startsWith("consistency.duplicate-name:character"))).toBe(true);
    expect(ids).toContain("variable.unused:variable-unused");
  });

  it("detects unreachable scenes and scenes with no path to an ending", () => {
    const project = structuredClone(sampleProject);
    project.story.scenes.push({
      id: "scene-loop",
      title: "終わらない部屋",
      nodes: [
        {
          id: "node-loop",
          type: "choice",
          choices: [{ id: "choice-loop", label: "戻る", targetSceneId: "scene-loop" }],
        },
      ],
    });

    const findings = inspectProject(project);
    expect(findings.some((finding) => finding.id === "story.scene.unreachable:scene-loop")).toBe(
      true,
    );
    expect(
      findings.some((finding) => finding.id === "story.scene.no-ending-path:scene-loop"),
    ).toBe(true);
  });

  it("reports missing portrait once before expression-specific findings", () => {
    const project = structuredClone(sampleProject);
    project.characters[0].portraits = [];
    const findings = inspectProject(project);
    expect(
      findings.filter((finding) => finding.id.startsWith("asset.portrait.missing:")),
    ).toHaveLength(1);
    expect(
      findings.filter((finding) => finding.id.startsWith("asset.expression.missing:")),
    ).toHaveLength(0);
  });

  it("does not require portraits for characters referenced only by hide or move", () => {
    const project = structuredClone(sampleProject);
    project.characters.push({
      id: "character-stage-only",
      name: "退場役",
      role: "supporting",
      summary: "",
      traits: [],
      portraits: [],
    });
    project.story.scenes[0].nodes.unshift(
      {
        id: "stage-hide-only",
        type: "stage",
        action: {
          type: "portrait.hide",
          characterId: "character-stage-only",
        },
      },
      {
        id: "stage-move-only",
        type: "stage",
        action: {
          type: "portrait.move",
          characterId: "character-stage-only",
          position: "left",
        },
      },
    );

    expect(
      inspectProject(project).some(
        (finding) =>
          finding.id === "asset.portrait.missing:character-stage-only",
      ),
    ).toBe(false);
  });

  it("reports a precise missing portrait warning for show actions", () => {
    const project = structuredClone(sampleProject);
    project.characters.push({
      id: "character-show-only",
      name: "表示役",
      role: "supporting",
      summary: "",
      traits: [],
      portraits: [],
    });
    project.story.scenes[0].nodes.unshift({
      id: "stage-show-only",
      type: "stage",
      action: {
        type: "portrait.show",
        characterId: "character-show-only",
        expression: "smile",
        position: "left",
      },
    });

    expect(inspectProject(project)).toContainEqual(
      expect.objectContaining({
        id: "asset.portrait.missing:character-show-only",
        message:
          "立ち絵の表示・表情変更演出で使われていますが、立ち絵が1件もありません。",
      }),
    );
  });

  it("uses Jump transitions for reachability and ending paths", () => {
    const project = structuredClone(sampleProject);
    project.story.scenes = [
      {
        id: "scene-start",
        title: "開始",
        nodes: [
          { id: "jump-ending", type: "jump", targetSceneId: "scene-ending" },
          { id: "after-jump", type: "narration", text: "到達しない" },
        ],
      },
      {
        id: "scene-ending",
        title: "終幕",
        nodes: [{ id: "end", type: "end", endingName: "完" }],
      },
    ];
    project.story.startSceneId = "scene-start";

    const findings = inspectProject(project);

    expect(
      findings.some((finding) => finding.id === "story.scene.unreachable:scene-ending"),
    ).toBe(false);
    expect(
      findings.some((finding) => finding.id === "story.scene.no-ending-path:scene-start"),
    ).toBe(false);
    expect(
      findings.some(
        (finding) =>
          finding.id ===
          "story.node.unreachable-after-jump:scene-start:jump-ending",
      ),
    ).toBe(true);
  });

  it("does not count an End Node after Jump as an ending path", () => {
    const project = structuredClone(sampleProject);
    project.story.scenes = [
      {
        id: "scene-loop",
        title: "循環",
        nodes: [
          { id: "jump-loop", type: "jump", targetSceneId: "scene-loop" },
          { id: "unreachable-end", type: "end", endingName: "偽の終幕" },
        ],
      },
    ];
    project.story.startSceneId = "scene-loop";

    const ids = inspectProject(project).map((finding) => finding.id);

    expect(ids).toContain("story.scene.no-ending-path:scene-loop");
    expect(ids).toContain(
      "story.node.unreachable-after-jump:scene-loop:jump-loop",
    );
  });

  it("uses both Branch targets and compound-condition variables", () => {
    const project = structuredClone(sampleProject);
    project.variables = [
      {
        id: "affection",
        name: "好感度",
        type: "number",
        initialValue: 0,
        description: "",
      },
      {
        id: "promise-kept",
        name: "約束",
        type: "boolean",
        initialValue: false,
        description: "",
      },
    ];
    project.story.scenes = [
      {
        id: "scene-start",
        title: "開始",
        nodes: [
          {
            id: "branch-ending",
            type: "branch",
            condition: {
              operator: "and",
              conditions: [
                { variableId: "affection", operator: "gte", value: 2 },
                {
                  variableId: "promise-kept",
                  operator: "eq",
                  value: true,
                },
              ],
            },
            trueSceneId: "scene-good",
            falseSceneId: "scene-bad",
          },
          { id: "after-branch", type: "end", endingName: "到達不能END" },
        ],
      },
      {
        id: "scene-good",
        title: "約束",
        nodes: [{ id: "end-good", type: "end", endingName: "約束END" }],
      },
      {
        id: "scene-bad",
        title: "別れ",
        nodes: [{ id: "end-bad", type: "end", endingName: "別れEND" }],
      },
    ];
    project.story.startSceneId = "scene-start";

    const ids = inspectProject(project).map((finding) => finding.id);

    expect(ids).not.toContain("story.scene.unreachable:scene-good");
    expect(ids).not.toContain("story.scene.unreachable:scene-bad");
    expect(ids).not.toContain("story.scene.no-ending-path:scene-start");
    expect(ids).toContain(
      "story.node.unreachable-after-branch:scene-start:branch-ending",
    );
    expect(ids).not.toContain("variable.unused:affection");
    expect(ids).not.toContain("variable.unused:promise-kept");
  });

  it("uses Runtime terminal rules for Choice, End, and implicit endings", () => {
    const project = structuredClone(sampleProject);
    project.story.startSceneId = "scene-start";
    project.story.scenes = [
      {
        id: "scene-start",
        title: "開始",
        nodes: [
          {
            id: "choice-route",
            type: "choice",
            choices: [
              {
                id: "to-implicit",
                label: "進む",
                targetSceneId: "scene-implicit",
              },
            ],
          },
          { id: "end-after-choice", type: "end", endingName: "到達不能" },
        ],
      },
      {
        id: "scene-implicit",
        title: "余韻",
        nodes: [{ id: "last-line", type: "narration", text: "おわり" }],
      },
    ];

    const ids = inspectProject(project).map((finding) => finding.id);

    expect(ids).toContain(
      "story.node.unreachable-after-choice:scene-start:choice-route",
    );
    expect(ids).not.toContain("story.scene.no-ending-path:scene-start");
    expect(ids).not.toContain("story.scene.no-ending-path:scene-implicit");
  });

  it("reports an invalid Stage Asset as a build-blocking error", () => {
    const project = structuredClone(sampleProject);
    project.story.scenes[0].nodes.unshift({
      id: "stage-invalid-se",
      type: "stage",
      action: {
        type: "se.play",
        assetId: "asset-akari-prologue-voice",
      },
    });

    expect(inspectProject(project)).toContainEqual(
      expect.objectContaining({
        id: "asset.stage.invalid:scene-prologue:stage-invalid-se",
        severity: "error",
        category: "asset",
      }),
    );
  });

  it("reports invalid portrait Stage references without treating absent move as dynamic error", () => {
    const project = structuredClone(sampleProject);
    project.story.scenes[0].nodes.unshift(
      {
        id: "stage-invalid-portrait",
        type: "stage",
        action: {
          type: "portrait.expression",
          characterId: "character-akari",
          expression: "missing",
        },
      },
      {
        id: "stage-valid-move",
        type: "stage",
        action: {
          type: "portrait.move",
          characterId: "character-akari",
          position: "left",
        },
      },
    );

    const findings = inspectProject(project);
    expect(findings).toContainEqual(
      expect.objectContaining({
        id: "asset.stage.portrait.invalid:scene-prologue:stage-invalid-portrait",
        severity: "error",
      }),
    );
    expect(
      findings.some((finding) => finding.id.includes("stage-valid-move")),
    ).toBe(false);
  });
});
