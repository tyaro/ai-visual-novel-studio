import type {
  Choice,
  ConditionExpression,
  Project,
  RuntimeState,
  Scene,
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

  return settleAutomaticNodes(project, {
    currentSceneId: sceneId,
    nodeIndex: 0,
    variables,
    history: [],
  });
}

export function resumeRuntimeState(
  project: Project,
  source: RuntimeState,
): RuntimeResult<RuntimeState> {
  const state = structuredClone(source);
  const validation = validateRuntimeVariables(project, state.variables);
  if (!validation.ok) return { ok: false, error: validation.error };
  return settleAutomaticNodes(project, state);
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
