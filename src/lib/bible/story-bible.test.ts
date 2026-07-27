import { describe, expect, it } from "vitest";
import { createBlankProject } from "../domain/project";
import type { Project } from "../domain/types";
import {
  applyStoryBibleCommand,
  assertStoryBible,
  createEmptyStoryBible,
  isCharacterBibleNoteEmpty,
  isSceneBibleNoteEmpty,
  reconcileStoryBible,
  storyBibleEntryUsageSceneIds,
} from "./story-bible";
import type {
  CharacterBibleNote,
  SceneBibleNote,
  StoryBibleEntry,
} from "./types";

const now = "2026-07-27T00:00:00Z";

function projectWithEntities(): Project {
  const project = createBlankProject("設定資料テスト");
  project.characters.push({
    id: "character-hero",
    name: "奏",
    role: "protagonist",
    summary: "",
    traits: [],
    portraits: [],
  });
  project.story.scenes.push({
    id: "scene-opening",
    title: "始まり",
    nodes: [{ id: "end", type: "end" }],
  });
  project.story.startSceneId = "scene-opening";
  return project;
}

const school: StoryBibleEntry = {
  id: "location-school",
  category: "location",
  name: "私立星見学園",
  summary: "物語の主な舞台。",
  details: "海沿いの丘に建つ。",
  tags: ["学園"],
};

