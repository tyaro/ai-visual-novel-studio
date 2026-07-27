import { describe, expect, it } from "vitest";
import { createEmptyStoryBible } from "../bible/story-bible";
import { sampleProject } from "../domain/sample-project";
import {
  createStudioEditHistory,
  createStudioSnapshot,
  recordStudioEdit,
  undoStudioEdit,
} from "./studio-history";
import { applySceneStudioDuplication } from "./scene-duplication";

const now = "2026-07-27T10:00:00.000Z";

describe("applySceneStudioDuplication", () => {
  it("copies a Scene Note and records Project and Bible as one undo entry", () => {
    const project = structuredClone(sampleProject);
    const bible = createEmptyStoryBible(project.id, now);
    bible.sceneNotes.push({
      sceneId: "scene-prologue",
      timeOfDay: "放課後",
      purpose: "約束を思い出す",
      foreshadowing: "卒業後の行き先",
      notes: "夕暮れを強調",
      characterIds: ["character-akari"],
    });
    const result = applySceneStudioDuplication(
      project,
      bible,
      {
        type: "story.scene.duplicate",
        payload: {
          sourceSceneId: "scene-prologue",
          duplicateSceneId: "scene-prologue-copy",
          nodeIds: [
            { sourceId: "node-1", duplicateId: "copy-node-1" },
            { sourceId: "node-2", duplicateId: "copy-node-2" },
            { sourceId: "node-3", duplicateId: "copy-node-3" },
          ],
          choiceIds: [],
        },
      },
      true,
      now,
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.project.story.scenes).toHaveLength(2);
    expect(result.bible.sceneNotes).toHaveLength(2);
    expect(result.bible.sceneNotes[1]).toEqual({
      ...bible.sceneNotes[0],
      sceneId: "scene-prologue-copy",
    });
    expect(result.copiedSceneNote).toBe(true);
    expect(project.story.scenes).toHaveLength(1);
    expect(bible.sceneNotes).toHaveLength(1);

    const recorded = recordStudioEdit(
      createStudioEditHistory(),
      "シーンを複製",
      createStudioSnapshot(project, bible),
      createStudioSnapshot(result.project, result.bible),
      { createdAt: now },
    );
    expect(recorded.recorded).toBe(true);
    if (!recorded.recorded) return;
    expect(recorded.history.undo).toHaveLength(1);
    const undone = undoStudioEdit(recorded.history);
    expect(undone.applied).toBe(true);
    if (!undone.applied) return;
    expect(undone.snapshot.project.story.scenes).toHaveLength(1);
    expect(undone.snapshot.storyBible.sceneNotes).toHaveLength(1);
  });
});
