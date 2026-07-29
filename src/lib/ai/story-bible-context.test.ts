import { describe, expect, it } from "vitest";
import { createEmptyStoryBible } from "../bible/story-bible";
import type { StudioStoryBible } from "../bible/types";
import {
  buildSelectedStoryBibleContext,
  createEmptyStoryBibleContextSelection,
  isSelectedStoryBibleContextEmpty,
  isStoryBibleContextSelectionEmpty,
  MAX_STORY_BIBLE_CONTEXT_ENTRIES,
  selectedStoryBibleContextHasSensitiveFields,
  summarizeStoryBibleContextSelection,
} from "./story-bible-context";

function sampleBible(): StudioStoryBible {
  const bible = createEmptyStoryBible("project-test");
  bible.entries = [
    {
      id: "entry-world",
      category: "world",
      name: "学園都市",
      summary: "舞台",
      details: "詳細",
      tags: ["舞台"],
    },
    {
      id: "entry-loc",
      category: "location",
      name: "屋上",
      summary: "場所",
      details: "詳細",
      tags: [],
    },
  ];
  bible.characterNotes = [
    {
      characterId: "character-hero",
      background: "転校生",
      goal: "真実を知る",
      secret: "記憶喪失",
      speechStyle: "丁寧",
      arc: "成長",
      relationshipNotes: "",
      tags: [],
    },
    {
      characterId: "character-friend",
      background: "同級生",
      goal: "普通の日常",
      secret: "",
      speechStyle: "フランク",
      arc: "",
      relationshipNotes: "",
      tags: [],
    },
  ];
  bible.sceneNotes = [
    {
      sceneId: "scene-1",
      purpose: "出会い",
      timeOfDay: "夕方",
      foreshadowing: "屋上の鍵",
      notes: "メモ",
      characterIds: ["character-hero"],
    },
    {
      sceneId: "scene-2",
      purpose: "日常",
      timeOfDay: "昼",
      foreshadowing: "  ",
      notes: "",
      characterIds: [],
    },
  ];
  return bible;
}

describe("story bible AI context", () => {
  it("starts with an empty selection that sends nothing", () => {
    const selection = createEmptyStoryBibleContextSelection();
    expect(isStoryBibleContextSelectionEmpty(selection)).toBe(true);
    const result = buildSelectedStoryBibleContext(sampleBible(), selection);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(isSelectedStoryBibleContextEmpty(result.context)).toBe(true);
    expect(selectedStoryBibleContextHasSensitiveFields(result.context)).toBe(
      false,
    );
  });

  it("builds a deterministic snippet from selected records and ignores missing ids", () => {
    const bible = sampleBible();
    const result = buildSelectedStoryBibleContext(bible, {
      entryIds: ["entry-world", "missing-entry", "entry-world"],
      characterIds: ["character-friend", "missing-character"],
      sceneIds: ["scene-2"],
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.context.entries).toHaveLength(1);
    expect(result.context.entries[0].id).toBe("entry-world");
    expect(result.context.characterNotes).toHaveLength(1);
    expect(result.context.characterNotes[0].characterId).toBe(
      "character-friend",
    );
    expect(result.context.sceneNotes).toHaveLength(1);
    expect(result.context.sceneNotes[0].sceneId).toBe("scene-2");
    expect(selectedStoryBibleContextHasSensitiveFields(result.context)).toBe(
      false,
    );
    expect(
      summarizeStoryBibleContextSelection(
        {
          entryIds: ["entry-world", "missing-entry", "entry-world"],
          characterIds: ["character-friend", "missing-character"],
          sceneIds: ["scene-2"],
        },
        result.context,
      ),
    ).toContain("欠損");
  });

  it("detects non-empty secret and foreshadowing as sensitive", () => {
    const bible = sampleBible();
    const withSecret = buildSelectedStoryBibleContext(bible, {
      entryIds: [],
      characterIds: ["character-hero"],
      sceneIds: [],
    });
    expect(withSecret.ok).toBe(true);
    if (!withSecret.ok) return;
    expect(selectedStoryBibleContextHasSensitiveFields(withSecret.context)).toBe(
      true,
    );

    const withForeshadowing = buildSelectedStoryBibleContext(bible, {
      entryIds: [],
      characterIds: [],
      sceneIds: ["scene-1"],
    });
    expect(withForeshadowing.ok).toBe(true);
    if (!withForeshadowing.ok) return;
    expect(
      selectedStoryBibleContextHasSensitiveFields(withForeshadowing.context),
    ).toBe(true);
  });

  it("rejects selections that exceed the record limit", () => {
    const bible = sampleBible();
    const result = buildSelectedStoryBibleContext(bible, {
      entryIds: Array.from(
        { length: MAX_STORY_BIBLE_CONTEXT_ENTRIES + 1 },
        (_, index) => `entry-${index}`,
      ),
      characterIds: [],
      sceneIds: [],
    });
    expect(result).toEqual({
      ok: false,
      error: {
        code: "SELECTION_LIMIT",
        message: `設定資料エントリーは最大${MAX_STORY_BIBLE_CONTEXT_ENTRIES}件まで選べます。`,
      },
    });
  });

  it("rejects snippets that exceed the byte limit", () => {
    const bible = createEmptyStoryBible("project-test");
    bible.entries = [
      {
        id: "entry-huge",
        category: "world",
        name: "巨大",
        summary: "x".repeat(200_000),
        details: "y".repeat(200_000),
        tags: [],
      },
    ];
    const result = buildSelectedStoryBibleContext(bible, {
      entryIds: ["entry-huge"],
      characterIds: [],
      sceneIds: [],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("CONTEXT_TOO_LARGE");
  });

  it("does not mutate the source bible when building a snippet", () => {
    const bible = sampleBible();
    const before = structuredClone(bible);
    const result = buildSelectedStoryBibleContext(bible, {
      entryIds: ["entry-world"],
      characterIds: ["character-hero"],
      sceneIds: ["scene-1"],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    result.context.entries[0].name = "書き換え";
    result.context.characterNotes[0].secret = "漏洩";
    expect(bible).toEqual(before);
  });
});
