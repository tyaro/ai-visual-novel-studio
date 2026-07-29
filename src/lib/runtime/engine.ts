import type {
  Choice,
  ConditionExpression,
  PortraitPosition,
  Project,
  RuntimePortraitState,
  RuntimeState,
  Scene,
  StageAction,
  StoryNode,
  VariableCondition,
  VariableDefinition,
  VariableEffect,
  VariableValue,
} from "../domain/types";
import {
  isConditionGroup,
  MAX_CONDITION_GROUP_SIZE,
  MIN_CONDITION_GROUP_SIZE,
} from "../domain/conditions";

const MAX_AUTOMATIC_STEPS = 1_000;

export type RuntimeFrame =
  | {
      type: "text";
      sceneId: string;
      sceneTitle: string;
      nodeId: string;
      text: string;
      characterId?: string;
      expression?: string;
      voiceAssetId?: string;
    }
  | {
      type: "choice";
      sceneId: string;
      sceneTitle: string;
      nodeId: string;
      choices: Choice[];
    }
  | {
      type: "stage";
      sceneId: string;
      sceneTitle: string;
      nodeId: string;
      action: StageAction;
    }
  | {
      type: "end";
      sceneId: string;
      sceneTitle: string;
      nodeId?: string;
      endingName?: string;
      implicit: boolean;
    };

export type RuntimeErrorCode =
  | "START_SCENE_MISSING"
  | "SCENE_MISSING"
  | "NODE_INVALID"
  | "ACTION_NOT_ALLOWED"
  | "STAGE_PENDING"
  | "CHOICE_NOT_AVAILABLE"
  | "VARIABLE_INVALID"
  | "AUTOMATIC_STEP_LIMIT";

export interface RuntimeError {
  code: RuntimeErrorCode;
  message: string;
}

export type RuntimeResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: RuntimeError };

export function createRuntimeState(project: Project): RuntimeResult<RuntimeState> {
  const startSceneId = project.story.startSceneId;
  if (!startSceneId || !project.story.scenes.some((scene) => scene.id === startSceneId)) {
    return failure("START_SCENE_MISSING", "開始シーンを設定してください。");
  }
  return createInitialRuntimeState(project, startSceneId);
}

export function createRuntimeStateFromScene(
  project: Project,
  sceneId: string,
): RuntimeResult<RuntimeState> {
  if (!findScene(project, sceneId)) {
    return failure("SCENE_MISSING", `プレビュー対象シーン '${sceneId}' が見つかりません。`);
  }
  return createInitialRuntimeState(project, sceneId);
}

function createInitialRuntimeState(
  project: Project,
  sceneId: string,
): RuntimeResult<RuntimeState> {
  const variables: Record<string, VariableValue> = {};
  for (const definition of project.variables) {
    if (!matchesVariableType(definition, definition.initialValue)) {
      return failure(
        "VARIABLE_INVALID",
        `変数「${definition.name}」の型と初期値が一致しません。`,
      );
    }
    variables[definition.id] = definition.initialValue;
  }

  const presentation = presentationForScene(project, sceneId);
  const presentationValidation = validateRuntimePresentation(
    project,
    presentation,
  );
  if (!presentationValidation.ok) return presentationValidation;

  return settleAutomaticNodes(project, {
    currentSceneId: sceneId,
    nodeIndex: 0,
    variables,
    history: [],
    presentation,
  });
}

export function resumeRuntimeState(
  project: Project,
  source: RuntimeState,
): RuntimeResult<RuntimeState> {
  const state = structuredClone(source);
  const validation = validateRuntimeVariables(project, state.variables);
  if (!validation.ok) return { ok: false, error: validation.error };
  const presentationValidation = validateRuntimePresentation(
    project,
    state.presentation,
  );
  if (!presentationValidation.ok) {
    return { ok: false, error: presentationValidation.error };
  }
  const settled = settleAutomaticNodes(project, state);
  if (!settled.ok) return settled;
  const frame = getRuntimeFrame(project, settled.value);
  if (!frame.ok) return frame;
  if (frame.value.type === "stage") {
    return failure(
      "STAGE_PENDING",
      "未処理の演出を含むセーブデータは再開できません。",
    );
  }
  return settled;
}

