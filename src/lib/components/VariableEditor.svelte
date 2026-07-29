<script lang="ts">
  import type { ProjectCommand } from "../domain/commands";
  import type { Project, VariableDefinition, VariableValue } from "../domain/types";
  import {
    normalizedDraftsEqual,
    type DraftGuardReporter,
    type DraftTransitionRequester,
  } from "../editor/draft-guard";

  export let project: Project;
  export let oncommand: (command: ProjectCommand) => boolean;
  export let focusVariableId = "";
  export let onguardchange: DraftGuardReporter = () => undefined;
  export let onrequesttransition: DraftTransitionRequester = (proceed) => {
    void proceed();
  };

  let selectedId = focusVariableId;
  let loadedId = "";
  let draft: VariableDefinition | null = null;
  let baseline: VariableDefinition | null = null;
  let isNew = false;

  $: if (
    !isNew &&
    !project.variables.some((variable) => variable.id === selectedId)
  ) {
    selectedId = project.variables[0]?.id ?? "";
  }
  $: selected = project.variables.find((variable) => variable.id === selectedId);
  $: if (!isNew && selected && selected.id !== loadedId) {
    loadVariable(selected);
  }
  $: draftDirty = !normalizedDraftsEqual(baseline, draft, normalizeVariable);
  $: draftCanApply = Boolean(
    draft?.name.trim() &&
      (draft.type !== "number" || Number.isFinite(draft.initialValue)),
  );
  $: onguardchange(
    draft
      ? {
          id: `variable:${draft.id}`,
          label: `変数「${draft.name.trim() || "名前未設定"}」`,
          dirty: draftDirty,
          canApply: draftCanApply,
          apply: saveVariable,
          discard: discardDraft,
        }
      : null,
  );

  function addVariable(): void {
    onrequesttransition(() => {
      const variable: VariableDefinition = {
        id: makeId("variable"),
        name: "新しい変数",
        type: "boolean",
        initialValue: false,
        description: "",
      };
      selectedId = variable.id;
      loadedId = variable.id;
      baseline = null;
      draft = variable;
      isNew = true;
    });
  }

  function selectVariable(variable: VariableDefinition): void {
    if (!isNew && variable.id === selectedId) return;
    onrequesttransition(() => loadVariable(variable));
  }

  function loadVariable(variable: VariableDefinition): void {
    selectedId = variable.id;
    loadedId = variable.id;
    baseline = normalizeVariable(variable);
    draft = structuredClone(variable);
    isNew = false;
  }

  function changeType(type: VariableDefinition["type"]): void {
    if (!draft) return;
    const initialValue: VariableValue = type === "number" ? 0 : type === "boolean" ? false : "";
    draft = { ...draft, type, initialValue };
  }

  function setInitialValue(value: string | boolean): void {
    if (!draft) return;
    draft = {
      ...draft,
      initialValue: draft.type === "number" ? Number(value) : value,
    };
  }

  function saveVariable(): boolean {
    if (
      !draft?.name.trim() ||
      (draft.type === "number" && !Number.isFinite(draft.initialValue))
    ) {
      return false;
    }
    const normalized = normalizeVariable(draft);
    const applied = oncommand({
      type: "variable.upsert",
      payload: normalized,
    });
    if (!applied) return false;
    baseline = structuredClone(normalized);
    draft = structuredClone(normalized);
    isNew = false;
    loadedId = normalized.id;
    return true;
  }

  function deleteVariable(): void {
    onrequesttransition(performDeleteVariable);
  }

  function performDeleteVariable(): void {
    if (!draft || !window.confirm(`変数「${draft.name}」を削除しますか？`)) return;
    oncommand({
      type: "entity.delete",
      payload: { entityType: "variable", id: draft.id },
    });
  }

  function discardDraft(): void {
    if (baseline) {
      draft = structuredClone(baseline);
      isNew = false;
      return;
    }
    draft = null;
    isNew = false;
    selectedId = project.variables[0]?.id ?? "";
    loadedId = "";
  }

  function normalizeVariable(variable: VariableDefinition): VariableDefinition {
    return {
      ...structuredClone(variable),
      name: variable.name.trim(),
      description: variable.description.trim(),
    };
  }

  function makeId(prefix: string): string {
    const id =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    return `${prefix}-${id}`;
  }
</script>

