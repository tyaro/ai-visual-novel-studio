import { open } from "@tauri-apps/plugin-dialog";
import type { AssetType } from "../domain/types";
import { isTauriRuntime } from "./gateway";

export async function selectProjectParent(): Promise<string | null> {
  if (!isTauriRuntime()) return "browser://projects";
  return open({
    title: "プロジェクトの保存先を選択",
    directory: true,
    multiple: false,
  });
}

export async function selectProjectFile(): Promise<string | null> {
  if (!isTauriRuntime()) return "browser://last";
  return open({
    title: "AI Visual Novel Studioプロジェクトを開く",
    directory: false,
    multiple: false,
    filters: [{ name: "Visual Novel Project", extensions: ["json"] }],
  });
}

export async function selectBuildOutputParent(): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  return open({
    title: "Windows作品フォルダの出力先を選択",
    directory: true,
    multiple: false,
  });
}

export async function selectAssetFiles(assetType: AssetType): Promise<string[]> {
  if (!isTauriRuntime()) return [];
  const selected = await open({
    title: "アセットを選択",
    directory: false,
    multiple: true,
    filters: [assetFilter(assetType)],
  });
  if (selected === null) return [];
  return Array.isArray(selected) ? selected : [selected];
}

function assetFilter(assetType: AssetType): { name: string; extensions: string[] } {
  if (assetType === "background" || assetType === "character") {
    return { name: "Image", extensions: ["png", "jpg", "jpeg", "webp"] };
  }
  if (assetType === "bgm") {
    return { name: "BGM", extensions: ["mp3", "ogg", "wav", "flac"] };
  }
  if (assetType === "se") {
    return { name: "SE", extensions: ["mp3", "ogg", "wav", "flac", "m4a"] };
  }
  return { name: "Voice", extensions: ["mp3", "ogg", "wav", "flac", "m4a"] };
}
