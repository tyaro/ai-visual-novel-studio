<script lang="ts">
  import type { ProjectCommand } from "../domain/commands";
  import type { Character, Project } from "../domain/types";
  import {
    normalizedDraftsEqual,
    type DraftGuardReporter,
    type DraftTransitionRequester,
  } from "../editor/draft-guard";

  export let project: Project;
  export let oncommand: (command: ProjectCommand) => boolean;
  export let onguardchange: DraftGuardReporter = () => undefined;
  export let onrequesttransition: DraftTransitionRequester = (proceed) => {
    void proceed();
  };

  const roles: Array<{ value: Character["role"]; label: string }> = [
    { value: "protagonist", label: "主人公" },
    { value: "heroine", label: "ヒロイン" },
    { value: "hero", label: "ヒーロー" },
    { value: "supporting", label: "サブキャラクター" },
    { value: "narrator", label: "語り手" },
  ];

  let selectedId = "";
  let loadedId = "";
  let draft: Character | null = null;
  let baseline: Character | null = null;
  let isNew = false;

  $: if (
    !isNew &&
    !project.characters.some((character) => character.id === selectedId)
  ) {
    selectedId = project.characters[0]?.id ?? "";
  }
  $: selected = project.characters.find((character) => character.id === selectedId);
  $: if (!isNew && selected && selected.id !== loadedId) {
    loadCharacter(selected);
  }
  $: draftDirty = !normalizedDraftsEqual(baseline, draft, normalizeCharacter);
  $: draftCanApply = Boolean(draft?.name.trim());
  $: onguardchange(
    draft
      ? {
          id: `character:${draft.id}`,
          label: `キャラクター「${draft.name.trim() || "名前未設定"}」`,
          dirty: draftDirty,
          canApply: draftCanApply,
          apply: saveCharacter,
          discard: discardDraft,
        }
      : null,
  );

  function addCharacter(): void {
    onrequesttransition(() => {
      const character: Character = {
        id: makeId("character"),
        name: "新しいキャラクター",
        role: "supporting",
        summary: "",
        traits: [],
        portraits: [],
      };
      selectedId = character.id;
      loadedId = character.id;
      baseline = null;
      draft = character;
      isNew = true;
    });
  }

  function selectCharacter(character: Character): void {
    if (!isNew && character.id === selectedId) return;
    onrequesttransition(() => loadCharacter(character));
  }

  function loadCharacter(character: Character): void {
    selectedId = character.id;
    loadedId = character.id;
    baseline = normalizeCharacter(character);
    draft = structuredClone(character);
    isNew = false;
  }

  function saveCharacter(): boolean {
    if (!draft?.name.trim()) return false;
    const normalized = normalizeCharacter(draft);
    const applied = oncommand({
      type: "character.upsert",
      payload: normalized,
    });
    if (!applied) return false;
    baseline = structuredClone(normalized);
    draft = structuredClone(normalized);
    isNew = false;
    loadedId = normalized.id;
    return true;
  }

  function deleteCharacter(): void {
    onrequesttransition(performDeleteCharacter);
  }

  function performDeleteCharacter(): void {
    if (!draft || !window.confirm(`「${draft.name}」を削除しますか？`)) return;
    oncommand({
      type: "entity.delete",
      payload: { entityType: "character", id: draft.id },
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
    selectedId = project.characters[0]?.id ?? "";
    loadedId = "";
  }

  function normalizeCharacter(character: Character): Character {
    return {
      ...structuredClone(character),
      name: character.name.trim(),
      summary: character.summary.trim(),
      traits: character.traits.map((trait) => trait.trim()).filter(Boolean),
    };
  }

  function setTraits(value: string): void {
    if (!draft) return;
    draft = { ...draft, traits: value.split(/[、,\n]/) };
  }

  function makeId(prefix: string): string {
    const id =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    return `${prefix}-${id}`;
  }
</script>

<div class="editor-shell">
  <aside class="entity-list">
    <div class="list-heading">
      <div><span>CHARACTERS</span><strong>{project.characters.length}人</strong></div>
      <button type="button" onclick={addCharacter}>＋</button>
    </div>
    {#each project.characters as character (character.id)}
      <button
        class:active={character.id === selectedId}
        class="entity-item"
        type="button"
        onclick={() => selectCharacter(character)}
      >
        <span class="avatar">{character.name.slice(0, 1)}</span>
        <span><strong>{character.name}</strong><small>{roles.find((role) => role.value === character.role)?.label}</small></span>
      </button>
    {:else}
      <p class="empty">キャラクターを追加してください。</p>
    {/each}
  </aside>

  <div class="editor-form">
    {#if draft}
      <div class="form-heading">
        <div><span>CHARACTER PROFILE</span><h3>{draft.name || "名前未設定"}</h3></div>
        <button class="danger" type="button" onclick={deleteCharacter}>削除</button>
      </div>

      <label>名前<input bind:value={draft.name} placeholder="キャラクター名" /></label>
      <label>役割
        <select bind:value={draft.role}>
          {#each roles as role}<option value={role.value}>{role.label}</option>{/each}
        </select>
      </label>
      <label>概要<textarea bind:value={draft.summary} rows="5" placeholder="物語での役割や背景"></textarea></label>
      <label>特徴
        <textarea
          value={draft.traits.join("、")}
          oninput={(event) => setTraits(event.currentTarget.value)}
          rows="3"
          placeholder="快活、世話焼き、秘密を抱えている"
        ></textarea>
        <small>読点または改行で区切ります。</small>
      </label>
      <div class="form-actions">
        <span>{draft.portraits.length} portraits</span>
        <button class="save" type="button" onclick={saveCharacter} disabled={!draft.name.trim()}>変更を適用</button>
      </div>
    {:else}
      <div class="blank"><span>人</span><strong>登場人物を作りましょう</strong><p>左上の＋から最初のキャラクターを追加できます。</p></div>
    {/if}
  </div>
</div>

<style>
  .editor-shell { min-height: 0; height: 100%; display: grid; grid-template-columns: 185px 1fr; }
  .entity-list { min-width: 0; overflow: auto; border-right: 1px solid var(--line); background: #12131b; }
  .list-heading { min-height: 62px; padding: 13px; display: flex; align-items: center; justify-content: space-between; border-bottom: 1px solid var(--line); }
  .list-heading span, .form-heading span { display: block; color: #777a89; font-size: 8px; font-weight: 700; letter-spacing: .15em; }
  .list-heading strong { display: block; margin-top: 3px; font-size: 11px; }
  .list-heading button { width: 29px; height: 29px; border: 1px solid var(--line); border-radius: 8px; color: #c9c2ff; background: #1d1e28; cursor: pointer; }
  .entity-item { width: 100%; display: flex; align-items: center; gap: 9px; padding: 10px 12px; border: 0; border-bottom: 1px solid rgba(255,255,255,.04); text-align: left; background: transparent; cursor: pointer; }
  .entity-item.active { background: rgba(124,106,226,.13); }
  .entity-item > span:last-child { min-width: 0; }
  .entity-item strong, .entity-item small { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .entity-item strong { font-size: 10px; }
  .entity-item small { margin-top: 3px; color: #737684; font-size: 8px; }
  .avatar { flex: 0 0 30px; height: 30px; display: grid; place-items: center; border-radius: 9px; color: #dcd7ff; background: linear-gradient(145deg, #765fc7, #4c416f); font-size: 10px; }
  .editor-form { min-width: 0; overflow: auto; padding: 18px 20px; }
  .form-heading { display: flex; align-items: center; justify-content: space-between; margin-bottom: 17px; }
  h3 { margin: 4px 0 0; font-size: 16px; }
  label { display: block; margin: 0 0 13px; color: #aaaeba; font-size: 9px; font-weight: 600; }
  input, select, textarea { width: 100%; margin-top: 6px; padding: 9px 10px; border: 1px solid var(--line); border-radius: 8px; outline: 0; color: #ececf2; background: #111219; font: inherit; font-size: 10px; }
  input, select { height: 37px; }
  textarea { resize: vertical; line-height: 1.6; }
  input:focus, select:focus, textarea:focus { border-color: rgba(141,124,255,.6); }
  label small { display: block; margin-top: 5px; color: #656876; font-weight: 400; font-size: 8px; }
  .form-actions { display: flex; align-items: center; justify-content: space-between; padding-top: 3px; color: #686b79; font-size: 8px; }
  button.save, button.danger { min-height: 32px; padding: 0 12px; border: 0; border-radius: 8px; cursor: pointer; font-size: 9px; font-weight: 600; }
  button.save { color: white; background: #7767df; }
  button.save:disabled { opacity: .4; }
  button.danger { color: #d99595; background: rgba(195,81,81,.08); }
  .empty { padding: 18px 13px; color: #666977; font-size: 9px; line-height: 1.6; }
  .blank { height: 100%; display: grid; place-items: center; align-content: center; text-align: center; }
  .blank > span { width: 42px; height: 42px; display: grid; place-items: center; margin-bottom: 11px; border-radius: 12px; color: #a99cff; background: rgba(124,106,226,.13); }
  .blank strong { font-size: 12px; }
  .blank p { margin: 6px 0 0; color: #737684; font-size: 9px; }
</style>
