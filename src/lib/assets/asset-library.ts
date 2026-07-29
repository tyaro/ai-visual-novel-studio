import type { Asset, AssetType } from "../domain/types";

export type AssetFilterType = AssetType | "all";

export const ASSET_FILTER_OPTIONS: ReadonlyArray<{
  id: AssetFilterType;
  label: string;
}> = [
  { id: "all", label: "すべて" },
  { id: "background", label: "背景" },
  { id: "character", label: "立ち絵" },
  { id: "bgm", label: "BGM" },
  { id: "voice", label: "Voice" },
  { id: "se", label: "SE" },
];

export const ASSET_IMPORT_OPTIONS: ReadonlyArray<{
  id: AssetType;
  label: string;
}> = ASSET_FILTER_OPTIONS.filter(
  (option): option is { id: AssetType; label: string } =>
    option.id !== "all",
);

export function filterAssets(
  assets: readonly Asset[],
  type: AssetFilterType,
): Asset[] {
  return type === "all"
    ? [...assets]
    : assets.filter((asset) => asset.type === type);
}

export function assetIcon(type: AssetType): string {
  return {
    background: "景",
    character: "人",
    bgm: "音",
    voice: "声",
    se: "効",
  }[type];
}

export function assetMetadata(asset: Asset): string {
  if (asset.width && asset.height) {
    return `${asset.type} · ${asset.width} × ${asset.height}`;
  }
  return asset.mediaType
    ? `${asset.type} · ${asset.mediaType}`
    : asset.type;
}