export function getRuntimeFrame(
  project: Project,
  state: RuntimeState,
): RuntimeResult<RuntimeFrame> {
  const scene = findScene(project, state.currentSceneId);
  if (!scene) {
    return failure("SCENE_MISSING", `シーン '${state.currentSceneId}' が見つかりません。`);
  }
  if (!Number.isInteger(state.nodeIndex) || state.nodeIndex < 0) {
    return failure("NODE_INVALID", "RuntimeのNode位置が不正です。");
  }

  if (state.nodeIndex > scene.nodes.length) {
    return failure("NODE_INVALID", "RuntimeのNode位置がSceneの範囲外です。");
  }

  const node = scene.nodes[state.nodeIndex];
  if (!node) {
    return success({
      type: "end",
      sceneId: scene.id,
      sceneTitle: scene.title,
      implicit: true,
    });
  }

  if (node.type === "narration") {
    return success({
      type: "text",
      sceneId: scene.id,
      sceneTitle: scene.title,
      nodeId: node.id,
      text: node.text,
    });
  }

  if (node.type === "dialogue") {
    return success({
      type: "text",
      sceneId: scene.id,
      sceneTitle: scene.title,
      nodeId: node.id,
      text: node.text,
      characterId: node.characterId,
      expression: node.expression,
      voiceAssetId: node.voiceAssetId,
    });
  }

  if (node.type === "choice") {
    const choices: Choice[] = [];
    for (const choice of node.choices) {
      const available = choice.condition
        ? evaluateConditionExpression(project, state.variables, choice.condition)
        : success(true);
      if (!available.ok) return available;
      if (available.value) choices.push(structuredClone(choice));
    }
    return success({
      type: "choice",
      sceneId: scene.id,
      sceneTitle: scene.title,
      nodeId: node.id,
      choices,
    });
  }

  if (node.type === "stage") {
    return success({
      type: "stage",
      sceneId: scene.id,
      sceneTitle: scene.title,
      nodeId: node.id,
      action: structuredClone(node.action),
    });
  }

  if (node.type === "end") {
    return success({
      type: "end",
      sceneId: scene.id,
      sceneTitle: scene.title,
      nodeId: node.id,
      endingName: node.endingName,
      implicit: false,
    });
  }

  return failure("NODE_INVALID", "未処理の自動実行Nodeがあります。Runtimeを再開してください。");
}

export function advanceRuntime(
  project: Project,
  source: RuntimeState,
): RuntimeResult<RuntimeState> {
  const frame = getRuntimeFrame(project, source);
  if (!frame.ok) return frame;
  if (frame.value.type !== "text") {
    return failure(
      "ACTION_NOT_ALLOWED",
      frame.value.type === "choice"
        ? "選択肢を選んでください。"
        : frame.value.type === "stage"
          ? "演出処理の完了を待ってください。"
          : "物語は終了しています。",
    );
  }

  const state = structuredClone(source);
  state.history.push({
    sceneId: frame.value.sceneId,
    nodeId: frame.value.nodeId,
    characterId: frame.value.characterId,
    text: frame.value.text,
  });
  state.nodeIndex += 1;
  return settleAutomaticNodes(project, state);
}

export function chooseRuntimeChoice(
  project: Project,
  source: RuntimeState,
  choiceId: string,
): RuntimeResult<RuntimeState> {
  const frame = getRuntimeFrame(project, source);
  if (!frame.ok) return frame;
  if (frame.value.type !== "choice") {
    return failure("ACTION_NOT_ALLOWED", "現在のNodeは選択肢ではありません。");
  }

  const choice = frame.value.choices.find((candidate) => candidate.id === choiceId);
  if (!choice) {
    return failure("CHOICE_NOT_AVAILABLE", "その選択肢は現在選べません。");
  }
  if (!findScene(project, choice.targetSceneId)) {
    return failure(
      "SCENE_MISSING",
      `遷移先シーン '${choice.targetSceneId}' が見つかりません。`,
    );
  }

  const state = structuredClone(source);
  const effected = applyEffects(project, state.variables, choice.effects ?? []);
  if (!effected.ok) return effected;
  state.variables = effected.value;
  state.currentSceneId = choice.targetSceneId;
  state.nodeIndex = 0;
  state.presentation = presentationForScene(
    project,
    choice.targetSceneId,
    source.presentation,
  );
  const presentationValidation = validateRuntimePresentation(
    project,
    state.presentation,
  );
  if (!presentationValidation.ok) return presentationValidation;
  return settleAutomaticNodes(project, state);
}

