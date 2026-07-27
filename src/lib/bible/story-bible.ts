import type { Project } from "../domain/types";
import {
  STORY_BIBLE_VERSION,
  type CharacterBibleNote,
  type SceneBibleNote,
  type StoryBibleCommand,
  type StoryBibleCommandResult,
  type StoryBibleEntry,
  type StoryBibleEntryCategory,
  type StudioStoryBible,
} from "./types";

export const STORY_BIBLE_MAX_ENTRIES = 500;
export const STORY_BIBLE_MAX_CHARACTER_NOTES = 500;
export const STORY_BIBLE_MAX_SCENE_NOTES = 2_000;
export const STORY_BIBLE_MAX_NAME_CHARS = 120;
export const STORY_BIBLE_MAX_SHORT_TEXT_CHARS = 1_000;
export const STORY_BIBLE_MAX_LONG_TEXT_CHARS = 20_000;
export const STORY_BIBLE_MAX_TAGS = 20;
export const STORY_BIBLE_MAX_TAG_CHARS = 40;
export const STORY_BIBLE_MAX_BYTES = 4 * 1024 * 1024;

export const STORY_BIBLE_ENTRY_CATEGORIES: readonly StoryBibleEntryCategory[] = [
  "world",
  "location",
  "organization",
  "term",
  "item",
  "event",
  "other",
];

export function createEmptyStoryBible(
  projectId: string,
  now = new Date().toISOString(),
): StudioStoryBible {
  return {
    version: STORY_BIBLE_VERSION,
    projectId,
    updatedAt: now,
    entries: [],
    characterNotes: [],
    sceneNotes: [],
  };
}

export function applyStoryBibleCommand(
  source: StudioStoryBible,
  command: StoryBibleCommand,
  project: Project,
  now = new Date().toISOString(),
): StoryBibleCommandResult {
  let bible: StudioStoryBible;
  try {
    bible = assertStoryBible(source, project);
  } catch (error) {
    return failure("INVALID_BIBLE", errorMessage(error));
  }

  switch (command.type) {
    case "entry.upsert":
      upsert(bible.entries, structuredClone(command.payload));
      break;
    case "entry.delete": {
      if (!bible.entries.some((entry) => entry.id === command.payload.entryId)) {
        return failure("NOT_FOUND", "削除する設定資料が見つかりません。");
      }
      bible.entries = bible.entries.filter(
        (entry) => entry.id !== command.payload.entryId,
      );
      bible.entries = bible.entries.map((entry) =>
        entry.parentEntryId === command.payload.entryId
          ? withoutParent(entry)
          : entry,
      );
      bible.sceneNotes = bible.sceneNotes.map((note) =>
        note.locationEntryId === command.payload.entryId
          ? withoutLocation(note)
          : note,
      );
      break;
    }
    case "character-note.upsert":
      upsertBy(
        bible.characterNotes,
        structuredClone(command.payload),
        (note) => note.characterId,
      );
      break;
    case "character-note.delete":
      bible.characterNotes = bible.characterNotes.filter(
        (note) => note.characterId !== command.payload.characterId,
      );
      break;
    case "scene-note.upsert":
      upsertBy(
        bible.sceneNotes,
        structuredClone(command.payload),
        (note) => note.sceneId,
      );
      break;
    case "scene-note.delete":
      bible.sceneNotes = bible.sceneNotes.filter(
        (note) => note.sceneId !== command.payload.sceneId,
      );
      break;
  }

  bible.updatedAt = now;
  try {
    return { ok: true, bible: assertStoryBible(bible, project) };
  } catch (error) {
    return failure("INVALID_VALUE", errorMessage(error));
  }
}

export function assertStoryBible(
  input: unknown,
  project?: Project,
): StudioStoryBible {
  if (!isRecord(input)) throw new Error("Story Bibleの形式が不正です。");
  const bible = input as unknown as StudioStoryBible;
  const errors = validateStoryBible(bible, project);
  if (errors.length > 0) throw new Error(errors[0]);
  return structuredClone(bible);
}

