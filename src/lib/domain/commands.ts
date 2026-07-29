import type {
  Asset,
  Character,
  ConditionExpression,
  Project,
  ProjectSettings,
  Scene,
  VariableCondition,
  VariableDefinition,
  VariableEffect,
  VariableValue,
} from "./types";
import {
  FADE_DURATION_MS_MAX,
  FADE_DURATION_MS_MIN,
  WAIT_DURATION_MS_MAX,
  WAIT_DURATION_MS_MIN,
} from "./types";
import { findAssetReferences } from "./asset-references";
import {
  conditionReferencesVariable,
  isConditionGroup,
  MAX_CONDITION_GROUP_SIZE,
  MIN_CONDITION_GROUP_SIZE,
} from "./conditions";

export interface DuplicateIdMapping {
  sourceId: string;
  duplicateId: string;
}

export interface DuplicateChoiceIdMapping extends DuplicateIdMapping {
  sourceNodeId: string;
}

export type DuplicateSceneCommand = {
  type: "story.scene.duplicate";
  payload: {
    sourceSceneId: string;
    duplicateSceneId: string;
    nodeIds: DuplicateIdMapping[];
    choiceIds: DuplicateChoiceIdMapping[];
  };
};

export type DuplicateNodeCommand = {
  type: "story.node.duplicate";
  payload: {
    sceneId: string;
    sourceNodeId: string;
    duplicateNodeId: string;
    choiceIds: DuplicateIdMapping[];
  };
};

