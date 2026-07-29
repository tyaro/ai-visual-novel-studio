<script lang="ts">
  import type {
    Project,
    VariableCondition,
    VariableValue,
  } from "../domain/types";

  export let project: Project;
  export let condition: VariableCondition;
  export let onchange: (condition: VariableCondition) => void;

  $: variable = project.variables.find(
    (candidate) => candidate.id === condition.variableId,
  );

  function changeVariable(variableId: string): void {
    const definition = project.variables.find(
      (candidate) => candidate.id === variableId,
    );
    if (!definition) return;
    onchange({
      variableId,
      operator: "eq",
      value: definition.initialValue,
    });
  }

  function changeValue(raw: string): void {
    onchange({
      ...condition,
      value: parseValue(raw),
    });
  }

  function parseValue(raw: string): VariableValue {
    if (variable?.type === "number") return Number(raw);
    if (variable?.type === "boolean") return raw === "true";
    return raw;
  }
</script>

<div class="condition-leaf">
  <label>
    変数
    <select
      value={condition.variableId}
      onchange={(event) => changeVariable(event.currentTarget.value)}
    >
      {#if !variable}
        <option value={condition.variableId} disabled>
          未登録: {condition.variableId}
        </option>
      {/if}
      {#each project.variables as definition}
        <option value={definition.id}>{definition.name}</option>
      {/each}
    </select>
  </label>

  <label>
    比較
    <select
      value={condition.operator}
      onchange={(event) =>
        onchange({
          ...condition,
          operator: event.currentTarget.value as VariableCondition["operator"],
        })}
    >
      <option value="eq">=</option>
      <option value="neq">≠</option>
      {#if variable?.type === "number"}
        <option value="gt">&gt;</option>
        <option value="gte">≥</option>
        <option value="lt">&lt;</option>
        <option value="lte">≤</option>
      {/if}
    </select>
  </label>

  <label>
    値
    {#if variable?.type === "boolean"}
      <select
        value={String(condition.value)}
        onchange={(event) => changeValue(event.currentTarget.value)}
      >
        <option value="true">true</option>
        <option value="false">false</option>
      </select>
    {:else}
      <input
        type={variable?.type === "number" ? "number" : "text"}
        value={String(condition.value)}
        oninput={(event) => changeValue(event.currentTarget.value)}
      />
    {/if}
  </label>
</div>

<style>
  .condition-leaf { min-width: 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: 6px; }
  label { min-width: 0; display: grid; gap: 4px; color: var(--text-muted); font-size: 11px; font-weight: 600; }
  input, select { min-width: 0; width: 100%; height: 36px; padding: 0 8px; border: 1px solid var(--line); border-radius: 7px; color: #e5e5ec; background: #101118; font: inherit; font-size: 12px; }
</style>