export function reconcileStoryBible(
  source: StudioStoryBible,
  project: Project,
  now = new Date().toISOString(),
): StudioStoryBible {
  const bible = assertStoryBible(source);
  const characterIds = new Set(project.characters.map((character) => character.id));
  const sceneIds = new Set(project.story.scenes.map((scene) => scene.id));
  const locationIds = new Set(
    bible.entries
      .filter((entry) => entry.category === "location")
      .map((entry) => entry.id),
  );
  const next: StudioStoryBible = {
    ...bible,
    projectId: project.id,
    characterNotes: bible.characterNotes.filter((note) =>
      characterIds.has(note.characterId),
    ),
    sceneNotes: bible.sceneNotes
      .filter((note) => sceneIds.has(note.sceneId))
      .map((note) => ({
        ...note,
        ...(note.locationEntryId && !locationIds.has(note.locationEntryId)
          ? { locationEntryId: undefined }
          : {}),
        characterIds: note.characterIds.filter((id) => characterIds.has(id)),
      })),
  };
  if (JSON.stringify(next) !== JSON.stringify(bible)) next.updatedAt = now;
  return assertStoryBible(next, project);
}

export function storyBibleEntryUsageSceneIds(
  bible: StudioStoryBible,
  entryId: string,
): string[] {
  return bible.sceneNotes
    .filter((note) => note.locationEntryId === entryId)
    .map((note) => note.sceneId);
}

export function isCharacterBibleNoteEmpty(note: CharacterBibleNote): boolean {
  return (
    !note.background.trim() &&
    !note.goal.trim() &&
    !note.secret.trim() &&
    !note.speechStyle.trim() &&
    !note.arc.trim() &&
    !note.relationshipNotes.trim() &&
    note.tags.length === 0
  );
}

export function isSceneBibleNoteEmpty(note: SceneBibleNote): boolean {
  return (
    !note.locationEntryId &&
    !note.timeOfDay.trim() &&
    !note.purpose.trim() &&
    !note.foreshadowing.trim() &&
    !note.notes.trim() &&
    note.characterIds.length === 0
  );
}