export type ProjectCommand =
  | {
      type: "project.rename";
      payload: { title: string; description?: string };
    }
  | { type: "character.upsert"; payload: Character }
  | { type: "asset.upsert"; payload: Asset }
  | { type: "story.scene.upsert"; payload: Scene }
  | DuplicateSceneCommand
  | DuplicateNodeCommand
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
      if (command.payload.description !== undefined) {
        project.description = command.payload.description.trim();
      }
      break;
    }

    case "character.upsert": {
      const character = {
        ...structuredClone(command.payload),
        portraits: command.payload.portraits.map((portrait) => ({
          ...portrait,
          expression: portrait.expression.trim(),
        })),
      };
      if (isBlank(character.id) || isBlank(character.name)) {
        return invalid("キャラクターのIDと名前は必須です。");
      }
      upsert(project.characters, character);
      const characterError = validateCharacter(project, character);
      if (characterError) return { ok: false, error: characterError };
      for (const scene of project.story.scenes) {
        const sceneError = validateScene(project, scene);
        if (sceneError) return { ok: false, error: sceneError };
      }
      break;
    }

    case "asset.upsert": {
      const asset = command.payload;
      if (isBlank(asset.id) || isBlank(asset.name) || isBlank(asset.relativePath)) {
        return invalid("アセットのID、名前、相対パスは必須です。");
      }
      upsert(project.assets, structuredClone(asset));
      for (const character of project.characters) {
        const characterError = validateCharacter(project, character);
        if (characterError) return { ok: false, error: characterError };
      }
      for (const scene of project.story.scenes) {
        const sceneError = validateScene(project, scene);
        if (sceneError) return { ok: false, error: sceneError };
      }
      break;
    }

    case "story.scene.upsert": {
      const scene = structuredClone(command.payload);
      for (const node of scene.nodes) {
        if (node.type === "dialogue" && node.expression !== undefined) {
          node.expression = node.expression.trim();
        }
      }
      if (isBlank(scene.id) || isBlank(scene.title)) {
        return invalid("シーンのIDとタイトルは必須です。");
      }
      upsert(project.story.scenes, structuredClone(scene));
      const sceneError = validateScene(project, scene);
      if (sceneError) return { ok: false, error: sceneError };
      break;
    }

    case "story.scene.duplicate": {
      const duplicationError = duplicateScene(project, command.payload);
      if (duplicationError) return { ok: false, error: duplicationError };
      break;
    }

    case "story.node.duplicate": {
      const duplicationError = duplicateNode(project, command.payload);
      if (duplicationError) return { ok: false, error: duplicationError };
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
      for (const scene of project.story.scenes) {
        const sceneError = validateScene(project, scene);
        if (sceneError) return { ok: false, error: sceneError };
      }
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
      if (isBlank(settings.windowTitle)) {
        return invalid("ウィンドウタイトルを空にすることはできません。");
      }
      settings.windowTitle = settings.windowTitle.trim();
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

export function applyProjectCommands(
  source: Project,
  commands: ProjectCommand[],
  now = new Date().toISOString(),
): CommandResult {
  let project = structuredClone(source);
  for (const command of commands) {
    const result = applyProjectCommand(project, command, now);
    if (!result.ok) return result;
    project = result.project;
  }
  return { ok: true, project };
}

function duplicateScene(
  project: Project,
  payload: DuplicateSceneCommand["payload"],
): CommandError | null {
  const sourceIndex = project.story.scenes.findIndex(
    (scene) => scene.id === payload.sourceSceneId,
  );
  if (sourceIndex < 0) {
    return notFoundError(`複製元シーン '${payload.sourceSceneId}' が見つかりません。`);
  }
  if (
    isBlank(payload.duplicateSceneId) ||
    project.story.scenes.some((scene) => scene.id === payload.duplicateSceneId)
  ) {
    return invalidError("複製先Scene IDは空にできず、既存Scene IDと重複できません。");
  }

  const source = project.story.scenes[sourceIndex];
  const nodeIdResult = validateIdMappings(
    payload.nodeIds,
    source.nodes.map((node) => node.id),
    project.story.scenes.flatMap((scene) => scene.nodes.map((node) => node.id)),
    "Node",
  );
  if (!nodeIdResult.ok) return nodeIdResult.error;

  const sourceChoices = source.nodes.flatMap((node) =>
    node.type === "choice"
      ? node.choices.map((choice) => ({
          sourceNodeId: node.id,
          sourceId: choice.id,
        }))
      : [],
  );
  const choiceIdResult = validateChoiceIdMappings(
    payload.choiceIds,
    sourceChoices,
    project.story.scenes.flatMap((scene) =>
      scene.nodes.flatMap((node) =>
        node.type === "choice" ? node.choices.map((choice) => choice.id) : [],
      ),
    ),
  );
  if (!choiceIdResult.ok) return choiceIdResult.error;

  const duplicate: Scene = {
    ...structuredClone(source),
    id: payload.duplicateSceneId,
    title: nextDuplicateSceneTitle(project, source.title),
    nodes: source.nodes.map((node) => {
      const cloned = structuredClone(node);
      cloned.id = nodeIdResult.ids.get(node.id)!;
      if (cloned.type === "choice") {
        cloned.choices = cloned.choices.map((choice) => ({
          ...choice,
          id: choiceIdResult.ids.get(choiceMappingKey(node.id, choice.id))!,
          targetSceneId:
            choice.targetSceneId === source.id
              ? payload.duplicateSceneId
              : choice.targetSceneId,
        }));
      } else if (cloned.type === "jump" && cloned.targetSceneId === source.id) {
        cloned.targetSceneId = payload.duplicateSceneId;
      } else if (cloned.type === "branch") {
        if (cloned.trueSceneId === source.id) {
          cloned.trueSceneId = payload.duplicateSceneId;
        }
        if (cloned.falseSceneId === source.id) {
          cloned.falseSceneId = payload.duplicateSceneId;
        }
      }
      return cloned;
    }),
  };
  project.story.scenes.splice(sourceIndex + 1, 0, duplicate);
  return validateScene(project, duplicate);
}

function duplicateNode(
  project: Project,
  payload: DuplicateNodeCommand["payload"],
): CommandError | null {
  const scene = project.story.scenes.find(
    (candidate) => candidate.id === payload.sceneId,
  );
  if (!scene) {
    return notFoundError(`Nodeを複製するシーン '${payload.sceneId}' が見つかりません。`);
  }
  const sourceIndex = scene.nodes.findIndex(
    (node) => node.id === payload.sourceNodeId,
  );
  if (sourceIndex < 0) {
    return notFoundError(`複製元Node '${payload.sourceNodeId}' が見つかりません。`);
  }
  if (
    isBlank(payload.duplicateNodeId) ||
    project.story.scenes.some((candidate) =>
      candidate.nodes.some((node) => node.id === payload.duplicateNodeId),
    )
  ) {
    return invalidError("複製先Node IDは空にできず、既存Node IDと重複できません。");
  }

  const source = scene.nodes[sourceIndex];
  const sourceChoiceIds =
    source.type === "choice" ? source.choices.map((choice) => choice.id) : [];
  const choiceIdResult = validateIdMappings(
    payload.choiceIds,
    sourceChoiceIds,
    project.story.scenes.flatMap((candidate) =>
      candidate.nodes.flatMap((node) =>
        node.type === "choice" ? node.choices.map((choice) => choice.id) : [],
      ),
    ),
    "Choice",
  );
  if (!choiceIdResult.ok) return choiceIdResult.error;

  const duplicate = structuredClone(source);
  duplicate.id = payload.duplicateNodeId;
  if (duplicate.type === "choice") {
    duplicate.choices = duplicate.choices.map((choice) => ({
      ...choice,
      id: choiceIdResult.ids.get(choice.id)!,
    }));
  }
  scene.nodes.splice(sourceIndex + 1, 0, duplicate);
  return validateScene(project, scene);
}

function validateIdMappings(
  mappings: DuplicateIdMapping[],
  sourceIds: string[],
  occupiedIds: string[],
  label: string,
):
  | { ok: true; ids: Map<string, string> }
  | { ok: false; error: CommandError } {
  if (!Array.isArray(mappings)) {
    return {
      ok: false,
      error: invalidError(`${label} ID対応表の形式が不正です。`),
    };
  }
  const expected = new Set(sourceIds);
  const occupied = new Set(occupiedIds);
  const ids = new Map<string, string>();
  const duplicates = new Set<string>();
  for (const mapping of mappings) {
    if (
      !mapping ||
      typeof mapping.sourceId !== "string" ||
      typeof mapping.duplicateId !== "string" ||
      isBlank(mapping.sourceId) ||
      isBlank(mapping.duplicateId) ||
      !expected.has(mapping.sourceId) ||
      ids.has(mapping.sourceId) ||
      occupied.has(mapping.duplicateId) ||
      duplicates.has(mapping.duplicateId)
    ) {
      return {
        ok: false,
        error: invalidError(
          `${label} ID対応表に不足、余分なID、重複、または既存IDとの衝突があります。`,
        ),
      };
    }
    ids.set(mapping.sourceId, mapping.duplicateId);
    duplicates.add(mapping.duplicateId);
  }
  if (ids.size !== expected.size) {
    return {
      ok: false,
      error: invalidError(`${label} ID対応表に不足または余分なIDがあります。`),
    };
  }
  return { ok: true, ids };
}

function validateChoiceIdMappings(
  mappings: DuplicateChoiceIdMapping[],
  sourceChoices: Array<{ sourceNodeId: string; sourceId: string }>,
  occupiedIds: string[],
):
  | { ok: true; ids: Map<string, string> }
  | { ok: false; error: CommandError } {
  if (!Array.isArray(mappings)) {
    return {
      ok: false,
      error: invalidError("Choice ID対応表の形式が不正です。"),
    };
  }
  const expected = new Set(
    sourceChoices.map((choice) =>
      choiceMappingKey(choice.sourceNodeId, choice.sourceId),
    ),
  );
  const occupied = new Set(occupiedIds);
  const ids = new Map<string, string>();
  const duplicates = new Set<string>();
  for (const mapping of mappings) {
    if (
      !mapping ||
      typeof mapping.sourceNodeId !== "string" ||
      typeof mapping.sourceId !== "string" ||
      typeof mapping.duplicateId !== "string" ||
      isBlank(mapping.sourceNodeId) ||
      isBlank(mapping.sourceId) ||
      isBlank(mapping.duplicateId)
    ) {
      return {
        ok: false,
        error: invalidError("Choice ID対応表の形式が不正です。"),
      };
    }
    const key = choiceMappingKey(mapping.sourceNodeId, mapping.sourceId);
    if (
      !expected.has(key) ||
      ids.has(key) ||
      occupied.has(mapping.duplicateId) ||
      duplicates.has(mapping.duplicateId)
    ) {
      return {
        ok: false,
        error: invalidError(
          "Choice ID対応表に不足、余分なID、重複、または既存IDとの衝突があります。",
        ),
      };
    }
    ids.set(key, mapping.duplicateId);
    duplicates.add(mapping.duplicateId);
  }
  if (ids.size !== expected.size) {
    return {
      ok: false,
      error: invalidError("Choice ID対応表に不足または余分なIDがあります。"),
    };
  }
  return { ok: true, ids };
}

function choiceMappingKey(nodeId: string, choiceId: string): string {
  return `${nodeId}\u0000${choiceId}`;
}

function nextDuplicateSceneTitle(project: Project, sourceTitle: string): string {
  const base = `${sourceTitle} のコピー`;
  const titles = new Set(project.story.scenes.map((scene) => scene.title));
  if (!titles.has(base)) return base;
  let suffix = 2;
  while (titles.has(`${base} ${suffix}`)) suffix += 1;
  return `${base} ${suffix}`;
}

function validateCharacter(
  project: Project,
  character: Character,
): CommandError | null {
  const expressions = new Set<string>();
  for (const portrait of character.portraits) {
    if (isBlank(portrait.expression)) {
      return invalidError("立ち絵の表情名は空にできません。");
    }
    if (expressions.has(portrait.expression)) {
      return invalidError(
        `キャラクター「${character.name}」の表情「${portrait.expression}」が重複しています。`,
      );
    }
    expressions.add(portrait.expression);
    if (
      !project.assets.some(
        (asset) =>
          asset.id === portrait.assetId && asset.type === "character",
      )
    ) {
      return invalidError(
        `表情「${portrait.expression}」の立ち絵アセットが存在しないか、種別が一致しません。`,
      );
    }
  }
  return null;
}

function validateScene(project: Project, scene: Scene): CommandError | null {
  if (
    scene.backgroundAssetId &&
    !project.assets.some(
      (asset) => asset.id === scene.backgroundAssetId && asset.type === "background",
    )
  ) {
    return invalidError("シーンの背景アセットが存在しないか、種別が一致しません。");
  }
  if (
    scene.bgmAssetId &&
    !project.assets.some((asset) => asset.id === scene.bgmAssetId && asset.type === "bgm")
  ) {
    return invalidError("シーンのBGMアセットが存在しないか、種別が一致しません。");
  }

  const nodeIds = new Set<string>();
  for (const node of scene.nodes) {
    if (isBlank(node.id) || nodeIds.has(node.id)) {
      return invalidError("Node IDは空にできず、シーン内で重複できません。");
    }
    nodeIds.add(node.id);

    if (node.type === "dialogue") {
      const character = project.characters.find(
        (candidate) => candidate.id === node.characterId,
      );
      if (!character) {
        return invalidError("台詞の話者がProjectに存在しません。");
      }
      if (
        node.expression !== undefined &&
        (isBlank(node.expression) ||
          !character.portraits.some(
            (portrait) => portrait.expression === node.expression,
          ))
      ) {
        return invalidError(
          `台詞の表情「${node.expression}」が話者「${character.name}」に登録されていません。`,
        );
      }
      if (
        node.voiceAssetId &&
        !project.assets.some(
          (asset) => asset.id === node.voiceAssetId && asset.type === "voice",
        )
      ) {
        return invalidError("台詞のVoiceアセットが存在しないか、種別が一致しません。");
      }
    }

    if (node.type === "choice") {
      const choiceIds = new Set<string>();
      for (const choice of node.choices) {
        if (isBlank(choice.id) || isBlank(choice.label) || choiceIds.has(choice.id)) {
          return invalidError("選択肢のIDと表示文は必須で、IDはNode内で重複できません。");
        }
        choiceIds.add(choice.id);
        if (!project.story.scenes.some((candidate) => candidate.id === choice.targetSceneId)) {
          return invalidError(`選択肢「${choice.label}」の遷移先シーンが存在しません。`);
        }
        if (choice.condition) {
          const conditionError = validateConditionExpression(
            project,
            choice.condition,
          );
          if (conditionError) return conditionError;
        }
        for (const effect of choice.effects ?? []) {
          const effectError = validateEffect(project, effect);
          if (effectError) return effectError;
        }
      }
    }

    if (node.type === "command") {
      for (const effect of node.effects) {
        const effectError = validateEffect(project, effect);
        if (effectError) return effectError;
      }
    }

    if (node.type === "stage") {
      const actionError = validateStageAction(project, node.action);
      if (actionError) return actionError;
    }

    if (
      node.type === "jump" &&
      !project.story.scenes.some((candidate) => candidate.id === node.targetSceneId)
    ) {
      return invalidError("Jump Nodeの遷移先シーンが存在しません。");
    }

    if (node.type === "branch") {
      const conditionError = validateConditionExpression(
        project,
        node.condition,
      );
      if (conditionError) return conditionError;
      if (
        !project.story.scenes.some(
          (candidate) => candidate.id === node.trueSceneId,
        ) ||
        !project.story.scenes.some(
          (candidate) => candidate.id === node.falseSceneId,
        )
      ) {
        return invalidError("条件分岐Nodeの遷移先シーンが存在しません。");
      }
    }
  }
  return null;
}

function validateStageAction(
  project: Project,
  input: unknown,
): CommandError | null {
  if (
    typeof input !== "object" ||
    input === null ||
    Array.isArray(input)
  ) {
    return invalidError("Stage Nodeの演出形式が不正です。");
  }
  const action = input as Record<string, unknown>;
  if (typeof action.type !== "string") {
    return invalidError("Stage Nodeの演出種別が不正です。");
  }
  if (action.type === "bgm.stop") {
    return hasExactKeys(action, ["type"])
      ? null
      : invalidError("BGM停止演出に未対応の値が含まれています。");
  }
  if (action.type === "background.set") {
    if (
      !hasExactKeys(action, ["type", "assetId"]) ||
      (action.assetId !== null && typeof action.assetId !== "string")
    ) {
      return invalidError("背景演出の形式が不正です。");
    }
    if (
      action.assetId !== null &&
      (isBlank(action.assetId) ||
        !project.assets.some(
          (asset) =>
            asset.id === action.assetId &&
            asset.type === "background",
        ))
    ) {
      return invalidError(
        "Stage Nodeの背景アセットが存在しないか、種別が一致しません。",
      );
    }
    return null;
  }
  if (action.type === "bgm.play" || action.type === "se.play") {
    if (
      !hasExactKeys(action, ["type", "assetId"]) ||
      typeof action.assetId !== "string" ||
      isBlank(action.assetId)
    ) {
      return invalidError(
        action.type === "bgm.play"
          ? "BGM演出の形式が不正です。"
          : "SE演出の形式が不正です。",
      );
    }
    const expectedType = action.type === "bgm.play" ? "bgm" : "se";
    if (
      !project.assets.some(
        (asset) =>
          asset.id === action.assetId && asset.type === expectedType,
      )
    ) {
      return invalidError(
        action.type === "bgm.play"
          ? "Stage NodeのBGMアセットが存在しないか、種別が一致しません。"
          : "Stage NodeのSEアセットが存在しないか、種別が一致しません。",
      );
    }
    return null;
  }
  if (
    action.type === "portrait.show" ||
    action.type === "portrait.expression"
  ) {
    const expectedKeys =
      action.type === "portrait.show"
        ? ["type", "characterId", "expression", "position"]
        : ["type", "characterId", "expression"];
    if (
      !hasExactKeys(action, expectedKeys) ||
      typeof action.characterId !== "string" ||
      isBlank(action.characterId) ||
      typeof action.expression !== "string" ||
      isBlank(action.expression) ||
      (action.type === "portrait.show" &&
        !isPortraitPosition(action.position))
    ) {
      return invalidError("立ち絵の表示・表情演出の形式が不正です。");
    }
    const character = project.characters.find(
      (candidate) => candidate.id === action.characterId,
    );
    if (!character) {
      return invalidError("立ち絵演出が参照するキャラクターが存在しません。");
    }
    const portrait = character.portraits.find(
      (candidate) => candidate.expression === action.expression,
    );
    if (
      !portrait ||
      !project.assets.some(
        (asset) =>
          asset.id === portrait.assetId && asset.type === "character",
      )
    ) {
      return invalidError(
        `立ち絵演出の表情「${action.expression}」または立ち絵Assetがキャラクター「${character.name}」に登録されていません。`,
      );
    }
    return null;
  }
  if (action.type === "portrait.hide" || action.type === "portrait.move") {
    const expectedKeys =
      action.type === "portrait.move"
        ? ["type", "characterId", "position"]
        : ["type", "characterId"];
    if (
      !hasExactKeys(action, expectedKeys) ||
      typeof action.characterId !== "string" ||
      isBlank(action.characterId) ||
      (action.type === "portrait.move" &&
        !isPortraitPosition(action.position))
    ) {
      return invalidError("立ち絵の移動・退出演出の形式が不正です。");
    }
    if (
      !project.characters.some(
        (candidate) => candidate.id === action.characterId,
      )
    ) {
      return invalidError("立ち絵演出が参照するキャラクターが存在しません。");
    }
    return null;
  }
  if (
    action.type === "fade.out" ||
    action.type === "fade.in" ||
    action.type === "wait"
  ) {
    if (
      !hasExactKeys(action, ["type", "durationMs"]) ||
      typeof action.durationMs !== "number" ||
      !Number.isInteger(action.durationMs)
    ) {
      return invalidError(
        action.type === "wait"
          ? "待機演出の形式が不正です。"
          : "フェード演出の形式が不正です。",
      );
    }
    const min =
      action.type === "wait" ? WAIT_DURATION_MS_MIN : FADE_DURATION_MS_MIN;
    const max =
      action.type === "wait" ? WAIT_DURATION_MS_MAX : FADE_DURATION_MS_MAX;
    if (action.durationMs < min || action.durationMs > max) {
      return invalidError(
        action.type === "wait"
          ? `待機時間は${min}以上${max}以下の整数で指定してください。`
          : `フェード時間は${min}以上${max}以下の整数で指定してください。`,
      );
    }
    return null;
  }
  return invalidError("Stage Nodeの演出種別が不正です。");
}

function hasExactKeys(
  input: Record<string, unknown>,
  expected: string[],
): boolean {
  const keys = Object.keys(input).sort();
  const sortedExpected = [...expected].sort();
  return (
    keys.length === sortedExpected.length &&
    keys.every((key, index) => key === sortedExpected[index])
  );
}

function isPortraitPosition(input: unknown): boolean {
  return input === "left" || input === "center" || input === "right";
}

function validateConditionExpression(
  project: Project,
  condition: ConditionExpression,
): CommandError | null {
  if (!isConditionGroup(condition)) {
    return validateCondition(project, condition);
  }
  if (
    condition.conditions.length < MIN_CONDITION_GROUP_SIZE ||
    condition.conditions.length > MAX_CONDITION_GROUP_SIZE
  ) {
    return invalidError(
      `複合条件は${MIN_CONDITION_GROUP_SIZE}件以上${MAX_CONDITION_GROUP_SIZE}件以下で指定してください。`,
    );
  }
  for (const leaf of condition.conditions) {
    const error = validateCondition(project, leaf);
    if (error) return error;
  }
  return null;
}

function validateCondition(
  project: Project,
  condition: VariableCondition,
): CommandError | null {
  const variable = project.variables.find(
    (candidate) => candidate.id === condition.variableId,
  );
  if (!variable) return invalidError("条件が参照する変数がProjectに存在しません。");
  if (!matchesType(variable.type, condition.value)) {
    return invalidError("条件値の型が変数定義と一致しません。");
  }
  if (!["eq", "neq"].includes(condition.operator) && variable.type !== "number") {
    return invalidError("大小比較はnumber変数でのみ使用できます。");
  }
  return null;
}

function validateEffect(project: Project, effect: VariableEffect): CommandError | null {
  const variable = project.variables.find((candidate) => candidate.id === effect.variableId);
  if (!variable) return invalidError("変数操作が参照する変数がProjectに存在しません。");
  if (!matchesType(variable.type, effect.value)) {
    return invalidError("変数操作の値の型が変数定義と一致しません。");
  }
  if (effect.operation !== "set" && variable.type !== "number") {
    return invalidError("addとsubtractはnumber変数でのみ使用できます。");
  }
  return null;
}

function matchesType(
  type: VariableDefinition["type"],
  value: VariableValue,
): boolean {
  return typeof value === type;
}

function deleteEntity(
  project: Project,
  entityType: "character" | "asset" | "scene" | "variable",
  id: string,
): CommandError | null {
  if (entityType === "character") {
    const referenced = project.story.scenes.some((scene) =>
      scene.nodes.some(
        (node) =>
          (node.type === "dialogue" && node.characterId === id) ||
          (node.type === "stage" &&
            "characterId" in node.action &&
            node.action.characterId === id),
      ),
    );
    if (referenced) {
      return inUse(
        "このキャラクターは台詞または立ち絵演出から参照されています。",
      );
    }
    return removeById(project.characters, id);
  }

  if (entityType === "asset") {
    if (findAssetReferences(project, id).length > 0) {
      return inUse("このアセットはキャラクターまたはシーンから参照されています。");
    }
    return removeById(project.assets, id);
  }

  if (entityType === "scene") {
    const referencedAsStart = project.story.startSceneId === id;
    const referencedByTransition = project.story.scenes.some((scene) =>
      scene.nodes.some(
        (node) =>
          (node.type === "choice" &&
            node.choices.some((choice) => choice.targetSceneId === id)) ||
          (node.type === "jump" && node.targetSceneId === id) ||
          (node.type === "branch" &&
            (node.trueSceneId === id || node.falseSceneId === id)),
      ),
    );
    if (referencedAsStart || referencedByTransition) {
      return inUse(
        "このシーンは開始地点、選択肢、Jump、または条件分岐から参照されています。",
      );
    }
    return removeById(project.story.scenes, id);
  }

  const referenced = project.story.scenes.some((scene) =>
    scene.nodes.some((node) => {
      if (node.type === "choice") {
        return node.choices.some(
          (choice) =>
            (choice.condition &&
              conditionReferencesVariable(choice.condition, id)) ||
            choice.effects?.some((effect) => effect.variableId === id),
        );
      }
      if (node.type === "branch") {
        return conditionReferencesVariable(node.condition, id);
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

function notFoundError(message: string): CommandError {
  return { code: "NOT_FOUND", message };
}

function inUse(message: string): CommandError {
  return { code: "ENTITY_IN_USE", message };
}

function invalidError(message: string): CommandError {
  return { code: "INVALID_VALUE", message };
}
