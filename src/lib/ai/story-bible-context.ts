import type {
  CharacterBibleNote,
  SceneBibleNote,
  StoryBibleEntry,
  StudioStoryBible,
} from "../bible/types";

/** Story Bible から AI へ渡すレコードの選択状態。 */
export interface StoryBibleContextSelection {
  entryIds: string[];
  characterIds: string[];
  sceneIds: string[];
}

/** Provider へ渡す選択済み Story Bible スニペット。 */
export interface SelectedStoryBibleContext {
  entries: StoryBibleEntry[];
  characterNotes: CharacterBibleNote[];
  sceneNotes: SceneBibleNote[];
}

export const MAX_STORY_BIBLE_CONTEXT_ENTRIES = 20;
export const MAX_STORY_BIBLE_CONTEXT_CHARACTER_NOTES = 20;
export const MAX_STORY_BIBLE_CONTEXT_SCENE_NOTES = 20;
export const MAX_STORY_BIBLE_CONTEXT_BYTES = 256 * 1024;

export type StoryBibleContextErrorCode =
  | "SELECTION_LIMIT"
  | "CONTEXT_TOO_LARGE";

export interface StoryBibleContextError {
  code: StoryBibleContextErrorCode;
  message: string;
}

export type BuildStoryBibleContextResult =
  | { ok: true; context: SelectedStoryBibleContext }
  | { ok: false; error: StoryBibleContextError };

/** 空の選択状態を返す。 */
export function createEmptyStoryBibleContextSelection(): StoryBibleContextSelection {
  return { entryIds: [], characterIds: [], sceneIds: [] };
}

/** 選択が空かどうかを返す。 */
export function isStoryBibleContextSelectionEmpty(
  selection: StoryBibleContextSelection,
): boolean {
  return (
    selection.entryIds.length === 0 &&
    selection.characterIds.length === 0 &&
    selection.sceneIds.length === 0
  );
}

/** スニペットが空かどうかを返す。 */
export function isSelectedStoryBibleContextEmpty(
  context: SelectedStoryBibleContext | undefined | null,
): boolean {
  if (!context) return true;
  return (
    context.entries.length === 0 &&
    context.characterNotes.length === 0 &&
    context.sceneNotes.length === 0
  );
}

/**
 * 選択IDから現行 Story Bible のスニペットを決定的に構築する。
 * 欠損IDは無視し、件数・サイズ上限を超える場合は拒否する。
 */
export function buildSelectedStoryBibleContext(
  bible: StudioStoryBible,
  selection: StoryBibleContextSelection,
): BuildStoryBibleContextResult {
  if (selection.entryIds.length > MAX_STORY_BIBLE_CONTEXT_ENTRIES) {
    return {
      ok: false,
      error: {
        code: "SELECTION_LIMIT",
        message: `設定資料エントリーは最大${MAX_STORY_BIBLE_CONTEXT_ENTRIES}件まで選べます。`,
      },
    };
  }
  if (selection.characterIds.length > MAX_STORY_BIBLE_CONTEXT_CHARACTER_NOTES) {
    return {
      ok: false,
      error: {
        code: "SELECTION_LIMIT",
        message: `人物補足は最大${MAX_STORY_BIBLE_CONTEXT_CHARACTER_NOTES}件まで選べます。`,
      },
    };
  }
  if (selection.sceneIds.length > MAX_STORY_BIBLE_CONTEXT_SCENE_NOTES) {
    return {
      ok: false,
      error: {
        code: "SELECTION_LIMIT",
        message: `シーン補足は最大${MAX_STORY_BIBLE_CONTEXT_SCENE_NOTES}件まで選べます。`,
      },
    };
  }

  const entryById = new Map(bible.entries.map((entry) => [entry.id, entry]));
  const noteByCharacterId = new Map(
    bible.characterNotes.map((note) => [note.characterId, note]),
  );
  const noteBySceneId = new Map(
    bible.sceneNotes.map((note) => [note.sceneId, note]),
  );

  const context: SelectedStoryBibleContext = {
    entries: uniqueIds(selection.entryIds)
      .map((id) => entryById.get(id))
      .filter((entry): entry is StoryBibleEntry => entry !== undefined)
      .map((entry) => structuredClone(entry)),
    characterNotes: uniqueIds(selection.characterIds)
      .map((id) => noteByCharacterId.get(id))
      .filter((note): note is CharacterBibleNote => note !== undefined)
      .map((note) => structuredClone(note)),
    sceneNotes: uniqueIds(selection.sceneIds)
      .map((id) => noteBySceneId.get(id))
      .filter((note): note is SceneBibleNote => note !== undefined)
      .map((note) => structuredClone(note)),
  };

  const encoded = new TextEncoder().encode(JSON.stringify(context));
  if (encoded.byteLength > MAX_STORY_BIBLE_CONTEXT_BYTES) {
    return {
      ok: false,
      error: {
        code: "CONTEXT_TOO_LARGE",
        message: "選択した設定資料がAIへ送信できる256 KiBの上限を超えています。",
      },
    };
  }

  return { ok: true, context };
}

/** 選択スニペットに秘密または伏線が含まれるかを返す。 */
export function selectedStoryBibleContextHasSensitiveFields(
  context: SelectedStoryBibleContext,
): boolean {
  return (
    context.characterNotes.some((note) => note.secret.trim().length > 0) ||
    context.sceneNotes.some((note) => note.foreshadowing.trim().length > 0)
  );
}

/** 選択件数の要約ラベルを返す。 */
export function summarizeStoryBibleContextSelection(
  selection: StoryBibleContextSelection,
  context: SelectedStoryBibleContext,
): string {
  if (isSelectedStoryBibleContextEmpty(context)) {
    return "設定資料は添えていません";
  }
  const parts: string[] = [];
  if (context.entries.length > 0) {
    parts.push(`エントリー${context.entries.length}`);
  }
  if (context.characterNotes.length > 0) {
    parts.push(`人物${context.characterNotes.length}`);
  }
  if (context.sceneNotes.length > 0) {
    parts.push(`シーン${context.sceneNotes.length}`);
  }
  const selectedCount =
    selection.entryIds.length +
    selection.characterIds.length +
    selection.sceneIds.length;
  const resolvedCount =
    context.entries.length +
    context.characterNotes.length +
    context.sceneNotes.length;
  const missing = selectedCount - resolvedCount;
  const base = parts.join(" · ");
  return missing > 0 ? `${base}（欠損${missing}を除外）` : base;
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
