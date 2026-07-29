import type { StudioStoryBible } from "../bible/types";
import type { Project, StoryNode } from "../domain/types";

export type StoryBibleSearchTab = "entries" | "characters" | "scenes";

export type ProjectSearchTarget =
  | { mode: "characters"; characterId: string }
  | { mode: "story"; sceneId: string; nodeId?: string }
  | { mode: "variables"; variableId: string }
  | {
      mode: "bible";
      tab: StoryBibleSearchTab;
      entityId: string;
    };

export type ProjectSearchResultKind =
  | "character"
  | "scene"
  | "story-node"
  | "variable"
  | "bible-entry"
  | "bible-character-note"
  | "bible-scene-note";

export interface ProjectSearchResult {
  id: string;
  kind: ProjectSearchResultKind;
  kindLabel: string;
  title: string;
  location: string;
  snippet: string;
  target: ProjectSearchTarget;
}

const MAX_RESULTS = 80;

export function searchProject(
  project: Project,
  bible: StudioStoryBible,
  rawQuery: string,
  requestedLimit = MAX_RESULTS,
): ProjectSearchResult[] {
  const tokens = tokenize(rawQuery);
  if (tokens.length === 0) return [];
  const finiteLimit = Number.isFinite(requestedLimit)
    ? Math.floor(requestedLimit)
    : MAX_RESULTS;
  const limit = Math.min(
    MAX_RESULTS,
    Math.max(0, finiteLimit),
  );
  if (limit === 0) return [];

  const results: ProjectSearchResult[] = [];
  const add = (
    searchable: string[],
    result: Omit<ProjectSearchResult, "snippet">,
  ): void => {
    if (results.length >= limit || !matchesAll(searchable, tokens)) return;
    results.push({
      ...result,
      snippet: makeSnippet(searchable, tokens),
    });
  };

  for (const character of project.characters) {
    add(
      [character.name, character.summary, ...character.traits],
      {
        id: `character:${character.id}`,
        kind: "character",
        kindLabel: "CHARACTER",
        title: character.name,
        location: "キャラクター",
        target: { mode: "characters", characterId: character.id },
      },
    );
  }

  for (const scene of project.story.scenes) {
    add(
      [scene.title],
      {
        id: `scene:${scene.id}`,
        kind: "scene",
        kindLabel: "SCENE",
        title: scene.title,
        location: "ストーリー",
        target: { mode: "story", sceneId: scene.id },
      },
    );
    for (const node of scene.nodes) {
      const searchable = searchableNodeText(project, node);
      if (searchable.length === 0) continue;
      add(searchable, {
        id: `node:${scene.id}:${node.id}`,
        kind: "story-node",
        kindLabel: nodeKindLabel(node),
        title: nodeTitle(project, node),
        location: scene.title,
        target: { mode: "story", sceneId: scene.id, nodeId: node.id },
      });
    }
  }

  for (const variable of project.variables) {
    add(
      [variable.name, variable.description],
      {
        id: `variable:${variable.id}`,
        kind: "variable",
        kindLabel: "VARIABLE",
        title: variable.name,
        location: "変数",
        target: { mode: "variables", variableId: variable.id },
      },
    );
  }

  for (const entry of bible.entries) {
    add(
      [entry.name, entry.summary, entry.details, ...entry.tags],
      {
        id: `bible-entry:${entry.id}`,
        kind: "bible-entry",
        kindLabel: "STORY BIBLE",
        title: entry.name,
        location: "設定資料 · 世界・場所",
        target: { mode: "bible", tab: "entries", entityId: entry.id },
      },
    );
  }

  for (const note of bible.characterNotes) {
    const character = project.characters.find(
      (candidate) => candidate.id === note.characterId,
    );
    if (!character) continue;
    add(
      [
        character.name,
        note.background,
        note.goal,
        note.secret,
        note.speechStyle,
        note.arc,
        note.relationshipNotes,
        ...note.tags,
      ],
      {
        id: `bible-character:${note.characterId}`,
        kind: "bible-character-note",
        kindLabel: "人物補足",
        title: `${character.name}の人物設計`,
        location: "設定資料 · 人物補足",
        target: {
          mode: "bible",
          tab: "characters",
          entityId: note.characterId,
        },
      },
    );
  }

  for (const note of bible.sceneNotes) {
    const scene = project.story.scenes.find(
      (candidate) => candidate.id === note.sceneId,
    );
    if (!scene) continue;
    const location = bible.entries.find(
      (entry) => entry.id === note.locationEntryId,
    );
    const castNames = note.characterIds.flatMap((characterId) => {
      const character = project.characters.find(
        (candidate) => candidate.id === characterId,
      );
      return character ? [character.name] : [];
    });
    add(
      [
        scene.title,
        location?.name ?? "",
        note.timeOfDay,
        note.purpose,
        note.foreshadowing,
        note.notes,
        ...castNames,
      ],
      {
        id: `bible-scene:${note.sceneId}`,
        kind: "bible-scene-note",
        kindLabel: "シーン補足",
        title: `${scene.title}の演出設計`,
        location: "設定資料 · シーン補足",
        target: {
          mode: "bible",
          tab: "scenes",
          entityId: note.sceneId,
        },
      },
    );
  }

  return results;
}

