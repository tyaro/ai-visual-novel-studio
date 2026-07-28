import { describe, expect, it } from "vitest";
import { analyzeBranching } from "./branch-analysis";
import { sampleProject } from "./sample-project";

describe("analyzeBranching", () => {
  it("lists shortest routes, implicit endings, unreachable endings, and cycles", () => {
    const project = structuredClone(sampleProject);
    project.story.startSceneId = "start";
    project.story.scenes = [
      {
        id: "start",
        title: "開始",
        nodes: [
          {
            id: "branch",
            type: "branch",
            condition: { variableId: "flag", operator: "eq", value: true },
            trueSceneId: "middle",
            falseSceneId: "implicit",
          },
        ],
      },
      {
        id: "middle",
        title: "中継",
        nodes: [
          {
            id: "choice",
            type: "choice",
            choices: [
              { id: "to-good", label: "進む", targetSceneId: "good" },
              { id: "to-loop", label: "戻る", targetSceneId: "start" },
            ],
          },
        ],
      },
      {
        id: "good",
        title: "成功",
        nodes: [{ id: "end-good", type: "end", endingName: "GOOD END" }],
      },
      {
        id: "implicit",
        title: "余韻",
        nodes: [{ id: "last-line", type: "narration", text: "おわり" }],
      },
      {
        id: "hidden",
        title: "秘密",
        nodes: [{ id: "end-hidden", type: "end", endingName: "SECRET" }],
      },
    ];
    project.variables = [
      {
        id: "flag",
        name: "フラグ",
        type: "boolean",
        initialValue: true,
        description: "",
      },
    ];

    const analysis = analyzeBranching(project);

    expect(analysis.exploredSceneCount).toBe(4);
    expect(analysis.pathLimitReached).toBe(false);
    expect(analysis.cycles).toEqual([
      { id: "cycle:start,middle", sceneIds: ["start", "middle"] },
    ]);
    expect(
      analysis.endings.map((ending) => ({
        sceneId: ending.sceneId,
        implicit: ending.implicit,
        reachable: ending.reachable,
        path: ending.representativePath,
      })),
    ).toEqual([
      {
        sceneId: "good",
        implicit: false,
        reachable: true,
        path: ["start", "middle", "good"],
      },
      {
        sceneId: "implicit",
        implicit: true,
        reachable: true,
        path: ["start", "implicit"],
      },
      {
        sceneId: "hidden",
        implicit: false,
        reachable: false,
        path: [],
      },
    ]);
  });

  it("stops path exploration at the configured limit", () => {
    const project = structuredClone(sampleProject);
    project.story.startSceneId = "one";
    project.story.scenes = [
      {
        id: "one",
        title: "1",
        nodes: [{ id: "jump-1", type: "jump", targetSceneId: "two" }],
      },
      {
        id: "two",
        title: "2",
        nodes: [{ id: "jump-2", type: "jump", targetSceneId: "three" }],
      },
      {
        id: "three",
        title: "3",
        nodes: [{ id: "end", type: "end", endingName: "END" }],
      },
    ];

    const analysis = analyzeBranching(project, { maxExploredScenes: 2 });

    expect(analysis.exploredSceneCount).toBe(2);
    expect(analysis.pathLimitReached).toBe(true);
    expect(
      analysis.scenes.find((scene) => scene.sceneId === "three")?.reachable,
    ).toBe(false);
  });
});