export function completeRuntimeStage(
  project: Project,
  source: RuntimeState,
): RuntimeResult<RuntimeState> {
  const frame = getRuntimeFrame(project, source);
  if (!frame.ok) return frame;
  if (frame.value.type !== "stage") {
    return failure("ACTION_NOT_ALLOWED", "現在のNodeは演出ではありません。");
  }
  const actionValidation = validateStageAction(project, frame.value.action);
  if (!actionValidation.ok) return actionValidation;

  const state = structuredClone(source);
  const action = frame.value.action;
  if (action.type === "background.set") {
    if (action.assetId === null) {
      delete state.presentation.backgroundAssetId;
    } else {
      state.presentation.backgroundAssetId = action.assetId;
    }
  } else if (action.type === "bgm.play") {
    state.presentation.bgmAssetId = action.assetId;
  } else if (action.type === "bgm.stop") {
    delete state.presentation.bgmAssetId;
  } else if (
    action.type === "portrait.show" ||
    action.type === "portrait.hide" ||
    action.type === "portrait.move" ||
    action.type === "portrait.expression"
  ) {
    state.presentation.portraits = applyPortraitStageAction(
      state.presentation.portraits,
      action,
    );
  } else if (action.type === "fade.out") {
    state.presentation.screenFade = "black";
  } else if (action.type === "fade.in") {
    delete state.presentation.screenFade;
  }
  state.nodeIndex += 1;
  return settleAutomaticNodes(project, state);
}

function settleAutomaticNodes(
  project: Project,
  source: RuntimeState,
): RuntimeResult<RuntimeState> {
  const state = structuredClone(source);
  for (let step = 0; step < MAX_AUTOMATIC_STEPS; step += 1) {
    const scene = findScene(project, state.currentSceneId);
    if (!scene) {
      return failure("SCENE_MISSING", `シーン '${state.currentSceneId}' が見つかりません。`);
    }
    if (!Number.isInteger(state.nodeIndex) || state.nodeIndex < 0) {
      return failure("NODE_INVALID", "RuntimeのNode位置が不正です。");
    }
    const node = scene.nodes[state.nodeIndex];
    if (
      !node ||
      (node.type !== "command" &&
        node.type !== "jump" &&
        node.type !== "branch")
    ) {
      return success(state);
    }

    if (node.type === "jump") {
      if (!findScene(project, node.targetSceneId)) {
        return failure(
          "SCENE_MISSING",
          `Jump Nodeの遷移先シーン '${node.targetSceneId}' が見つかりません。`,
        );
      }
      state.currentSceneId = node.targetSceneId;
      state.nodeIndex = 0;
      state.presentation = presentationForScene(
        project,
        node.targetSceneId,
        state.presentation,
      );
      const presentationValidation = validateRuntimePresentation(
        project,
        state.presentation,
      );
      if (!presentationValidation.ok) return presentationValidation;
    } else if (node.type === "branch") {
      const matched = evaluateConditionExpression(
        project,
        state.variables,
        node.condition,
      );
      if (!matched.ok) return matched;
      const targetSceneId = matched.value
        ? node.trueSceneId
        : node.falseSceneId;
      if (!findScene(project, targetSceneId)) {
        return failure(
          "SCENE_MISSING",
          `条件分岐Nodeの遷移先シーン '${targetSceneId}' が見つかりません。`,
        );
      }
      state.currentSceneId = targetSceneId;
      state.nodeIndex = 0;
      state.presentation = presentationForScene(
        project,
        targetSceneId,
        state.presentation,
      );
      const presentationValidation = validateRuntimePresentation(
        project,
        state.presentation,
      );
      if (!presentationValidation.ok) return presentationValidation;
    } else {
      const effected = applyEffects(project, state.variables, node.effects);
      if (!effected.ok) return effected;
      state.variables = effected.value;
      state.nodeIndex += 1;
    }
  }
  return failure(
    "AUTOMATIC_STEP_LIMIT",
    "自動実行Nodeが上限を超えました。シーン構成を確認してください。",
  );
}

