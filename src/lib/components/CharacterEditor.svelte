<script lang="ts">
  import { applyProjectCommand, type ProjectCommand } from "../domain/commands";
  import type { Character, Project } from "../domain/types";
  import {
    normalizedDraftsEqual,
    type DraftGuardReporter,
    type DraftTransitionRequester,
  } from "../editor/draft-guard";

  export let project: Project;
  export let oncommand: (command: ProjectCommand) => boolean;
  export let focusCharacterId = "";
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

  let selectedId = focusCharacterId;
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
  $: characterAssets = project.assets.filter(
    (asset) => asset.type === "character",
  );
  $: usedExpressions = [
    ...new Set(
      project.story.scenes.flatMap((scene) =>
        scene.nodes.flatMap((node) =>
          node.type === "dialogue" &&
          node.characterId === draft?.id &&
          node.expression
            ? [node.expression]
            : [],
        ),
      ),
    ),
  ];
  $: registeredExpressions = new Set(
    draft?.portraits.map((portrait) => portrait.expression.trim()) ?? [],
  );
  $: missingExpressions = usedExpressions.filter(
    (expression) => !registeredExpressions.has(expression),
  );
  $: selectedPortraitAssetIds = new Set(
    draft?.portraits.map((portrait) => portrait.assetId) ?? [],
  );
  $: unusedCharacterAssets = characterAssets.filter(
    (asset) => !selectedPortraitAssetIds.has(asset.id),
  );
  $: draftDirty = !normalizedDraftsEqual(baseline, draft, normalizeCharacter);
  $: draftValidationMessage = validateCharacterDraft(draft, project);
  $: draftCanApply = draftValidationMessage === "";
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
      portraits: character.portraits.map((portrait) => ({
        ...portrait,
        expression: portrait.expression.trim(),
      })),
    };
  }

  function validateCharacterDraft(
    character: Character | null,
    currentProject: Project,
  ): string {
    if (!character?.name.trim()) return "名前を入力してください。";
    const result = applyProjectCommand(
      currentProject,
      {
        type: "character.upsert",
        payload: normalizeCharacter(character),
      },
      currentProject.updatedAt,
    );
    return result.ok ? "" : result.error.message;
  }

  function addPortrait(assetId?: string): void {
    if (!draft) return;
    const asset =
      characterAssets.find((candidate) => candidate.id === assetId) ??
      unusedCharacterAssets[0] ??
      characterAssets[0];
    if (!asset) return;
    draft = {
      ...draft,
      portraits: [
        ...draft.portraits,
        {
          expression: nextExpressionName(draft),
          assetId: asset.id,
        },
      ],
    };
  }

  function updatePortrait(
    index: number,
    patch: Partial<Character["portraits"][number]>,
  ): void {
    if (!draft) return;
    draft = {
      ...draft,
      portraits: draft.portraits.map((portrait, candidateIndex) =>
        candidateIndex === index ? { ...portrait, ...patch } : portrait,
      ),
    };
  }

  function deletePortrait(index: number): void {
    if (!draft) return;
    draft = {
      ...draft,
      portraits: draft.portraits.filter(
        (_, candidateIndex) => candidateIndex !== index,
      ),
    };
  }

  function nextExpressionName(character: Character): string {
    const used = new Set(
      character.portraits.map((portrait) => portrait.expression.trim()),
    );
    if (!used.has("通常")) return "通常";
    let suffix = 2;
    while (used.has(`表情 ${suffix}`)) suffix += 1;
    return `表情 ${suffix}`;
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
      <button type="button" onclick={addCharacter} aria-label="キャラクターを追加">＋</button>
    </div>
    {#each project.characters as character (character.id)}
      <button
        class:active={character.id === selectedId}
        class="entity-item"
        type="button"
        aria-current={character.id === selectedId ? "true" : undefined}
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
      <section class="portrait-editor" aria-label="立ち絵と表情">
        <div class="portrait-heading">
          <div>
            <span>PORTRAITS</span>
            <strong>立ち絵と表情</strong>
          </div>
          <button
            type="button"
            onclick={() => addPortrait()}
            disabled={!characterAssets.length}
          >＋ 表情を追加</button>
        </div>

        {#if missingExpressions.length}
          <div class="portrait-warning">
            <strong>台詞で使われている不足表情</strong>
            <span>{missingExpressions.join("、")}</span>
          </div>
        {/if}

        <div class="portrait-list">
          {#each draft.portraits as portrait, index}
            <div class="portrait-row">
              <label>
                表情名
                <input
                  value={portrait.expression}
                  oninput={(event) =>
                    updatePortrait(index, {
                      expression: event.currentTarget.value,
                    })}
                  placeholder="通常、笑顔、困り顔"
                />
              </label>
              <label>
                立ち絵Asset
                <select
                  value={portrait.assetId}
                  onchange={(event) =>
                    updatePortrait(index, {
                      assetId: event.currentTarget.value,
                    })}
                >
                  {#each characterAssets as asset}
                    <option value={asset.id}>{asset.name}</option>
                  {/each}
                </select>
              </label>
              <button
                class="portrait-delete"
                type="button"
                onclick={() => deletePortrait(index)}
                aria-label={`表情「${portrait.expression}」を削除`}
              >×</button>
            </div>
          {:else}
            <p class="portrait-empty">
              {characterAssets.length
                ? "表情を追加して立ち絵Assetを割り当てます。"
                : "先に立ち絵Assetを取り込んでください。"}
            </p>
          {/each}
        </div>

        {#if unusedCharacterAssets.length}
          <div class="unused-assets">
            <span>この人物では未使用</span>
            {#each unusedCharacterAssets as asset}
              <button type="button" onclick={() => addPortrait(asset.id)}>
                ＋ {asset.name}
              </button>
            {/each}
          </div>
        {/if}
      </section>
      {#if draftValidationMessage}
        <p class="validation-error">{draftValidationMessage}</p>
      {/if}
      <div class="form-actions">
        <span>{draft.portraits.length} portraits</span>
        <button class="save" type="button" onclick={saveCharacter} disabled={!draftCanApply}>変更を適用</button>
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
  .list-heading span, .form-heading span { display: block; color: var(--text-subtle); font-size: 10px; font-weight: 700; letter-spacing: .15em; }
  .list-heading strong { display: block; margin-top: 3px; font-size: 11px; }
  .list-heading button { width: 36px; height: 36px; border: 1px solid var(--line); border-radius: 8px; color: #c9c2ff; background: #1d1e28; cursor: pointer; }
  .entity-item { width: 100%; display: flex; align-items: center; gap: 9px; padding: 10px 12px; border: 0; border-bottom: 1px solid rgba(255,255,255,.04); text-align: left; background: transparent; cursor: pointer; }
  .entity-item.active { background: rgba(124,106,226,.13); }
  .entity-item > span:last-child { min-width: 0; }
  .entity-item strong, .entity-item small { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .entity-item strong { font-size: 10px; }
  .entity-item small { margin-top: 3px; color: var(--text-subtle); font-size: 10px; }
  .avatar { flex: 0 0 30px; height: 30px; display: grid; place-items: center; border-radius: 9px; color: #dcd7ff; background: linear-gradient(145deg, #765fc7, #4c416f); font-size: 10px; }
  .editor-form { min-width: 0; overflow: auto; padding: 18px 20px; }
  .form-heading { display: flex; align-items: center; justify-content: space-between; margin-bottom: 17px; }
  h3 { margin: 4px 0 0; font-size: 16px; }
  label { display: block; margin: 0 0 13px; color: #aaaeba; font-size: 11px; font-weight: 600; }
  input, select, textarea { width: 100%; margin-top: 6px; padding: 9px 10px; border: 1px solid var(--line); border-radius: 8px; outline: 0; color: #ececf2; background: #111219; font: inherit; font-size: 12px; }
  input, select { height: 37px; }
  textarea { resize: vertical; line-height: 1.6; }
  input:focus, select:focus, textarea:focus { border-color: rgba(141,124,255,.6); }
  label small { display: block; margin-top: 5px; color: var(--text-subtle); font-weight: 400; font-size: 10px; }
  .portrait-editor { margin: 18px 0 14px; padding: 14px; border: 1px solid var(--line); border-radius: 10px; background: rgba(10, 11, 16, .32); }
  .portrait-heading { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 11px; }
  .portrait-heading span { display: block; color: var(--text-subtle); font-size: 10px; font-weight: 700; letter-spacing: .14em; }
  .portrait-heading strong { display: block; margin-top: 3px; font-size: 11px; }
  .portrait-heading button, .unused-assets button { min-height: 36px; padding: 0 10px; border: 1px solid var(--line); border-radius: 7px; color: #c9c2ff; background: #1d1e28; cursor: pointer; font-size: 11px; }
  .portrait-heading button:disabled { opacity: .4; cursor: default; }
  .portrait-warning { display: flex; gap: 7px; align-items: center; margin-bottom: 10px; padding: 8px 9px; border-radius: 7px; color: #e7b08e; background: rgba(196, 112, 63, .1); font-size: 10px; }
  .portrait-warning strong { flex: 0 0 auto; }
  .portrait-list { display: grid; gap: 8px; }
  .portrait-row { display: grid; grid-template-columns: minmax(110px, .8fr) minmax(150px, 1.2fr) 30px; align-items: end; gap: 7px; }
  .portrait-row label { margin: 0; }
  .portrait-delete { width: 36px; height: 37px; border: 1px solid rgba(195,81,81,.22); border-radius: 8px; color: #e1a5a5; background: rgba(195,81,81,.08); cursor: pointer; }
  .portrait-empty { margin: 0; padding: 10px; border: 1px dashed var(--line); border-radius: 8px; color: var(--text-subtle); font-size: 10px; text-align: center; }
  .unused-assets { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
  .unused-assets > span { color: var(--text-subtle); font-size: 10px; }
  .validation-error { margin: 0 0 12px; color: #e2a1a1; font-size: 10px; line-height: 1.5; }
  .form-actions { display: flex; align-items: center; justify-content: space-between; padding-top: 3px; color: var(--text-subtle); font-size: 10px; }
  button.save, button.danger { min-height: 36px; padding: 0 13px; border: 0; border-radius: 8px; cursor: pointer; font-size: 12px; font-weight: 600; }
  button.save { color: white; background: #7767df; }
  button.save:disabled { opacity: .4; }
  button.danger { color: #d99595; background: rgba(195,81,81,.08); }
  .empty { padding: 18px 13px; color: var(--text-subtle); font-size: 11px; line-height: 1.6; }
  .blank { height: 100%; display: grid; place-items: center; align-content: center; text-align: center; }
  .blank > span { width: 42px; height: 42px; display: grid; place-items: center; margin-bottom: 11px; border-radius: 12px; color: #a99cff; background: rgba(124,106,226,.13); }
  .blank strong { font-size: 12px; }
  .blank p { margin: 6px 0 0; color: var(--text-subtle); font-size: 11px; }
</style>
