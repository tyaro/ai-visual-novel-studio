export const STORY_BIBLE_VERSION = 1 as const;

export type StoryBibleEntryCategory =
  | "world"
  | "location"
  | "organization"
  | "term"
  | "item"
  | "event"
  | "other";

export interface StoryBibleEntry {
  id: string;
  category: StoryBibleEntryCategory;
  name: string;
  summary: string;
  details: string;
  tags: string[];
  parentEntryId?: string;
}

export interface CharacterBibleNote {
  characterId: string;
  background: string;
  goal: string;
  secret: string;
  speechStyle: string;
  arc: string;
  relationshipNotes: string;
  tags: string[];
}

export interface SceneBibleNote {
  sceneId: string;
  locationEntryId?: string;
  timeOfDay: string;
  purpose: string;
  foreshadowing: string;
  notes: string;
  characterIds: string[];
}

export interface StudioStoryBible {
  version: typeof STORY_BIBLE_VERSION;
  projectId: string;
  updatedAt: string;
  entries: StoryBibleEntry[];
  characterNotes: CharacterBibleNote[];
  sceneNotes: SceneBibleNote[];
}

export type StoryBibleCommand =
  | { type: "entry.upsert"; payload: StoryBibleEntry }
  | { type: "entry.delete"; payload: { entryId: string } }
  | { type: "character-note.upsert"; payload: CharacterBibleNote }
  | { type: "character-note.delete"; payload: { characterId: string } }
  | { type: "scene-note.upsert"; payload: SceneBibleNote }
  | { type: "scene-note.delete"; payload: { sceneId: string } };

export interface StoryBibleCommandError {
  code: "INVALID_BIBLE" | "INVALID_VALUE" | "NOT_FOUND";
  message: string;
}

export type StoryBibleCommandResult =
  | { ok: true; bible: StudioStoryBible }
  | { ok: false; error: StoryBibleCommandError };

export interface StoryBibleRequest {
  rootPath: string;
  projectId: string;
}

export interface SaveStoryBibleRequest extends StoryBibleRequest {
  bible: StudioStoryBible;
}
