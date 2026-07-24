import { PROJECT_SCHEMA_VERSION, type Project } from "./types";

export function createBlankProject(title: string, now = new Date().toISOString()): Project {
  const normalizedTitle = title.trim();
  const identifier = makeIdentifier();
  return {
    schemaVersion: PROJECT_SCHEMA_VERSION,
    id: `project-${identifier}`,
    title: normalizedTitle,
    description: "",
    createdAt: now,
    updatedAt: now,
    characters: [],
    assets: [],
    story: {
      startSceneId: null,
      scenes: [],
    },
    variables: [],
    settings: {
      locale: "ja-JP",
      gameWidth: 1280,
      gameHeight: 720,
      textSpeed: 32,
      windowTitle: normalizedTitle,
    },
  };
}
function makeIdentifier(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}
