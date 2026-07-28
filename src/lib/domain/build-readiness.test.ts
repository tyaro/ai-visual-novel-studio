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
});
