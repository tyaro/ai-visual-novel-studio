import type { Project } from "./types";

export type AssetReferenceKind =
  | "characterPortrait"
  | "sceneBackground"
  | "sceneBgm"
  | "dialogueVoice"
  | "stageBackground"
  | "stageBgm"
  | "stageSe"
  | "stagePortrait";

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
      if (node.type === "dialogue" && node.voiceAssetId === assetId) {
        references.push({
          kind: "dialogueVoice",
          targetId: node.id,
          label: `${scene.title}の台詞`,
        });
      }
      if (node.type === "stage" && "assetId" in node.action && node.action.assetId === assetId) {
        const detail =
          node.action.type === "background.set"
            ? { kind: "stageBackground" as const, label: "背景演出" }
            : node.action.type === "bgm.play"
              ? { kind: "stageBgm" as const, label: "BGM演出" }
              : { kind: "stageSe" as const, label: "SE演出" };
        references.push({
          kind: detail.kind,
          targetId: node.id,
          label: `${scene.title}の${detail.label}`,
        });
      }
      if (
        node.type === "stage" &&
        (node.action.type === "portrait.show" ||
          node.action.type === "portrait.expression")
      ) {
        const action = node.action;
        const character = project.characters.find(
          (candidate) => candidate.id === action.characterId,
        );
        const portrait = character?.portraits.find(
          (candidate) => candidate.expression === action.expression,
        );
        if (character && portrait?.assetId === assetId) {
          const actionLabel =
            action.type === "portrait.show" ? "表示" : "表情変更";
          references.push({
            kind: "stagePortrait",
            targetId: node.id,
            label: `${scene.title}の立ち絵${actionLabel}（${character.name}・表情「${action.expression}」）`,
          });
        }
      }
    }
  }

  return references;
}