describe("Story Bible domain", () => {
  it("creates an empty Project-bound bible", () => {
    expect(createEmptyStoryBible("project-1", now)).toEqual({
      version: 1,
      projectId: "project-1",
      updatedAt: now,
      entries: [],
      characterNotes: [],
      sceneNotes: [],
    });
  });

  it("upserts entries without mutating the source", () => {
    const project = projectWithEntities();
    const source = createEmptyStoryBible(project.id, now);
    const result = applyStoryBibleCommand(
      source,
      { type: "entry.upsert", payload: school },
      project,
      "2026-07-27T01:00:00Z",
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(source.entries).toEqual([]);
    expect(result.bible.entries).toEqual([school]);
    expect(result.bible.updatedAt).toBe("2026-07-27T01:00:00Z");
  });

  it("supports nested locations and rejects cycles", () => {
    const project = projectWithEntities();
    let bible = createEmptyStoryBible(project.id, now);
    for (const entry of [
      school,
      {
        id: "location-rooftop",
        category: "location" as const,
        name: "屋上",
        summary: "",
        details: "",
        tags: [],
        parentEntryId: school.id,
      },
    ]) {
      const result = applyStoryBibleCommand(
        bible,
        { type: "entry.upsert", payload: entry },
        project,
        now,
      );
      if (!result.ok) throw new Error(result.error.message);
      bible = result.bible;
    }
    const cyclic = applyStoryBibleCommand(
      bible,
      {
        type: "entry.upsert",
        payload: { ...school, parentEntryId: "location-rooftop" },
      },
      project,
      now,
    );
    expect(cyclic.ok).toBe(false);
    expect(bible.entries[0].parentEntryId).toBeUndefined();
  });

  it("stores character and scene notes with valid Project references", () => {
    const project = projectWithEntities();
    let bible = createEmptyStoryBible(project.id, now);
    const entryResult = applyStoryBibleCommand(
      bible,
      { type: "entry.upsert", payload: school },
      project,
      now,
    );
    if (!entryResult.ok) throw new Error(entryResult.error.message);
    bible = entryResult.bible;

    const characterNote: CharacterBibleNote = {
      characterId: "character-hero",
      background: "転校してきた。",
      goal: "約束の相手を探す。",
      secret: "手紙を持っている。",
      speechStyle: "丁寧",
      arc: "過去と向き合う。",
      relationshipNotes: "",
      tags: ["主人公"],
    };
    const characterResult = applyStoryBibleCommand(
      bible,
      { type: "character-note.upsert", payload: characterNote },
      project,
      now,
    );
    if (!characterResult.ok) throw new Error(characterResult.error.message);
    bible = characterResult.bible;

    const sceneNote: SceneBibleNote = {
      sceneId: "scene-opening",
      locationEntryId: school.id,
      timeOfDay: "夕方",
      purpose: "手紙を発見する。",
      foreshadowing: "差出人の筆跡",
      notes: "",
      characterIds: ["character-hero"],
    };
    const sceneResult = applyStoryBibleCommand(
      bible,
      { type: "scene-note.upsert", payload: sceneNote },
      project,
      now,
    );
    if (!sceneResult.ok) throw new Error(sceneResult.error.message);

    expect(sceneResult.bible.characterNotes).toEqual([characterNote]);
    expect(sceneResult.bible.sceneNotes).toEqual([sceneNote]);
    expect(storyBibleEntryUsageSceneIds(sceneResult.bible, school.id)).toEqual([
      "scene-opening",
    ]);
  });

  it("rejects notes pointing outside the Project", () => {
    const project = projectWithEntities();
    const source = createEmptyStoryBible(project.id, now);
    const result = applyStoryBibleCommand(
      source,
      {
        type: "character-note.upsert",
        payload: {
          characterId: "missing",
          background: "",
          goal: "",
          secret: "",
          speechStyle: "",
          arc: "",
          relationshipNotes: "",
          tags: [],
        },
      },
      project,
      now,
    );
    expect(result.ok).toBe(false);
  });

  it("clears child and scene references when an entry is deleted", () => {
    const project = projectWithEntities();
    const bible = assertStoryBible(
      {
        ...createEmptyStoryBible(project.id, now),
        entries: [
          school,
          {
            ...school,
            id: "location-classroom",
            name: "教室",
            parentEntryId: school.id,
          },
        ],
        sceneNotes: [
          {
            sceneId: "scene-opening",
            locationEntryId: school.id,
            timeOfDay: "",
            purpose: "",
            foreshadowing: "",
            notes: "",
            characterIds: [],
          },
        ],
      },
      project,
    );
    const result = applyStoryBibleCommand(
      bible,
      { type: "entry.delete", payload: { entryId: school.id } },
      project,
      now,
    );
    if (!result.ok) throw new Error(result.error.message);
    expect(result.bible.entries[0].parentEntryId).toBeUndefined();
    expect(result.bible.sceneNotes[0].locationEntryId).toBeUndefined();
  });

  it("reconciles removed Project entities without changing the source", () => {
    const project = projectWithEntities();
    const bible = assertStoryBible(
      {
        ...createEmptyStoryBible(project.id, now),
        characterNotes: [
          {
            characterId: "character-hero",
            background: "背景",
            goal: "",
            secret: "",
            speechStyle: "",
            arc: "",
            relationshipNotes: "",
            tags: [],
          },
        ],
        sceneNotes: [
          {
            sceneId: "scene-opening",
            timeOfDay: "",
            purpose: "",
            foreshadowing: "",
            notes: "",
            characterIds: ["character-hero"],
          },
        ],
      },
      project,
    );
    const emptyProject = createBlankProject("削除後");
    emptyProject.id = project.id;
    const reconciled = reconcileStoryBible(
      bible,
      emptyProject,
      "2026-07-27T02:00:00Z",
    );
    expect(reconciled.characterNotes).toEqual([]);
    expect(reconciled.sceneNotes).toEqual([]);
    expect(bible.characterNotes).toHaveLength(1);
  });

  it("detects empty optional notes", () => {
    expect(
      isCharacterBibleNoteEmpty({
        characterId: "character-hero",
        background: "",
        goal: "",
        secret: "",
        speechStyle: "",
        arc: "",
        relationshipNotes: "",
        tags: [],
      }),
    ).toBe(true);
    expect(
      isSceneBibleNoteEmpty({
        sceneId: "scene-opening",
        timeOfDay: "",
        purpose: "",
        foreshadowing: "",
        notes: "",
        characterIds: [],
      }),
    ).toBe(true);
  });

  it("rejects duplicate ids, Project mismatches, and unsupported versions", () => {
    const project = projectWithEntities();
    expect(() =>
      assertStoryBible(
        {
          ...createEmptyStoryBible("another-project", now),
          entries: [school, school],
        },
        project,
      ),
    ).toThrow();
    expect(() =>
      assertStoryBible({
        ...createEmptyStoryBible(project.id, now),
        version: 2,
      }),
    ).toThrow();
    expect(() =>
      assertStoryBible({
        ...createEmptyStoryBible(project.id, now),
        entries: [{ ...school, tags: ["学園", "学園"] }],
      }),
    ).toThrow();
  });
});
