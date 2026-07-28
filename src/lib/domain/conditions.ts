import type {
  ConditionExpression,
  ConditionGroup,
  VariableCondition,
} from "./types";

export const MIN_CONDITION_GROUP_SIZE = 2;
export const MAX_CONDITION_GROUP_SIZE = 8;

export function isConditionGroup(
  condition: ConditionExpression,
): condition is ConditionGroup {
  return "conditions" in condition;
}

export function conditionLeaves(
  condition: ConditionExpression,
): VariableCondition[] {
  return isConditionGroup(condition)
    ? condition.conditions
    : [condition];
}

export function conditionReferencesVariable(
  condition: ConditionExpression,
  variableId: string,
): boolean {
  return conditionLeaves(condition).some(
    (leaf) => leaf.variableId === variableId,
  );
}