function validateStageAction(
  project: Project,
  action: StageAction,
): RuntimeResult<void> {
  if (action.type === "bgm.stop") {
    return success(undefined);
  }
  if (
    action.type === "fade.out" ||
    action.type === "fade.in" ||
    action.type === "wait"
  ) {
    const max = action.type === "wait" ? 60_000 : 10_000;
    if (
      !Number.isInteger(action.durationMs) ||
      action.durationMs < 0 ||
      action.durationMs > max
    ) {
      return failure(
        "NODE_INVALID",
        action.type === "wait"
          ? "待機演出の時間が不正です。"
          : "フェード演出の時間が不正です。",
      );
    }
    return success(undefined);
  }
  if (
    action.type === "portrait.show" ||
    action.type === "portrait.hide" ||
    action.type === "portrait.move" ||
    action.type === "portrait.expression"
  ) {
    if (!action.characterId.trim()) {
      return failure("NODE_INVALID", "立ち絵演出のキャラクターIDが空です。");
    }
    const character = project.characters.find(
      (candidate) => candidate.id === action.characterId,
    );
    if (!character) {
      return failure(
        "NODE_INVALID",
        "立ち絵演出が参照するキャラクターが存在しません。",
      );
    }
    if (
      (action.type === "portrait.show" ||
        action.type === "portrait.expression") &&
      !hasRegisteredPortrait(project, character.id, action.expression)
    ) {
      return failure(
        "NODE_INVALID",
        "立ち絵演出が参照する表情またはアセットが存在しません。",
      );
    }
    if (
      (action.type === "portrait.show" ||
        action.type === "portrait.move") &&
      !isPortraitPosition(action.position)
    ) {
      return failure("NODE_INVALID", "立ち絵演出の表示位置が不正です。");
    }
    return success(undefined);
  }
  if (action.type === "background.set" && action.assetId === null) {
    return success(undefined);
  }
  if (action.assetId === null) {
    return failure("NODE_INVALID", "演出が参照するアセットIDが不正です。");
  }
  if (!action.assetId.trim()) {
    return failure("NODE_INVALID", "演出が参照するアセットIDが空です。");
  }
  const asset = project.assets.find(
    (candidate) => candidate.id === action.assetId,
  );
  const expectedType =
    action.type === "background.set"
      ? "background"
      : action.type === "bgm.play"
        ? "bgm"
        : "se";
  if (!asset || asset.type !== expectedType) {
    return failure(
      "NODE_INVALID",
      "演出が参照するアセットが存在しないか、種別が一致しません。",
    );
  }
  return success(undefined);
}

function evaluateConditionExpression(
  project: Project,
  variables: Record<string, VariableValue>,
  condition: ConditionExpression,
): RuntimeResult<boolean> {
  if (!isConditionGroup(condition)) {
    return evaluateCondition(project, variables, condition);
  }
  if (
    condition.conditions.length < MIN_CONDITION_GROUP_SIZE ||
    condition.conditions.length > MAX_CONDITION_GROUP_SIZE
  ) {
    return failure(
      "VARIABLE_INVALID",
      `複合条件は${MIN_CONDITION_GROUP_SIZE}件以上${MAX_CONDITION_GROUP_SIZE}件以下で指定してください。`,
    );
  }
  const values: boolean[] = [];
  for (const leaf of condition.conditions) {
    const evaluated = evaluateCondition(project, variables, leaf);
    if (!evaluated.ok) return evaluated;
    values.push(evaluated.value);
  }
  return success(
    condition.operator === "and"
      ? values.every(Boolean)
      : values.some(Boolean),
  );
}

