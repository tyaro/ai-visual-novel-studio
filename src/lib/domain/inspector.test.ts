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
});
