import { describe, expect, it } from "vitest";
import { assessBuildReadiness, canStartBuild } from "./build-readiness";
import { sampleProject } from "./sample-project";

describe("build readiness", () => {
  it("blocks errors and requires warning acknowledgement", () => {
    const missingStart = structuredClone(sampleProject);
    missingStart.story.startSceneId = null;
    const errorReadiness = assessBuildReadiness(missingStart);

    expect(errorReadiness.errors.map((finding) => finding.id)).toContain(
      "story.start.missing",
    );
    expect(canStartBuild(errorReadiness, true)).toBe(false);

    const warningProject = structuredClone(sampleProject);
    warningProject.story.scenes.push({
      id: "empty",
      title: "未完成",
      nodes: [],
    });
    const warningReadiness = assessBuildReadiness(warningProject);

    expect(warningReadiness.errors).toHaveLength(0);
    expect(warningReadiness.warnings.length).toBeGreaterThan(0);
    expect(canStartBuild(warningReadiness, false)).toBe(false);
    expect(canStartBuild(warningReadiness, true)).toBe(true);
  });

  it("blocks a portrait Stage with an invalid static reference", () => {
    const project = structuredClone(sampleProject);
    project.story.scenes[0].nodes.unshift({
      id: "invalid-portrait",
      type: "stage",
      action: {
        type: "portrait.show",
        characterId: "character-akari",
        expression: "missing",
        position: "center",
      },
    });

    const readiness = assessBuildReadiness(project);
    expect(readiness.errors).toContainEqual(
      expect.objectContaining({
        id: "asset.stage.portrait.invalid:scene-prologue:invalid-portrait",
      }),
    );
    expect(canStartBuild(readiness, true)).toBe(false);
  });
});
