import { sceneTransitions } from "../domain/story-graph";
import type {
  Asset,
  AssetId,
  Character,
  Project,
  Scene,
  StoryNode,
} from "../domain/types";

/** AI へ送る Project のフォーカス選択。 */
export interface ProjectFocusSelection {
  sceneIds: string[];
  characterIds: string[];
}

export const MAX_PROJECT_FOCUS_SCENES = 20;
export const MAX_PROJECT_FOCUS_CHARACTERS = 20;
export const MAX_FOCUSED_PROJECT_BYTES = 1024 * 1024;

export type ProjectFocusErrorCode = "SELECTION_LIMIT" | "CONTEXT_TOO_LARGE";

export interface ProjectFocusError {
  code: ProjectFocusErrorCode;
  message: string;
}

export type BuildFocusedProjectResult =
  | { ok: true; project: Project; focused: boolean }
  | { ok: false; error: ProjectFocusError };

/** 空のフォーカス選択を返す。 */
export function createEmptyProjectFocusSelection(): ProjectFocusSelection {
  return { sceneIds: [], characterIds: [] };
}

/** Scene 選択がなく全文送信になるかを返す。 */
export function isProjectFocusSelectionEmpty(
  selection: ProjectFocusSelection | undefined | null,
): boolean {
  return !selection || selection.sceneIds.length === 0;
}

/**
 * 選択に基づき Provider 向け Project を構築する。
 * Scene 未選択または解決後0件なら全文の複製を返す。
 */
export function buildFocusedProject(
  source: Project,
  selection: ProjectFocusSelection,
): BuildFocusedProjectResult {
  if (selection.sceneIds.length > MAX_PROJECT_FOCUS_SCENES) {
    return {
      ok: false,
      error: {
        code: "SELECTION_LIMIT",
        message: `送信するシーンは最大${MAX_PROJECT_FOCUS_SCENES}件まで選べます。`,
      },
    };
  }
  if (selection.characterIds.length > MAX_PROJECT_FOCUS_CHARACTERS) {
    return {
      ok: false,
      error: {
        code: "SELECTION_LIMIT",
        message: `追加キャラクターは最大${MAX_PROJECT_FOCUS_CHARACTERS}件まで選べます。`,
      },
    };
  }

  if (isProjectFocusSelectionEmpty(selection)) {
    return { ok: true, project: structuredClone(source), focused: false };
  }

  const sceneById = new Map(source.story.scenes.map((scene) => [scene.id, scene]));
  const selectedSceneIds = uniqueIds(selection.sceneIds).filter((id) =>
    sceneById.has(id),
  );
  if (selectedSceneIds.length === 0) {
    return { ok: true, project: structuredClone(source), focused: false };
  }

  const selectedSceneIdSet = new Set(selectedSceneIds);
  const stubSceneIds = new Set<string>();

  for (const sceneId of selectedSceneIds) {
    const scene = sceneById.get(sceneId);
    if (!scene) continue;
    for (const transition of sceneTransitions(scene)) {
      if (!selectedSceneIdSet.has(transition.targetSceneId)) {
        stubSceneIds.add(transition.targetSceneId);
      }
    }
  }

  const startSceneId = source.story.startSceneId;
  if (
    startSceneId &&
    !selectedSceneIdSet.has(startSceneId) &&
    sceneById.has(startSceneId)
  ) {
    stubSceneIds.add(startSceneId);
  }

  const characterIds = new Set<string>(uniqueIds(selection.characterIds));
  for (const sceneId of selectedSceneIds) {
    const scene = sceneById.get(sceneId);
    if (!scene) continue;
    collectCharacterIdsFromScene(scene, characterIds);
  }

  const focusedScenes: Scene[] = [];
  for (const scene of source.story.scenes) {
    if (selectedSceneIdSet.has(scene.id)) {
      focusedScenes.push(structuredClone(scene));
    } else if (stubSceneIds.has(scene.id)) {
      focusedScenes.push({
        id: scene.id,
        title: scene.title,
        nodes: [],
      });
    }
  }

  const focusedCharacters: Character[] = source.characters
    .filter((character) => characterIds.has(character.id))
    .map((character) => structuredClone(character));

  const assetIds = new Set<AssetId>();
  for (const scene of focusedScenes) {
    collectAssetIdsFromScene(scene, assetIds);
  }
  for (const character of focusedCharacters) {
    for (const portrait of character.portraits) {
      assetIds.add(portrait.assetId);
    }
  }

  const focusedAssets: Asset[] = source.assets
    .filter((asset) => assetIds.has(asset.id))
    .map((asset) => structuredClone(asset));

  const project: Project = {
    schemaVersion: source.schemaVersion,
    id: source.id,
    title: source.title,
    description: source.description,
    createdAt: source.createdAt,
    updatedAt: source.updatedAt,
    characters: focusedCharacters,
    assets: focusedAssets,
    story: {
      startSceneId: source.story.startSceneId,
      scenes: focusedScenes,
    },
    variables: structuredClone(source.variables),
    settings: structuredClone(source.settings),
  };

  const encoded = new TextEncoder().encode(JSON.stringify(project));
  if (encoded.byteLength > MAX_FOCUSED_PROJECT_BYTES) {
    return {
      ok: false,
      error: {
        code: "CONTEXT_TOO_LARGE",
        message:
          "選択したシーン範囲がAIへ送信できる1 MiBの上限を超えています。",
      },
    };
  }

  return { ok: true, project, focused: true };
}

