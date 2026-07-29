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

  it("lists indirect portrait Stage references with actionable labels", () => {
    const project = structuredClone(sampleProject);
    project.story.scenes[0].nodes.unshift(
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
        id: "stage-portrait-expression",
        type: "stage",
        action: {
          type: "portrait.expression",
          characterId: "character-akari",
          expression: "smile",
        },
      },
    );

    expect(
      findAssetReferences(project, "asset-akari-smile"),
    ).toEqual([
      {
        kind: "characterPortrait",
        targetId: "character-akari",
        label: "朝倉あかりの表情「smile」",
      },
      {
        kind: "stagePortrait",
        targetId: "stage-portrait-show",
        label:
          "プロローグ — 放課後の約束の立ち絵表示（朝倉あかり・表情「smile」）",
      },
      {
        kind: "stagePortrait",
        targetId: "stage-portrait-expression",
        label:
          "プロローグ — 放課後の約束の立ち絵表情変更（朝倉あかり・表情「smile」）",
      },
    ]);
  });
});
