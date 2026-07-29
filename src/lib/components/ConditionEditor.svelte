<script lang="ts">
  import {
    isConditionGroup,
    MAX_CONDITION_GROUP_SIZE,
    MIN_CONDITION_GROUP_SIZE,
  } from "../domain/conditions";
  import type {
    ConditionExpression,
    ConditionGroup,
    Project,
    VariableCondition,
  } from "../domain/types";
  import ConditionLeafEditor from "./ConditionLeafEditor.svelte";

  export let project: Project;
  export let condition: ConditionExpression;
  export let onchange: (condition: ConditionExpression) => void;

  function defaultLeaf(): VariableCondition | null {
    const variable = project.variables[0];
    return variable
      ? {
          variableId: variable.id,
          operator: "eq",
          value: variable.initialValue,
        }
      : null;
  }

  function convertToGroup(): void {
    if (isConditionGroup(condition)) return;
    const second = defaultLeaf();
    if (!second) return;
    onchange({
      operator: "and",
      conditions: [structuredClone(condition), second],
    });
  }

  function convertToSingle(group: ConditionGroup): void {
    const first = group.conditions[0];
    if (first) onchange(structuredClone(first));
  }

  function updateGroupLeaf(
    group: ConditionGroup,
    index: number,
    leaf: VariableCondition,
  ): void {
    onchange({
      ...group,
      conditions: group.conditions.map((candidate, candidateIndex) =>
        candidateIndex === index ? leaf : candidate,
      ),
    });
  }

  function addGroupLeaf(group: ConditionGroup): void {
    if (group.conditions.length >= MAX_CONDITION_GROUP_SIZE) return;
    const leaf = defaultLeaf();
    if (!leaf) return;
    onchange({
      ...group,
      conditions: [...group.conditions, leaf],
    });
  }

  function removeGroupLeaf(group: ConditionGroup, index: number): void {
    if (group.conditions.length <= MIN_CONDITION_GROUP_SIZE) return;
    onchange({
      ...group,
      conditions: group.conditions.filter(
        (_, candidateIndex) => candidateIndex !== index,
      ),
    });
  }
</script>

<div class="condition-editor">
  {#if isConditionGroup(condition)}
    <div class="condition-heading">
      <label>
        結合方法
        <select
          value={condition.operator}
          onchange={(event) =>
            onchange({
              ...condition,
              operator: event.currentTarget.value as ConditionGroup["operator"],
            })}
        >
          <option value="and">すべて満たす（AND）</option>
          <option value="or">いずれかを満たす（OR）</option>
        </select>
      </label>
      <button type="button" onclick={() => convertToSingle(condition)}>
        単一条件に戻す
      </button>
    </div>
    <div class="condition-list">
      {#each condition.conditions as leaf, index}
        <div class="condition-item">
          <div class="condition-item-heading">
            <span>条件 {index + 1}</span>
            <button
              type="button"
              aria-label={`条件${index + 1}を削除`}
              onclick={() => removeGroupLeaf(condition as ConditionGroup, index)}
              disabled={condition.conditions.length <= MIN_CONDITION_GROUP_SIZE}
            >×</button>
          </div>
          <ConditionLeafEditor
            {project}
            condition={leaf}
            onchange={(next) => updateGroupLeaf(condition as ConditionGroup, index, next)}
          />
        </div>
      {/each}
    </div>
    <button
      class="add-condition"
      type="button"
      onclick={() => addGroupLeaf(condition as ConditionGroup)}
      disabled={condition.conditions.length >= MAX_CONDITION_GROUP_SIZE}
    >
      ＋ 条件を追加（{condition.conditions.length}/{MAX_CONDITION_GROUP_SIZE}）
    </button>
  {:else}
    <ConditionLeafEditor
      {project}
      {condition}
      onchange={(next) => onchange(next)}
    />
    <button
      class="make-group"
      type="button"
      onclick={convertToGroup}
      disabled={!project.variables.length}
    >
      ＋ AND / OR条件にする
    </button>
  {/if}
</div>

<style>
  .condition-editor { display: grid; gap: 8px; padding: 9px; border: 1px solid rgba(124,106,226,.18); border-radius: 8px; background: rgba(124,106,226,.05); }
  .condition-heading { display: grid; gap: 7px; }
  .condition-heading label { display: grid; flex: 1; gap: 4px; color: var(--text-muted); font-size: 11px; font-weight: 600; }
  .condition-heading select { width: 100%; height: 36px; padding: 0 8px; border: 1px solid var(--line); border-radius: 7px; color: #e5e5ec; background: #101118; font: inherit; font-size: 12px; }
  .condition-list { display: grid; gap: 7px; }
  .condition-item { min-width: 0; display: grid; gap: 5px; padding-top: 6px; border-top: 1px solid rgba(124,106,226,.13); }
  .condition-item-heading { display: flex; align-items: center; justify-content: space-between; gap: 6px; color: #7770ae; font-size: 10px; }
  button { min-height: 36px; padding: 0 9px; border: 1px solid var(--line); border-radius: 7px; color: #c5c0d8; background: #1c1d27; cursor: pointer; font-size: 11px; }
  button:disabled { opacity: .45; cursor: not-allowed; }
  .condition-item-heading button { width: 36px; min-height: 36px; padding: 0; color: #dc9d9d; }
  .add-condition, .make-group { justify-self: start; }
</style>
