import { describe, expect, it } from "vitest";
import { sampleProject } from "./sample-project";
import { findAssetReferences } from "./asset-references";

describe("findAssetReferences", () => {
  it("lists character portrait, scene, and dialogue voice references", () => {
    expect(
      findAssetReferences(sampleProject, "asset-akari-smile").map(
        (reference) => reference.kind,
      ),
    ).toEqual(["characterPortrait"]);
    expect(
      findAssetReferences(sampleProject, "asset-classroom-evening").map(
        (reference) => reference.kind,
      ),
    ).toEqual(["sceneBackground"]);
    expect(
      findAssetReferences(
        sampleProject,
        "asset-akari-prologue-voice",
      ).map((reference) => reference.kind),
    ).toEqual(["dialogueVoice"]);
  });

  it("returns an empty list for an unused asset", () => {
    expect(
      findAssetReferences(sampleProject, "asset-akari-unused-voice"),
    ).toEqual([]);
  });

  it("lists background, BGM, and SE Stage Node references", () => {
    const project = structuredClone(sampleProject);
    project.assets.push(
      {
        id: "asset-stage-bgm",
        type: "bgm",
        name: "演出BGM",
        relativePath: "assets/bgm/stage.ogg",
      },
      {
        id: "asset-stage-se",
        type: "se",
        name: "演出SE",
        relativePath: "assets/se/stage.ogg",
      },
    );
    project.story.scenes[0].nodes.unshift(
      {
        id: "stage-background",
        type: "stage",
        action: {
          type: "background.set",
          assetId: "asset-classroom-evening",
        },
      },
      {
        id: "stage-bgm",
        type: "stage",
        action: { type: "bgm.play", assetId: "asset-stage-bgm" },
      },
      {
        id: "stage-se",
        type: "stage",
        action: { type: "se.play", assetId: "asset-stage-se" },
      },
    );

    expect(
      findAssetReferences(project, "asset-classroom-evening").map(
        (reference) => reference.kind,
      ),
    ).toEqual(["sceneBackground", "stageBackground"]);
    expect(
      findAssetReferences(project, "asset-stage-bgm").map(
        (reference) => reference.kind,
      ),
    ).toEqual(["stageBgm"]);
    expect(
      findAssetReferences(project, "asset-stage-se").map(
        (reference) => reference.kind,
      ),
    ).toEqual(["stageSe"]);
  });
});
