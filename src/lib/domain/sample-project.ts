import { PROJECT_SCHEMA_VERSION, type Project } from "./types";

export const sampleProject: Project = {
  schemaVersion: PROJECT_SCHEMA_VERSION,
  id: "project-spring-memory",
  title: "春風メモリーズ",
  description: "卒業を前に、忘れていた約束を探す学園恋愛ノベル。",
  createdAt: "2026-07-22T00:00:00.000Z",
  updatedAt: "2026-07-22T00:00:00.000Z",
  characters: [
    {
      id: "character-akari",
      name: "朝倉あかり",
      role: "heroine",
      summary: "幼なじみ。明るく見えるが、卒業について言えないことがある。",
      traits: ["快活", "世話焼き", "秘密を抱えている"],
      portraits: [],
    },
  ],
  assets: [
    {
      id: "asset-classroom-evening",
      type: "background",
      name: "夕方の教室",
      relativePath: "assets/backgrounds/classroom-evening.png",
      mediaType: "image/png",
      width: 1920,
      height: 1080,
    },
  ],
  story: {
    startSceneId: "scene-prologue",
    scenes: [
      {
        id: "scene-prologue",
        title: "プロローグ — 放課後の約束",
        backgroundAssetId: "asset-classroom-evening",
        nodes: [
          {
            id: "node-1",
            type: "narration",
            text: "三月の風が、誰もいない教室のカーテンを揺らしていた。",
          },
          {
            id: "node-2",
            type: "dialogue",
            characterId: "character-akari",
            expression: "smile",
            text: "ねえ、昔ここで交わした約束、覚えてる？",
          },
          { id: "node-3", type: "end", endingName: "プロローグ終了" },
        ],
      },
    ],
  },
  variables: [],
  settings: {
    locale: "ja-JP",
    gameWidth: 1280,
    gameHeight: 720,
    textSpeed: 32,
    windowTitle: "春風メモリーズ",
  },
};
