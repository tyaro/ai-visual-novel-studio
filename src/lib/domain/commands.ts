import type {
  Asset,
  Character,
  Project,
  ProjectSettings,
  Scene,
  VariableDefinition,
} from "./types";

export type ProjectCommand =
  | { type: "project.rename"; payload: { title: string } }
  | { type: "character.upsert"; payload: Character }
  | { type: "asset.upsert"; payload: Asset }
  | { type: "story.scene.upsert"; payload: Scene }
  | { type: "story.start.set"; payload: { sceneId: string | null } }
  | { type: "variable.upsert"; payload: VariableDefinition }
  | { type: "settings.update"; payload: Partial<ProjectSettings> }
  | {
      type: "entity.delete";
      payload: {
        entityType: "character" | "asset" | "scene" | "variable";
        id: string;
      };
    };

export type CommandErrorCode =
  | "INVALID_COMMAND"
  | "INVALID_VALUE"
  | "NOT_FOUND"
  | "ENTITY_IN_USE";

export interface CommandError {
  code: CommandErrorCode;
  message: string;
}

export type CommandResult =
  | { ok: true; project: Project }
  | { ok: false; error: CommandError };

export function applyProjectCommand(
  source: Project,
  command: ProjectCommand,
  now = new Date().toISOString(),
): CommandResult {
  const project = structuredClone(source);

  switch (command.type) {
    case "project.rename": {
      if (isBlank(command.payload.title)) {
        return invalid("プロジェクト名を空にすることはできません。");
      }
      project.title = command.payload.title.trim();
      break;
    }

    case "character.upsert": {
      const character = command.payload;
      if (isBlank(character.id) || isBlank(character.name)) {
        return invalid("キャラクターのIDと名前は必須です。");
      }
      upsert(project.characters, structuredClone(character));
      break;
    }

    case "asset.upsert": {
      const asset = command.payload;
      if (isBlank(asset.id) || isBlank(asset.name) || isBlank(asset.relativePath)) {
        return invalid("アセットのID、名前、相対パスは必須です。");
      }
      upsert(project.assets, structuredClone(asset));
      break;
    }

    case "story.scene.upsert": {
      const scene = command.payload;
      if (isBlank(scene.id) || isBlank(scene.title)) {
        return invalid("シーンのIDとタイトルは必須です。");
      }
      upsert(project.story.scenes, structuredClone(scene));
      break;
    }

    case "story.start.set": {
      const { sceneId } = command.payload;
      if (sceneId !== null && !project.story.scenes.some((scene) => scene.id === sceneId)) {
        return notFound(`開始シーン '${sceneId}' が見つかりません。`);
      }
      project.story.startSceneId = sceneId;
      break;
    }

    case "variable.upsert": {
      const variable = command.payload;
      if (isBlank(variable.id) || isBlank(variable.name)) {
        return invalid("変数のIDと名前は必須です。");
      }
      if (typeof variable.initialValue !== variable.type) {
        return invalid("変数の型と初期値の型が一致しません。");
      }
      upsert(project.variables, structuredClone(variable));
      break;
    }

    case "settings.update": {
      const settings = { ...project.settings, ...command.payload };
      if (!isPositiveInteger(settings.gameWidth) || !isPositiveInteger(settings.gameHeight)) {
        return invalid("ゲーム画面の幅と高さは正の整数で指定してください。");
      }
      if (!Number.isFinite(settings.textSpeed) || settings.textSpeed < 0) {
        return invalid("テキスト速度は0以上で指定してください。");
      }
      project.settings = settings;
      break;
    }

    case "entity.delete": {
      const deletionError = deleteEntity(project, command.payload.entityType, command.payload.id);
      if (deletionError) return { ok: false, error: deletionError };
      break;
    }

    default:
      return {
        ok: false,
        error: { code: "INVALID_COMMAND", message: "未対応のProject Commandです。" },
      };
  }

  project.updatedAt = now;
  return { ok: true, project };
}

function deleteEntity(
  project: Project,
  entityType: "character" | "asset" | "scene" | "variable",
  id: string,
): CommandError | null {
  if (entityType === "character") {
    const referenced = project.story.scenes.some((scene) =>
      scene.nodes.some((node) => node.type === "dialogue" && node.characterId === id),
    );
    if (referenced) return inUse("このキャラクターは台詞から参照されています。");
    return removeById(project.characters, id);
  }

  if (entityType === "asset") {
    const referencedByCharacter = project.characters.some((character) =>
      character.portraits.some((portrait) => portrait.assetId === id),
    );
    const referencedByStory = project.story.scenes.some(
      (scene) =>
        scene.backgroundAssetId === id ||
        scene.bgmAssetId === id ||
        scene.nodes.some((node) => node.type === "dialogue" && node.voiceAssetId === id),
    );
    if (referencedByCharacter || referencedByStory) {
      return inUse("このアセットはキャラクターまたはシーンから参照されています。");
    }
    return removeById(project.assets, id);
  }

  if (entityType === "scene") {
    const referencedAsStart = project.story.startSceneId === id;
    const referencedByChoice = project.story.scenes.some((scene) =>
      scene.nodes.some(
        (node) =>
          node.type === "choice" && node.choices.some((choice) => choice.targetSceneId === id),
      ),
    );
    if (referencedAsStart || referencedByChoice) {
      return inUse("このシーンは開始地点または選択肢から参照されています。");
    }
    return removeById(project.story.scenes, id);
  }

  const referenced = project.story.scenes.some((scene) =>
    scene.nodes.some((node) => {
      if (node.type === "choice") {
        return node.choices.some(
          (choice) =>
            choice.condition?.variableId === id ||
            choice.effects?.some((effect) => effect.variableId === id),
        );
      }
      return node.type === "command" && node.effects.some((effect) => effect.variableId === id);
    }),
  );
  if (referenced) return inUse("この変数は条件またはコマンドから参照されています。");
  return removeById(project.variables, id);
}

function upsert<T extends { id: string }>(items: T[], item: T): void {
  const index = items.findIndex((candidate) => candidate.id === item.id);
  if (index === -1) items.push(item);
  else items[index] = item;
}

function removeById<T extends { id: string }>(items: T[], id: string): CommandError | null {
  const index = items.findIndex((item) => item.id === id);
  if (index === -1) return { code: "NOT_FOUND", message: `ID '${id}' が見つかりません。` };
  items.splice(index, 1);
  return null;
}

function isBlank(value: string): boolean {
  return value.trim().length === 0;
}

function isPositiveInteger(value: number): boolean {
  return Number.isInteger(value) && value > 0;
}

function invalid(message: string): CommandResult {
  return { ok: false, error: { code: "INVALID_VALUE", message } };
}

function notFound(message: string): CommandResult {
  return { ok: false, error: { code: "NOT_FOUND", message } };
}

function inUse(message: string): CommandError {
  return { code: "ENTITY_IN_USE", message };
}