function evaluateCondition(
  project: Project,
  variables: Record<string, VariableValue>,
  condition: VariableCondition,
): RuntimeResult<boolean> {
  const definition = findVariable(project, condition.variableId);
  const current = variables[condition.variableId];
  if (
    !definition ||
    current === undefined ||
    !matchesVariableType(definition, current) ||
    !matchesVariableType(definition, condition.value)
  ) {
    return failure("VARIABLE_INVALID", "条件が参照する変数または値の型が不正です。");
  }

  if (condition.operator === "eq") return success(current === condition.value);
  if (condition.operator === "neq") return success(current !== condition.value);
  if (
    definition.type !== "number" ||
    typeof current !== "number" ||
    typeof condition.value !== "number"
  ) {
    return failure("VARIABLE_INVALID", "大小比較はnumber変数でのみ使用できます。");
  }
  if (condition.operator === "gt") return success(current > condition.value);
  if (condition.operator === "gte") return success(current >= condition.value);
  if (condition.operator === "lt") return success(current < condition.value);
  return success(current <= condition.value);
}

function applyEffects(
  project: Project,
  source: Record<string, VariableValue>,
  effects: VariableEffect[],
): RuntimeResult<Record<string, VariableValue>> {
  const variables = structuredClone(source);
  for (const effect of effects) {
    const definition = findVariable(project, effect.variableId);
    const current = variables[effect.variableId];
    if (
      !definition ||
      current === undefined ||
      !matchesVariableType(definition, current) ||
      !matchesVariableType(definition, effect.value)
    ) {
      return failure("VARIABLE_INVALID", "変数操作の対象または値の型が不正です。");
    }
    if (effect.operation === "set") {
      variables[effect.variableId] = effect.value;
      continue;
    }
    if (
      definition.type !== "number" ||
      typeof current !== "number" ||
      typeof effect.value !== "number"
    ) {
      return failure("VARIABLE_INVALID", "加算と減算はnumber変数でのみ使用できます。");
    }
    variables[effect.variableId] =
      effect.operation === "add" ? current + effect.value : current - effect.value;
  }
  return success(variables);
}

function validateRuntimeVariables(
  project: Project,
  variables: Record<string, VariableValue>,
): RuntimeResult<void> {
  const definitionIds = new Set(project.variables.map((variable) => variable.id));
  const stateIds = Object.keys(variables);
  if (
    stateIds.length !== definitionIds.size ||
    stateIds.some((variableId) => !definitionIds.has(variableId))
  ) {
    return failure("VARIABLE_INVALID", "セーブデータの変数集合がProjectと一致しません。");
  }
  for (const definition of project.variables) {
    if (!matchesVariableType(definition, variables[definition.id])) {
      return failure(
        "VARIABLE_INVALID",
        `変数「${definition.name}」のセーブ値の型が一致しません。`,
      );
    }
  }
  return success(undefined);
}

function validateRuntimePresentation(
  project: Project,
  presentation: RuntimeState["presentation"] | undefined,
): RuntimeResult<void> {
  if (!presentation || typeof presentation !== "object") {
    return failure("NODE_INVALID", "セーブデータの演出状態が不正です。");
  }
  if (
    presentation.backgroundAssetId !== undefined &&
    (!presentation.backgroundAssetId.trim() ||
      !project.assets.some(
        (asset) =>
          asset.id === presentation.backgroundAssetId &&
          asset.type === "background",
      ))
  ) {
    return failure(
      "NODE_INVALID",
      "セーブデータの背景アセットが存在しないか、種別が一致しません。",
    );
  }
  if (
    presentation.bgmAssetId !== undefined &&
    (!presentation.bgmAssetId.trim() ||
      !project.assets.some(
        (asset) =>
          asset.id === presentation.bgmAssetId && asset.type === "bgm",
      ))
  ) {
    return failure(
      "NODE_INVALID",
      "セーブデータのBGMアセットが存在しないか、種別が一致しません。",
    );
  }
  if (presentation.portraits !== undefined) {
    if (
      !Array.isArray(presentation.portraits) ||
      presentation.portraits.length > 3
    ) {
      return failure("NODE_INVALID", "セーブデータの立ち絵状態が不正です。");
    }
    const characterIds = new Set<string>();
    const positions = new Set<PortraitPosition>();
    for (const portrait of presentation.portraits) {
      if (
        !portrait.characterId.trim() ||
        !portrait.expression.trim() ||
        !isPortraitPosition(portrait.position) ||
        characterIds.has(portrait.characterId) ||
        positions.has(portrait.position) ||
        !hasRegisteredPortrait(
          project,
          portrait.characterId,
          portrait.expression,
        )
      ) {
        return failure(
          "NODE_INVALID",
          "セーブデータの立ち絵参照または配置が不正です。",
        );
      }
      characterIds.add(portrait.characterId);
      positions.add(portrait.position);
    }
  }
  if (
    presentation.screenFade !== undefined &&
    presentation.screenFade !== "clear" &&
    presentation.screenFade !== "black"
  ) {
    return failure("NODE_INVALID", "セーブデータのフェード状態が不正です。");
  }
  return success(undefined);
}