function validateStoryBible(
  bible: StudioStoryBible,
  project?: Project,
): string[] {
  const errors: string[] = [];
  if (bible.version !== STORY_BIBLE_VERSION) {
    errors.push(`Story Bible version ${String(bible.version)} は未対応です。`);
  }
  required(bible.projectId, "Project ID", errors);
  if (project && bible.projectId !== project.id) {
    errors.push("Story BibleのProject IDが一致しません。");
  }
  if (!isRfc3339Timestamp(bible.updatedAt)) {
    errors.push("Story Bibleの更新日時が不正です。");
  }
  if (!Array.isArray(bible.entries) || !Array.isArray(bible.characterNotes) || !Array.isArray(bible.sceneNotes)) {
    return [...errors, "Story Bibleの配列形式が不正です。"];
  }
  if (bible.entries.length > STORY_BIBLE_MAX_ENTRIES) {
    errors.push(`設定資料は${STORY_BIBLE_MAX_ENTRIES}件以内で保存してください。`);
  }
  if (bible.characterNotes.length > STORY_BIBLE_MAX_CHARACTER_NOTES) {
    errors.push(`人物補足は${STORY_BIBLE_MAX_CHARACTER_NOTES}件以内で保存してください。`);
  }
  if (bible.sceneNotes.length > STORY_BIBLE_MAX_SCENE_NOTES) {
    errors.push(`シーン補足は${STORY_BIBLE_MAX_SCENE_NOTES}件以内で保存してください。`);
  }

  const entryIds = new Set<string>();
  for (const entry of bible.entries) {
    if (!isRecord(entry)) {
      errors.push("設定資料の形式が不正です。");
      continue;
    }
    required(entry.id, "設定資料ID", errors);
    required(entry.name, "設定資料名", errors);
    maxText(entry.name, STORY_BIBLE_MAX_NAME_CHARS, "設定資料名", errors);
    if (!STORY_BIBLE_ENTRY_CATEGORIES.includes(entry.category)) {
      errors.push(`設定資料「${entry.id}」のカテゴリが不正です。`);
    }
    maxText(entry.summary, STORY_BIBLE_MAX_SHORT_TEXT_CHARS, "設定資料の概要", errors);
    maxText(entry.details, STORY_BIBLE_MAX_LONG_TEXT_CHARS, "設定資料の詳細", errors);
    validateTags(entry.tags, `設定資料「${entry.id}」`, errors);
    if (entryIds.has(entry.id)) errors.push(`設定資料ID「${entry.id}」が重複しています。`);
    entryIds.add(entry.id);
  }
  const entriesById = new Map(bible.entries.map((entry) => [entry.id, entry]));
  for (const entry of bible.entries) {
    if (!entry.parentEntryId) continue;
    const parent = entriesById.get(entry.parentEntryId);
    if (
      entry.category !== "location" ||
      !parent ||
      parent.category !== "location" ||
      entry.id === parent.id
    ) {
      errors.push(`場所「${entry.name}」の親場所参照が不正です。`);
    }
  }
  if (hasParentCycle(bible.entries)) errors.push("場所の親子関係が循環しています。");

  const projectCharacterIds = new Set(
    project?.characters.map((character) => character.id) ?? [],
  );
  const projectSceneIds = new Set(
    project?.story.scenes.map((scene) => scene.id) ?? [],
  );
  const noteCharacterIds = new Set<string>();
  for (const note of bible.characterNotes) {
    validateCharacterNote(note, errors);
    if (noteCharacterIds.has(note.characterId)) {
      errors.push(`人物補足「${note.characterId}」が重複しています。`);
    }
    noteCharacterIds.add(note.characterId);
    if (project && !projectCharacterIds.has(note.characterId)) {
      errors.push(`人物補足のCharacter「${note.characterId}」がProjectに存在しません。`);
    }
  }

  const noteSceneIds = new Set<string>();
  for (const note of bible.sceneNotes) {
    validateSceneNote(note, errors);
    if (noteSceneIds.has(note.sceneId)) {
      errors.push(`シーン補足「${note.sceneId}」が重複しています。`);
    }
    noteSceneIds.add(note.sceneId);
    if (project && !projectSceneIds.has(note.sceneId)) {
      errors.push(`シーン補足のScene「${note.sceneId}」がProjectに存在しません。`);
    }
    if (
      note.locationEntryId &&
      entriesById.get(note.locationEntryId)?.category !== "location"
    ) {
      errors.push(`シーン「${note.sceneId}」の場所参照が不正です。`);
    }
    const sceneCharacterIds = Array.isArray(note.characterIds)
      ? note.characterIds
      : [];
    if (
      new Set(sceneCharacterIds).size !== sceneCharacterIds.length ||
      (project && sceneCharacterIds.some((id) => !projectCharacterIds.has(id)))
    ) {
      errors.push(`シーン「${note.sceneId}」の登場人物参照が不正です。`);
    }
  }

  try {
    if (new TextEncoder().encode(JSON.stringify(bible)).length > STORY_BIBLE_MAX_BYTES) {
      errors.push("Story Bibleが4 MiBの上限を超えています。");
    }
  } catch {
    errors.push("Story BibleをJSONへ変換できません。");
  }
  return errors;
}

function validateCharacterNote(
  note: CharacterBibleNote,
  errors: string[],
): void {
  if (!isRecord(note)) {
    errors.push("人物補足の形式が不正です。");
    return;
  }
  required(note.characterId, "人物補足のCharacter ID", errors);
  for (const [label, value] of [
    ["人物の背景", note.background],
    ["人物の目的", note.goal],
    ["人物の秘密", note.secret],
    ["人物の口調", note.speechStyle],
    ["人物の成長", note.arc],
    ["人物の関係メモ", note.relationshipNotes],
  ] as const) {
    maxText(value, STORY_BIBLE_MAX_LONG_TEXT_CHARS, label, errors);
  }
  validateTags(note.tags, `人物補足「${note.characterId}」`, errors);
}

