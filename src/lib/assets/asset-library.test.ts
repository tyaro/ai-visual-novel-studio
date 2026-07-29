import { describe, expect, it } from "vitest";
import type { Asset } from "../domain/types";
import {
  ASSET_FILTER_OPTIONS,
  ASSET_IMPORT_OPTIONS,
  assetIcon,
  assetMetadata,
  filterAssets,
} from "./asset-library";

const assets: Asset[] = [
  {
    id: "background-1",
    type: "background",
    name: "教室",
    relativePath: "assets/classroom.png",
    width: 1920,
    height: 1080,
  },
  {
    id: "voice-1",
    type: "voice",
    name: "台詞",
    relativePath: "assets/voice.ogg",
    mediaType: "audio/ogg",
  },
];

describe("asset library presentation", () => {
  it("defines all filter and import types in display order", () => {
    expect(ASSET_FILTER_OPTIONS.map((option) => option.id)).toEqual([
      "all",
      "background",
      "character",
      "bgm",
      "voice",
      "se",
    ]);
    expect(ASSET_IMPORT_OPTIONS.map((option) => option.id)).toEqual([
      "background",
      "character",
      "bgm",
      "voice",
      "se",
    ]);
  });

  it("returns all assets without sharing the source array", () => {
    const filtered = filterAssets(assets, "all");
    expect(filtered).toEqual(assets);
    expect(filtered).not.toBe(assets);
  });

  it("filters assets by type", () => {
    expect(filterAssets(assets, "voice")).toEqual([assets[1]]);
    expect(filterAssets(assets, "bgm")).toEqual([]);
  });

  it("maps every asset type to a compact icon", () => {
    expect(
      ["background", "character", "bgm", "voice", "se"].map((type) =>
        assetIcon(type as Asset["type"]),
      ),
    ).toEqual(["景", "人", "音", "声", "効"]);
  });

  it("formats dimensions before media type", () => {
    expect(assetMetadata(assets[0])).toBe("background · 1920 × 1080");
    expect(assetMetadata(assets[1])).toBe("voice · audio/ogg");
    expect(
      assetMetadata({
        id: "se-1",
        type: "se",
        name: "効果音",
        relativePath: "assets/click",
      }),
    ).toBe("se");
  });
});
