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
});