function validateSceneNote(note: SceneBibleNote, errors: string[]): void {
  if (!isRecord(note)) {
    errors.push("シーン補足の形式が不正です。");
    return;
  }
  required(note.sceneId, "シーン補足のScene ID", errors);
  maxText(note.timeOfDay, STORY_BIBLE_MAX_SHORT_TEXT_CHARS, "シーンの時間帯", errors);
  maxText(note.purpose, STORY_BIBLE_MAX_LONG_TEXT_CHARS, "シーンの目的", errors);
  maxText(note.foreshadowing, STORY_BIBLE_MAX_LONG_TEXT_CHARS, "シーンの伏線", errors);
  maxText(note.notes, STORY_BIBLE_MAX_LONG_TEXT_CHARS, "シーンの制作メモ", errors);
  if (!Array.isArray(note.characterIds)) {
    errors.push(`シーン「${note.sceneId}」の登場人物形式が不正です。`);
  }
}

function validateTags(tags: string[], owner: string, errors: string[]): void {
  if (!Array.isArray(tags) || tags.length > STORY_BIBLE_MAX_TAGS) {
    errors.push(`${owner}のタグは${STORY_BIBLE_MAX_TAGS}件以内で指定してください。`);
    return;
  }
  if (
    tags.some(
      (tag) =>
        typeof tag !== "string" ||
        !tag.trim() ||
        Array.from(tag).length > STORY_BIBLE_MAX_TAG_CHARS,
    )
  ) {
    errors.push(`${owner}のタグ形式が不正です。`);
  }
  if (new Set(tags).size !== tags.length) {
    errors.push(`${owner}のタグが重複しています。`);
  }
}

function required(value: unknown, label: string, errors: string[]): void {
  if (typeof value !== "string" || !value.trim()) errors.push(`${label}は必須です。`);
}

function maxText(
  value: unknown,
  maximum: number,
  label: string,
  errors: string[],
): void {
  if (typeof value !== "string") {
    errors.push(`${label}の形式が不正です。`);
  } else if (Array.from(value).length > maximum) {
    errors.push(`${label}は${maximum}文字以内で指定してください。`);
  }
}

function hasParentCycle(entries: StoryBibleEntry[]): boolean {
  const parents = new Map(
    entries
      .filter((entry) => entry.parentEntryId)
      .map((entry) => [entry.id, entry.parentEntryId!]),
  );
  for (const entry of entries) {
    const visited = new Set<string>();
    let current: string | undefined = entry.id;
    while (current) {
      if (visited.has(current)) return true;
      visited.add(current);
      current = parents.get(current);
    }
  }
  return false;
}

function withoutParent(entry: StoryBibleEntry): StoryBibleEntry {
  const { parentEntryId: _, ...rest } = entry;
  return rest;
}

function withoutLocation(note: SceneBibleNote): SceneBibleNote {
  const { locationEntryId: _, ...rest } = note;
  return rest;
}

function upsert<T extends { id: string }>(items: T[], value: T): void {
  upsertBy(items, value, (item) => item.id);
}

function upsertBy<T>(items: T[], value: T, keyFor: (item: T) => string): void {
  const index = items.findIndex((item) => keyFor(item) === keyFor(value));
  if (index >= 0) items[index] = value;
  else items.push(value);
}

function failure(
  code: "INVALID_BIBLE" | "INVALID_VALUE" | "NOT_FOUND",
  message: string,
): StoryBibleCommandResult {
  return { ok: false, error: { code, message } };
}

function isRecord(input: unknown): input is Record<string, any> {
  return typeof input === "object" && input !== null && !Array.isArray(input);
}

function isRfc3339Timestamp(value: unknown): boolean {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) &&
    !Number.isNaN(Date.parse(value))
  );
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