function presentationForScene(
  project: Project,
  sceneId: string,
  previous?: RuntimeState["presentation"],
): RuntimeState["presentation"] {
  const scene = findScene(project, sceneId);
  if (!scene) {
    return previous?.screenFade === "black" ? { screenFade: "black" } : {};
  }
  return {
    ...(scene.backgroundAssetId
      ? { backgroundAssetId: scene.backgroundAssetId }
      : {}),
    ...(scene.bgmAssetId ? { bgmAssetId: scene.bgmAssetId } : {}),
    ...(previous?.screenFade === "black" ? { screenFade: "black" as const } : {}),
  };
}

function applyPortraitStageAction(
  source: RuntimePortraitState[] | undefined,
  action: Extract<StageAction, { type: `portrait.${string}` }>,
): RuntimePortraitState[] {
  let portraits = structuredClone(source ?? []);
  if (action.type === "portrait.show") {
    portraits = portraits.filter(
      (portrait) =>
        portrait.characterId !== action.characterId &&
        portrait.position !== action.position,
    );
    portraits.push({
      characterId: action.characterId,
      expression: action.expression,
      position: action.position,
    });
  } else if (action.type === "portrait.hide") {
    portraits = portraits.filter(
      (portrait) => portrait.characterId !== action.characterId,
    );
  } else if (action.type === "portrait.move") {
    const target = portraits.find(
      (portrait) => portrait.characterId === action.characterId,
    );
    if (target) {
      portraits = portraits.filter(
        (portrait) =>
          portrait.characterId === action.characterId ||
          portrait.position !== action.position,
      );
      target.position = action.position;
    }
  } else {
    const target = portraits.find(
      (portrait) => portrait.characterId === action.characterId,
    );
    if (target) target.expression = action.expression;
  }
  return portraits.sort(
    (left, right) =>
      portraitPositionRank(left.position) -
      portraitPositionRank(right.position),
  );
}

function hasRegisteredPortrait(
  project: Project,
  characterId: string,
  expression: string,
): boolean {
  if (!expression.trim()) return false;
  const portrait = project.characters
    .find((character) => character.id === characterId)
    ?.portraits.find((candidate) => candidate.expression === expression);
  return Boolean(
    portrait &&
      project.assets.some(
        (asset) =>
          asset.id === portrait.assetId && asset.type === "character",
      ),
  );
}

function isPortraitPosition(input: unknown): input is PortraitPosition {
  return input === "left" || input === "center" || input === "right";
}

function portraitPositionRank(position: PortraitPosition): number {
  return position === "left" ? 0 : position === "center" ? 1 : 2;
}

function findScene(project: Project, sceneId: string): Scene | undefined {
  return project.story.scenes.find((scene) => scene.id === sceneId);
}

function findVariable(project: Project, variableId: string): VariableDefinition | undefined {
  return project.variables.find((variable) => variable.id === variableId);
}

function matchesVariableType(
  definition: VariableDefinition,
  value: VariableValue | undefined,
): boolean {
  return typeof value === definition.type;
}

function success<T>(value: T): RuntimeResult<T> {
  return { ok: true, value };
}

function failure(code: RuntimeErrorCode, message: string): RuntimeResult<never> {
  return { ok: false, error: { code, message } };
}

export function isTextNode(
  node: StoryNode,
): node is Extract<StoryNode, { type: "dialogue" | "narration" }> {
  return node.type === "dialogue" || node.type === "narration";
}
