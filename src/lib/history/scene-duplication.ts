import {
  applyStoryBibleCommand,
  reconcileStoryBible,
} from "../bible/story-bible";
import type { StudioStoryBible } from "../bible/types";
import {
  applyProjectCommand,
  type DuplicateSceneCommand,
} from "../domain/commands";
import type { Project } from "../domain/types";

export type SceneStudioDuplicationResult =
  | {
      ok: true;
      project: Project;
      bible: StudioStoryBible;
      copiedSceneNote: boolean;
    }
  | {
      ok: false;
      error: { message: string };
    };

export function applySceneStudioDuplication(
  project: Project,
  bible: StudioStoryBible,
  command: DuplicateSceneCommand,
  copySceneNote: boolean,
  now = new Date().toISOString(),
): SceneStudioDuplicationResult {
  const projectResult = applyProjectCommand(project, command, now);
  if (!projectResult.ok) return projectResult;

  let nextBible = reconcileStoryBible(bible, projectResult.project, now);
  const sourceNote = copySceneNote
    ? bible.sceneNotes.find(
        (note) => note.sceneId === command.payload.sourceSceneId,
      )
    : undefined;
  if (!sourceNote) {
    return {
      ok: true,
      project: projectResult.project,
      bible: nextBible,
      copiedSceneNote: false,
    };
  }

  const bibleResult = applyStoryBibleCommand(
    nextBible,
    {
      type: "scene-note.upsert",
      payload: {
        ...structuredClone(sourceNote),
        sceneId: command.payload.duplicateSceneId,
      },
    },
    projectResult.project,
    now,
  );
  if (!bibleResult.ok) return bibleResult;
  nextBible = bibleResult.bible;
  return {
    ok: true,
    project: projectResult.project,
    bible: nextBible,
    copiedSceneNote: true,
  };
}
