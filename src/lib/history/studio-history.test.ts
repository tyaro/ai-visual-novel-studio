import { describe, expect, it } from "vitest";
import {
  createEmptyStoryBible,
  reconcileStoryBible,
} from "../bible/story-bible";
import { applyProjectCommand } from "../domain/commands";
import { createBlankProject } from "../domain/project";
import { sampleProject } from "../domain/sample-project";
import {
  createStudioEditHistory,
  createStudioSnapshot,
  recordStudioEdit,
  redoStudioEdit,
  STUDIO_HISTORY_LIMIT,
  studioSnapshotsEqual,
  undoStudioEdit,
} from "./studio-history";

const createdAt = "2026-07-27T03:00:00Z";

function snapshot(title: string, bibleSummary = "") {
  const project = structuredClone(sampleProject);
  project.title = title;
  const bible = createEmptyStoryBible(project.id, createdAt);
  if (bibleSummary) {
    bible.entries.push({
      id: "world-main",
      category: "world",
      name: "世界",
      summary: bibleSummary,
      details: "",
      tags: [],
    });
  }
  return createStudioSnapshot(project, bible);
}

describe("studio edit history", () => {
  it("records immutable before and after snapshots", () => {
    const before = snapshot("変更前");
    const after = snapshot("変更後", "最初の設定");
    const result = recordStudioEdit(
      createStudioEditHistory(),
      "タイトルと設定を編集",
      before,
      after,
      { id: "history-1", createdAt },
    );

    expect(result.recorded).toBe(true);
    if (!result.recorded) return;
    before.project.title = "呼び出し元で変更";
    after.storyBible.entries[0].summary = "呼び出し元で変更";
    expect(result.entry.before.project.title).toBe("変更前");
    expect(result.entry.after.storyBible.entries[0].summary).toBe("最初の設定");
    expect(result.history.redo).toEqual([]);
  });

  it("does not record a no-op", () => {
    const current = snapshot("同じ");
    const result = recordStudioEdit(
      createStudioEditHistory(),
      "変更なし",
      current,
      structuredClone(current),
    );
    expect(result.recorded).toBe(false);
    expect(result.history.undo).toEqual([]);
  });

  it("ignores persistence-only updatedAt changes", () => {
    const before = snapshot("同じ");
    const after = structuredClone(before);
    after.project.updatedAt = "2026-07-27T04:00:00Z";
    after.storyBible.updatedAt = "2026-07-27T04:00:00Z";

    expect(studioSnapshotsEqual(before, after)).toBe(true);
    expect(
      recordStudioEdit(
        createStudioEditHistory(),
        "保存時刻だけ更新",
        before,
        after,
      ).recorded,
    ).toBe(false);
  });

  it("undoes and redoes Project and Story Bible as one transition", () => {
    const before = snapshot("変更前", "旧設定");
    const after = snapshot("変更後", "新設定");
    const recorded = recordStudioEdit(
      createStudioEditHistory(),
      "一括編集",
      before,
      after,
      { id: "history-1", createdAt },
    );
    if (!recorded.recorded) throw new Error("履歴が作成されませんでした。");

    const undone = undoStudioEdit(recorded.history);
    expect(undone.applied).toBe(true);
    if (!undone.applied) return;
    expect(undone.snapshot.project.title).toBe("変更前");
    expect(undone.snapshot.storyBible.entries[0].summary).toBe("旧設定");
    expect(undone.history.undo).toHaveLength(0);
    expect(undone.history.redo).toHaveLength(1);

    const redone = redoStudioEdit(undone.history);
    expect(redone.applied).toBe(true);
    if (!redone.applied) return;
    expect(redone.snapshot.project.title).toBe("変更後");
    expect(redone.snapshot.storyBible.entries[0].summary).toBe("新設定");
    expect(redone.history.undo).toHaveLength(1);
    expect(redone.history.redo).toHaveLength(0);
  });

  it("restores references removed by Project-to-Bible reconciliation", () => {
    const project = createBlankProject("参照復元");
    project.characters.push({
      id: "character-guide",
      name: "案内人",
      role: "supporting",
      summary: "",
      traits: [],
      portraits: [],
    });
    const bible = createEmptyStoryBible(project.id, createdAt);
    bible.characterNotes.push({
      characterId: "character-guide",
      background: "星の世界から来た。",
      goal: "",
      secret: "",
      speechStyle: "",
      arc: "",
      relationshipNotes: "",
      tags: [],
    });
    const deleted = applyProjectCommand(
      project,
      {
        type: "entity.delete",
        payload: { entityType: "character", id: "character-guide" },
      },
      "2026-07-27T04:00:00Z",
    );
    if (!deleted.ok) throw new Error(deleted.error.message);
    const reconciled = reconcileStoryBible(
      bible,
      deleted.project,
      "2026-07-27T04:00:00Z",
    );
    const recorded = recordStudioEdit(
      createStudioEditHistory(),
      "キャラクターを削除",
      createStudioSnapshot(project, bible),
      createStudioSnapshot(deleted.project, reconciled),
      { id: "history-reconcile", createdAt },
    );
    if (!recorded.recorded) throw new Error("履歴が作成されませんでした。");

    const undone = undoStudioEdit(recorded.history);
    if (!undone.applied) throw new Error("Undoできませんでした。");
    expect(undone.snapshot.project.characters).toHaveLength(1);
    expect(undone.snapshot.storyBible.characterNotes).toHaveLength(1);

    const redone = redoStudioEdit(undone.history);
    if (!redone.applied) throw new Error("Redoできませんでした。");
    expect(redone.snapshot.project.characters).toEqual([]);
    expect(redone.snapshot.storyBible.characterNotes).toEqual([]);
  });

  it("clears redo when a new edit follows undo", () => {
    const first = recordStudioEdit(
      createStudioEditHistory(),
      "最初",
      snapshot("A"),
      snapshot("B"),
      { id: "history-1", createdAt },
    );
    if (!first.recorded) throw new Error("履歴が作成されませんでした。");
    const undone = undoStudioEdit(first.history);
    if (!undone.applied) throw new Error("Undoできませんでした。");

    const second = recordStudioEdit(
      undone.history,
      "分岐",
      undone.snapshot,
      snapshot("C"),
      { id: "history-2", createdAt },
    );
    expect(second.recorded).toBe(true);
    expect(second.history.redo).toEqual([]);
  });

  it("retains only the configured maximum number of undo entries", () => {
    let history = createStudioEditHistory();
    for (let index = 0; index < STUDIO_HISTORY_LIMIT + 5; index += 1) {
      const recorded = recordStudioEdit(
        history,
        `編集 ${index}`,
        snapshot(`before-${index}`),
        snapshot(`after-${index}`),
        { id: `history-${index}`, createdAt },
      );
      if (!recorded.recorded) throw new Error("履歴が作成されませんでした。");
      history = recorded.history;
    }
    expect(history.undo).toHaveLength(STUDIO_HISTORY_LIMIT);
    expect(history.undo[0].id).toBe("history-5");
    expect(history.undo[STUDIO_HISTORY_LIMIT - 1].id).toBe("history-104");
  });

  it("undoes and redoes a portrait Stage Node applied through Scene upsert", () => {
    const project = structuredClone(sampleProject);
    const bible = createEmptyStoryBible(project.id, createdAt);
    const scene = structuredClone(project.story.scenes[0]);
    scene.nodes.unshift({
      id: "stage-show-akari",
      type: "stage",
      action: {
        type: "portrait.show",
        characterId: "character-akari",
        expression: "smile",
        position: "center",
      },
    });
    const applied = applyProjectCommand(
      project,
      { type: "story.scene.upsert", payload: scene },
      createdAt,
    );
    if (!applied.ok) throw new Error(applied.error.message);
    const recorded = recordStudioEdit(
      createStudioEditHistory(),
      "演出Nodeを追加",
      createStudioSnapshot(project, bible),
      createStudioSnapshot(applied.project, bible),
      { id: "history-stage", createdAt },
    );
    if (!recorded.recorded) throw new Error("履歴が作成されませんでした。");

    const undone = undoStudioEdit(recorded.history);
    if (!undone.applied) throw new Error("Undoできませんでした。");
    expect(undone.snapshot.project.story.scenes[0].nodes[0].type).toBe(
      "narration",
    );

    const redone = redoStudioEdit(undone.history);
    if (!redone.applied) throw new Error("Redoできませんでした。");
    expect(redone.snapshot.project.story.scenes[0].nodes[0]).toEqual({
      id: "stage-show-akari",
      type: "stage",
      action: {
        type: "portrait.show",
        characterId: "character-akari",
        expression: "smile",
        position: "center",
      },
    });
  });
});