function searchableNodeText(project: Project, node: StoryNode): string[] {
  if (node.type === "dialogue" || node.type === "narration") {
    return [node.text];
  }
  if (node.type === "choice") {
    return node.choices.map((choice) => choice.label);
  }
  if (node.type === "stage") {
    const action = node.action;
    const asset =
      "assetId" in action && action.assetId
        ? project.assets.find(
            (candidate) => candidate.id === action.assetId,
          )
        : undefined;
    const character =
      "characterId" in action
        ? project.characters.find(
            (candidate) => candidate.id === action.characterId,
          )
        : undefined;
    return [
      stageActionLabel(action.type),
      asset?.name ?? "",
      character?.name ?? "",
      "expression" in action ? action.expression : "",
      "position" in action
        ? portraitPositionLabel(action.position)
        : "",
      "position" in action ? action.position : "",
      "durationMs" in action ? `${action.durationMs}ms` : "",
      "durationMs" in action ? String(action.durationMs) : "",
    ];
  }
  return [];
}

function nodeKindLabel(node: StoryNode): string {
  if (node.type === "dialogue") return "DIALOGUE";
  if (node.type === "narration") return "NARRATION";
  if (node.type === "choice") return "CHOICE";
  if (node.type === "stage") return "STAGE";
  if (node.type === "command") return "COMMAND";
  if (node.type === "jump") return "JUMP";
  if (node.type === "branch") return "BRANCH";
  return "END";
}

function nodeTitle(project: Project, node: StoryNode): string {
  if (node.type === "dialogue") {
    return (
      project.characters.find(
        (character) => character.id === node.characterId,
      )?.name ?? "話者不明"
    );
  }
  if (node.type === "narration") return "ナレーション";
  if (node.type === "choice") return "選択肢";
  if (node.type === "stage") return stageActionLabel(node.action.type);
  if (node.type === "command") return "変数操作";
  if (node.type === "jump") return "シーン移動";
  if (node.type === "branch") return "条件分岐";
  return "終了";
}

function stageActionLabel(type: Extract<StoryNode, { type: "stage" }>["action"]["type"]): string {
  if (type === "background.set") return "背景設定";
  if (type === "bgm.play") return "BGM開始";
  if (type === "bgm.stop") return "BGM停止";
  if (type === "se.play") return "SE再生";
  if (type === "portrait.show") return "立ち絵表示";
  if (type === "portrait.hide") return "立ち絵退場";
  if (type === "portrait.move") return "立ち絵移動";
  if (type === "fade.out") return "フェードアウト";
  if (type === "fade.in") return "フェードイン";
  if (type === "wait") return "待機";
  return "立ち絵表情変更";
}

function portraitPositionLabel(position: string): string {
  if (position === "left") return "左";
  if (position === "center") return "中央";
  return "右";
}

function tokenize(value: string): string[] {
  return normalize(value).split(/\s+/u).filter(Boolean);
}

function matchesAll(values: string[], tokens: string[]): boolean {
  const haystack = normalize(values.filter(Boolean).join("\n"));
  return tokens.every((token) => haystack.includes(token));
}

function makeSnippet(values: string[], tokens: string[]): string {
  const compact = values
    .filter(Boolean)
    .join(" · ")
    .replace(/\s+/gu, " ")
    .trim();
  if (!compact) return "本文は未入力です";
  const normalized = normalize(compact);
  const firstMatch = tokens.reduce((index, token) => {
    const candidate = normalized.indexOf(token);
    if (candidate < 0) return index;
    return index < 0 ? candidate : Math.min(index, candidate);
  }, -1);
  const maximum = 96;
  if (compact.length <= maximum) return compact;
  const start = Math.max(0, firstMatch - 24);
  const end = Math.min(compact.length, start + maximum);
  return `${start > 0 ? "…" : ""}${compact.slice(start, end)}${
    end < compact.length ? "…" : ""
  }`;
}

function normalize(value: string): string {
  return value.normalize("NFKC").trim().toLocaleLowerCase("ja");
}