/** フォーカス選択の要約ラベルを返す。 */
export function summarizeProjectFocusSelection(
  project: Project,
  selection: ProjectFocusSelection,
): string {
  if (isProjectFocusSelectionEmpty(selection)) {
    return "全文を送る";
  }
  const result = buildFocusedProject(project, selection);
  if (!result.ok) return result.error.message;
  if (!result.focused) return "全文を送る";

  const resolvedSelected = uniqueIds(selection.sceneIds).filter((id) =>
    project.story.scenes.some((scene) => scene.id === id),
  );
  const selectedSet = new Set(resolvedSelected);
  const stubCount = result.project.story.scenes.filter(
    (scene) => !selectedSet.has(scene.id),
  ).length;
  const extraCharacters = uniqueIds(selection.characterIds).filter((id) =>
    result.project.characters.some((character) => character.id === id),
  ).length;

  const parts = [`シーン${resolvedSelected.length}`];
  if (extraCharacters > 0) parts.push(`追加人物${extraCharacters}`);
  if (stubCount > 0) parts.push(`境界${stubCount}`);
  return parts.join(" · ");
}

function collectCharacterIdsFromScene(
  scene: Scene,
  characterIds: Set<string>,
): void {
  for (const node of scene.nodes) {
    if (node.type === "dialogue") {
      characterIds.add(node.characterId);
    } else if (node.type === "stage" && "characterId" in node.action) {
      characterIds.add(node.action.characterId);
    }
  }
}

function collectAssetIdsFromScene(scene: Scene, assetIds: Set<AssetId>): void {
  if (scene.backgroundAssetId) assetIds.add(scene.backgroundAssetId);
  if (scene.bgmAssetId) assetIds.add(scene.bgmAssetId);
  for (const node of scene.nodes) {
    collectAssetIdsFromNode(node, assetIds);
  }
}

function collectAssetIdsFromNode(node: StoryNode, assetIds: Set<AssetId>): void {
  if (node.type === "dialogue" && node.voiceAssetId) {
    assetIds.add(node.voiceAssetId);
  }
  if (node.type === "stage" && "assetId" in node.action && node.action.assetId) {
    assetIds.add(node.action.assetId);
  }
}

function uniqueIds(ids: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    result.push(id);
  }
  return result;
}
