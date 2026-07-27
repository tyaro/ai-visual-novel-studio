import type { StudioStoryBible } from "../bible/types";
import type { Project } from "../domain/types";

export const STUDIO_HISTORY_LIMIT = 100;

export interface StudioSnapshot {
  project: Project;
  storyBible: StudioStoryBible;
}

export interface StudioHistoryEntry {
  id: string;
  label: string;
  before: StudioSnapshot;
  after: StudioSnapshot;
  createdAt: string;
}

export interface StudioEditHistory {
  undo: StudioHistoryEntry[];
  redo: StudioHistoryEntry[];
}

export interface RecordStudioEditOptions {
  id?: string;
  createdAt?: string;
  limit?: number;
}

export type RecordStudioEditResult =
  | { recorded: true; history: StudioEditHistory; entry: StudioHistoryEntry }
  | { recorded: false; history: StudioEditHistory };

export type StepStudioHistoryResult =
  | {
      applied: true;
      history: StudioEditHistory;
      entry: StudioHistoryEntry;
      snapshot: StudioSnapshot;
    }
  | { applied: false; history: StudioEditHistory };

export function createStudioEditHistory(): StudioEditHistory {
  return { undo: [], redo: [] };
}

export function createStudioSnapshot(
  project: Project,
  storyBible: StudioStoryBible,
): StudioSnapshot {
  return structuredClone({ project, storyBible });
}

export function recordStudioEdit(
  source: StudioEditHistory,
  label: string,
  before: StudioSnapshot,
  after: StudioSnapshot,
  options: RecordStudioEditOptions = {},
): RecordStudioEditResult {
  if (studioSnapshotsEqual(before, after)) {
    return {
      recorded: false,
      history: { undo: [...source.undo], redo: [...source.redo] },
    };
  }

  const createdAt = options.createdAt ?? new Date().toISOString();
  const entry: StudioHistoryEntry = {
    id: options.id ?? createHistoryId(createdAt),
    label: label.trim() || "編集",
    before: cloneSnapshot(before),
    after: cloneSnapshot(after),
    createdAt,
  };
  const limit = Math.max(1, options.limit ?? STUDIO_HISTORY_LIMIT);
  return {
    recorded: true,
    history: {
      undo: [...source.undo, entry].slice(-limit),
      redo: [],
    },
    entry,
  };
}

export function undoStudioEdit(
  source: StudioEditHistory,
): StepStudioHistoryResult {
  const entry = source.undo[source.undo.length - 1];
  if (!entry) {
    return {
      applied: false,
      history: { undo: [...source.undo], redo: [...source.redo] },
    };
  }
  return {
    applied: true,
    history: {
      undo: source.undo.slice(0, -1),
      redo: [...source.redo, entry],
    },
    entry,
    snapshot: cloneSnapshot(entry.before),
  };
}

export function redoStudioEdit(
  source: StudioEditHistory,
): StepStudioHistoryResult {
  const entry = source.redo[source.redo.length - 1];
  if (!entry) {
    return {
      applied: false,
      history: { undo: [...source.undo], redo: [...source.redo] },
    };
  }
  return {
    applied: true,
    history: {
      undo: [...source.undo, entry],
      redo: source.redo.slice(0, -1),
    },
    entry,
    snapshot: cloneSnapshot(entry.after),
  };
}

export function studioSnapshotsEqual(
  left: StudioSnapshot,
  right: StudioSnapshot,
): boolean {
  return (
    studioProjectsEqual(left.project, right.project) &&
    studioStoryBiblesEqual(left.storyBible, right.storyBible)
  );
}

export function studioProjectsEqual(left: Project, right: Project): boolean {
  const { updatedAt: _leftUpdatedAt, ...leftContent } = left;
  const { updatedAt: _rightUpdatedAt, ...rightContent } = right;
  return JSON.stringify(leftContent) === JSON.stringify(rightContent);
}

export function studioStoryBiblesEqual(
  left: StudioStoryBible,
  right: StudioStoryBible,
): boolean {
  const { updatedAt: _leftUpdatedAt, ...leftContent } = left;
  const { updatedAt: _rightUpdatedAt, ...rightContent } = right;
  return JSON.stringify(leftContent) === JSON.stringify(rightContent);
}

function cloneSnapshot(snapshot: StudioSnapshot): StudioSnapshot {
  return structuredClone(snapshot);
}

function createHistoryId(createdAt: string): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return `history-${globalThis.crypto.randomUUID()}`;
  }
  return `history-${createdAt}-${Math.random().toString(36).slice(2)}`;
}