<div class="variable-editor">
  <div class="variable-toolbar">
    <div><span>STORY VARIABLES</span><strong>条件分岐に使う値</strong></div>
    <button type="button" onclick={addVariable}>＋ 変数を追加</button>
  </div>

  <div class="variable-grid">
    <aside>
      {#each project.variables as variable (variable.id)}
        <button
          class:active={variable.id === selectedId}
          type="button"
          aria-current={variable.id === selectedId ? "true" : undefined}
          onclick={() => selectVariable(variable)}
        >
          <span class:type-number={variable.type === "number"} class:type-string={variable.type === "string"}>{variable.type.slice(0, 1).toUpperCase()}</span>
          <span><strong>{variable.name}</strong><small>{variable.id}</small></span>
        </button>
      {:else}
        <p>変数はまだありません。</p>
      {/each}
    </aside>

    <section>
      {#if draft}
        <div class="form-heading">
          <div><span>VARIABLE DEFINITION</span><h3>{draft.name}</h3></div>
          <button class="danger" type="button" onclick={deleteVariable}>削除</button>
        </div>
        <label>表示名<input bind:value={draft.name} /></label>
        <label>型
          <select value={draft.type} onchange={(event) => changeType(event.currentTarget.value as VariableDefinition["type"])}>
            <option value="boolean">boolean</option>
            <option value="number">number</option>
            <option value="string">string</option>
          </select>
        </label>
        <label>初期値
          {#if draft.type === "boolean"}
            <select value={String(draft.initialValue)} onchange={(event) => setInitialValue(event.currentTarget.value === "true")}>
              <option value="false">false</option>
              <option value="true">true</option>
            </select>
          {:else}
            <input
              type={draft.type === "number" ? "number" : "text"}
              value={String(draft.initialValue)}
              oninput={(event) => setInitialValue(event.currentTarget.value)}
            />
          {/if}
        </label>
        <label>説明<textarea bind:value={draft.description} rows="4" placeholder="この変数が表す状態"></textarea></label>
        <div class="footer">
          <code>{draft.id}</code>
          <button class="save" type="button" onclick={saveVariable} disabled={!draft.name.trim() || (draft.type === "number" && !Number.isFinite(draft.initialValue))}>変更を適用</button>
        </div>
      {:else}
        <div class="blank"><span>⌘</span><strong>物語の状態を定義</strong><p>好感度やフラグを追加すると、選択肢の条件や効果に利用できます。</p></div>
      {/if}
    </section>
  </div>
</div>

<style>
  .variable-editor { min-height: 0; height: 100%; display: grid; grid-template-rows: auto 1fr; }
  .variable-toolbar { min-height: 62px; display: flex; align-items: center; justify-content: space-between; padding: 12px 16px; border-bottom: 1px solid var(--line); }
  .variable-toolbar span, .form-heading span { display: block; color: var(--text-subtle); font-size: 10px; font-weight: 700; letter-spacing: .15em; }
  .variable-toolbar strong { display: block; margin-top: 3px; font-size: 11px; }
  .variable-toolbar > button { min-height: 36px; padding: 0 11px; border: 1px solid rgba(141,124,255,.35); border-radius: 8px; color: #d1caff; background: rgba(124,106,226,.11); cursor: pointer; font-size: 11px; }
  .variable-grid { min-height: 0; display: grid; grid-template-columns: 190px 1fr; }
  aside { overflow: auto; border-right: 1px solid var(--line); background: #12131b; }
  aside > button { width: 100%; display: flex; align-items: center; gap: 9px; padding: 11px 12px; border: 0; border-bottom: 1px solid rgba(255,255,255,.04); text-align: left; background: transparent; cursor: pointer; }
  aside > button.active { background: rgba(124,106,226,.13); }
  aside > button > span:first-child { flex: 0 0 27px; height: 27px; display: grid; place-items: center; border-radius: 7px; color: #d6cffb; background: #594c8d; font-size: 11px; font-weight: 700; }
  aside > button > span.type-number { color: #bce5d2; background: #315f50; }
  aside > button > span.type-string { color: #f0d3ad; background: #675034; }
  aside strong, aside small { display: block; max-width: 120px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  aside strong { font-size: 10px; }
  aside small { margin-top: 3px; color: var(--text-subtle); font-size: 10px; }
  aside p { padding: 15px 12px; color: var(--text-subtle); font-size: 11px; }
  section { min-width: 0; overflow: auto; padding: 18px 20px; }
  .form-heading { display: flex; align-items: center; justify-content: space-between; margin-bottom: 17px; }
  h3 { margin: 4px 0 0; font-size: 16px; }
  label { display: block; margin-bottom: 13px; color: #aaaeba; font-size: 11px; font-weight: 600; }
  input, select, textarea { width: 100%; margin-top: 6px; padding: 9px 10px; border: 1px solid var(--line); border-radius: 8px; outline: 0; color: #ececf2; background: #111219; font: inherit; font-size: 12px; }
  input, select { height: 37px; }
  textarea { resize: vertical; line-height: 1.6; }
  input:focus, select:focus, textarea:focus { border-color: rgba(141,124,255,.6); }
  .footer { display: flex; align-items: center; justify-content: space-between; }
  code { max-width: 170px; overflow: hidden; text-overflow: ellipsis; color: var(--text-subtle); font-size: 10px; }
  button.save, button.danger { min-height: 36px; padding: 0 13px; border: 0; border-radius: 8px; cursor: pointer; font-size: 12px; font-weight: 600; }
  button.save { color: white; background: #7767df; }
  button.save:disabled { opacity: .4; }
  button.danger { color: #d99595; background: rgba(195,81,81,.08); }
  .blank { height: 100%; display: grid; place-items: center; align-content: center; text-align: center; }
  .blank > span { width: 42px; height: 42px; display: grid; place-items: center; margin-bottom: 11px; border-radius: 12px; color: #a99cff; background: rgba(124,106,226,.13); }
  .blank strong { font-size: 12px; }
  .blank p { max-width: 240px; margin: 6px 0 0; color: var(--text-subtle); font-size: 11px; line-height: 1.6; }
</style>
