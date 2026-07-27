import type { Project } from "./types";

export type AssetReferenceKind =
  | "characterPortrait"
  | "sceneBackground"
  | "sceneBgm"
  | "dialogueVoice";

export interface AssetReference {
  kind: AssetReferenceKind;
  targetId: string;
  label: string;
}

export function findAssetReferences(
  project: Project,
  assetId: string,
): AssetReference[] {
  const references: AssetReference[] = [];

  for (const character of project.characters) {
    for (const portrait of character.portraits) {
      if (portrait.assetId !== assetId) continue;
      references.push({
        kind: "characterPortrait",
        targetId: character.id,
        label: `${character.name}の表情「${portrait.expression}」`,
      });
    }
  }

  for (const scene of project.story.scenes) {
    if (scene.backgroundAssetId === assetId) {
      references.push({
        kind: "sceneBackground",
        targetId: scene.id,
        label: `${scene.title}の背景`,
      });
    }
    if (scene.bgmAssetId === assetId) {
      references.push({
        kind: "sceneBgm",
        targetId: scene.id,
        label: `${scene.title}のBGM`,
      });
    }
    for (const node of scene.nodes) {
      if (node.type !== "dialogue" || node.voiceAssetId !== assetId) continue;
      references.push({
        kind: "dialogueVoice",
        targetId: node.id,
        label: `${scene.title}の台詞`,
      });
    }
  }

  return references;
}
