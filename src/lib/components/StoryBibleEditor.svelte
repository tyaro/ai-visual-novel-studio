<script lang="ts">
  import {
    isCharacterBibleNoteEmpty,
    isSceneBibleNoteEmpty,
    STORY_BIBLE_ENTRY_CATEGORIES,
    storyBibleEntryUsageSceneIds,
  } from "../bible/story-bible";
  import type {
    CharacterBibleNote,
    SceneBibleNote,
    StoryBibleCommand,
    StoryBibleEntry,
    StoryBibleEntryCategory,
    StudioStoryBible,
  } from "../bible/types";
  import type { Project } from "../domain/types";

  export let project: Project;
  export let bible: StudioStoryBible;
  export let busy = false;
  export let oncommand: (command: StoryBibleCommand) => void;

  const categoryLabels: Record<StoryBibleEntryCategory, string> = {
    world: "世界観",
    location: "場所",
    organization: "組織",
    term: "用語",
    item: "アイテム",
    event: "出来事",
    other: "その他",
  };

  let tab: "entries" | "characters" | "scenes" = "entries";
  let query = "";
  let categoryFilter: StoryBibleEntryCategory | "all" = "all";
  let selectedEntryId = "";
  let loadedEntryRevision = "";
  let entryDraft: StoryBibleEntry | null = null;
  let selectedCharacterId = "";
  let loadedCharacterRevision = "";
  let characterDraft: CharacterBibleNote | null = null;
  let selectedSceneId = "";
  let loadedSceneRevision = "";
  let sceneDraft: SceneBibleNote | null = null;

  $: normalizedQuery = query.trim().toLocaleLowerCase("ja");
  $: filteredEntries = bible.entries.filter((entry) => {
    if (categoryFilter !== "all" && entry.category !== categoryFilter) return false;
    if (!normalizedQuery) return true;
    return [
      entry.name,
      entry.summary,
      entry.details,
      categoryLabels[entry.category],
      ...entry.tags,
    ].some((value) => value.toLocaleLowerCase("ja").includes(normalizedQuery));
  });
  $: if (selectedEntryId && !bible.entries.some((entry) => entry.id === selectedEntryId)) {
    selectedEntryId = "";
    loadedEntryRevision = "";
    entryDraft = null;
  }
  $: selectedEntry = bible.entries.find((entry) => entry.id === selectedEntryId);
  $: selectedEntryRevision = selectedEntry
    ? `${selectedEntry.id}:${bible.updatedAt}`
    : "";
  $: if (selectedEntry && selectedEntryRevision !== loadedEntryRevision) {
    loadedEntryRevision = selectedEntryRevision;
    entryDraft = structuredClone(selectedEntry);
  }
  $: availableParents = bible.entries.filter(
    (entry) =>
      entry.category === "location" &&
      entry.id !== entryDraft?.id &&
      !isDescendant(entry.id, entryDraft?.id),
  );
  $: usageScenes = entryDraft
    ? storyBibleEntryUsageSceneIds(bible, entryDraft.id)
        .map((sceneId) => project.story.scenes.find((scene) => scene.id === sceneId))
        .filter((scene) => scene !== undefined)
    : [];

  $: if (!project.characters.some((character) => character.id === selectedCharacterId)) {
    selectedCharacterId = project.characters[0]?.id ?? "";
  }
  $: selectedCharacterRevision = selectedCharacterId
    ? `${selectedCharacterId}:${bible.updatedAt}`
    : "";
  $: if (selectedCharacterId && selectedCharacterRevision !== loadedCharacterRevision) {
    loadedCharacterRevision = selectedCharacterRevision;
    characterDraft = structuredClone(
      bible.characterNotes.find((note) => note.characterId === selectedCharacterId) ??
        emptyCharacterNote(selectedCharacterId),
    );
  }
  $: selectedCharacter = project.characters.find(
    (character) => character.id === selectedCharacterId,
  );

  $: if (!project.story.scenes.some((scene) => scene.id === selectedSceneId)) {
    selectedSceneId = project.story.scenes[0]?.id ?? "";
  }
  $: selectedSceneRevision = selectedSceneId
    ? `${selectedSceneId}:${bible.updatedAt}`
    : "";
  $: if (selectedSceneId && selectedSceneRevision !== loadedSceneRevision) {
    loadedSceneRevision = selectedSceneRevision;
    sceneDraft = structuredClone(
      bible.sceneNotes.find((note) => note.sceneId === selectedSceneId) ??
        emptySceneNote(selectedSceneId),
    );
  }
  $: selectedScene = project.story.scenes.find((scene) => scene.id === selectedSceneId);
  $: locations = bible.entries.filter((entry) => entry.category === "location");

  function selectEntry(entry: StoryBibleEntry): void {
    selectedEntryId = entry.id;
    loadedEntryRevision = `${entry.id}:${bible.updatedAt}`;
    entryDraft = structuredClone(entry);
  }

  function addEntry(): void {
    const entry: StoryBibleEntry = {
      id: makeId("bible"),
      category: "world",
      name: "新しい設定",
      summary: "",
      details: "",
      tags: [],
    };
    oncommand({ type: "entry.upsert", payload: entry });
    selectEntry(entry);
  }

  function saveEntry(): void {
    if (!entryDraft?.name.trim()) return;
    oncommand({
      type: "entry.upsert",
      payload: {
        ...structuredClone(entryDraft),
        name: entryDraft.name.trim(),
        summary: entryDraft.summary.trim(),
        details: entryDraft.details.trim(),
        tags: normalizeTags(entryDraft.tags),
        ...(entryDraft.category === "location" && entryDraft.parentEntryId
          ? { parentEntryId: entryDraft.parentEntryId }
          : { parentEntryId: undefined }),
      },
    });
  }

  function deleteEntry(): void {
    if (!entryDraft || !window.confirm(`設定資料「${entryDraft.name}」を削除しますか？`)) return;
    oncommand({ type: "entry.delete", payload: { entryId: entryDraft.id } });
  }

  function saveCharacterNote(): void {
    if (!characterDraft) return;
    const note = {
      ...structuredClone(characterDraft),
      background: characterDraft.background.trim(),
      goal: characterDraft.goal.trim(),
      secret: characterDraft.secret.trim(),
      speechStyle: characterDraft.speechStyle.trim(),
      arc: characterDraft.arc.trim(),
      relationshipNotes: characterDraft.relationshipNotes.trim(),
      tags: normalizeTags(characterDraft.tags),
    };
    oncommand(
      isCharacterBibleNoteEmpty(note)
        ? { type: "character-note.delete", payload: { characterId: note.characterId } }
        : { type: "character-note.upsert", payload: note },
    );
  }

  function saveSceneNote(): void {
    if (!sceneDraft) return;
    const note = {
      ...structuredClone(sceneDraft),
      timeOfDay: sceneDraft.timeOfDay.trim(),
      purpose: sceneDraft.purpose.trim(),
      foreshadowing: sceneDraft.foreshadowing.trim(),
      notes: sceneDraft.notes.trim(),
      characterIds: [...new Set(sceneDraft.characterIds)],
      ...(sceneDraft.locationEntryId
        ? { locationEntryId: sceneDraft.locationEntryId }
        : { locationEntryId: undefined }),
    };
    oncommand(
      isSceneBibleNoteEmpty(note)
        ? { type: "scene-note.delete", payload: { sceneId: note.sceneId } }
        : { type: "scene-note.upsert", payload: note },
    );
  }

  function toggleSceneCharacter(characterId: string, checked: boolean): void {
    if (!sceneDraft) return;
    sceneDraft = {
      ...sceneDraft,
      characterIds: checked
        ? [...sceneDraft.characterIds, characterId]
        : sceneDraft.characterIds.filter((id) => id !== characterId),
    };
  }

  function updateEntryTags(value: string): void {
    if (entryDraft) entryDraft = { ...entryDraft, tags: splitTags(value) };
  }

  function updateCharacterTags(value: string): void {
    if (characterDraft) characterDraft = { ...characterDraft, tags: splitTags(value) };
  }

  function splitTags(value: string): string[] {
    return value.split(/[,、]/).map((tag) => tag.trim());
  }

  function normalizeTags(tags: string[]): string[] {
    return [...new Set(tags.map((tag) => tag.trim()).filter(Boolean))];
  }

  function isDescendant(candidateId: string, ancestorId?: string): boolean {
    if (!ancestorId) return false;
    let current = bible.entries.find((entry) => entry.id === candidateId);
    const visited = new Set<string>();
    while (current?.parentEntryId && !visited.has(current.id)) {
      if (current.parentEntryId === ancestorId) return true;
      visited.add(current.id);
      current = bible.entries.find((entry) => entry.id === current?.parentEntryId);
    }
    return false;
  }

  function emptyCharacterNote(characterId: string): CharacterBibleNote {
    return {
      characterId,
      background: "",
      goal: "",
      secret: "",
      speechStyle: "",
      arc: "",
      relationshipNotes: "",
      tags: [],
    };
  }

  function emptySceneNote(sceneId: string): SceneBibleNote {
    return {
      sceneId,
      timeOfDay: "",
      purpose: "",
      foreshadowing: "",
      notes: "",
      characterIds: [],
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

<div class="bible-editor">
  <header class="bible-toolbar">
    <div>
      <span>STORY BIBLE</span>
      <strong>設定資料庫</strong>
    </div>
    <nav aria-label="設定資料の種類">
      <button class:active={tab === "entries"} type="button" onclick={() => (tab = "entries")}>
        世界・場所 <small>{bible.entries.length}</small>
      </button>
      <button class:active={tab === "characters"} type="button" onclick={() => (tab = "characters")}>
        人物補足 <small>{bible.characterNotes.length}</small>
      </button>
      <button class:active={tab === "scenes"} type="button" onclick={() => (tab = "scenes")}>
        シーン補足 <small>{bible.sceneNotes.length}</small>
      </button>
    </nav>
    <span class:saving={busy} class="save-status">
      {busy
        ? "保存中…"
        : `設定 ${bible.entries.length} · 場所 ${locations.length} · 人物 ${bible.characterNotes.length} · シーン ${bible.sceneNotes.length}`}
    </span>
  </header>

  {#if tab === "entries"}
    <div class="entry-layout">
      <aside class="entry-list">
        <div class="list-tools">
          <input bind:value={query} aria-label="設定資料を検索" placeholder="名前・本文・タグを検索" />
          <select bind:value={categoryFilter} aria-label="カテゴリで絞り込み">
            <option value="all">すべてのカテゴリ</option>
            {#each STORY_BIBLE_ENTRY_CATEGORIES as category}
              <option value={category}>{categoryLabels[category]}</option>
            {/each}
          </select>
          <button type="button" onclick={addEntry}>＋ 設定を追加</button>
        </div>
        <div class="entry-scroll">
          {#each filteredEntries as entry (entry.id)}
            <button
              class:active={entry.id === selectedEntryId}
              type="button"
              onclick={() => selectEntry(entry)}
            >
              <span class={`category category-${entry.category}`}>{categoryLabels[entry.category]}</span>
              <strong>{entry.name}</strong>
              <small>{entry.summary || "概要は未入力です"}</small>
              {#if entry.tags.length}<em>{entry.tags.slice(0, 3).join(" · ")}</em>{/if}
            </button>
          {:else}
            <p class="empty-list">条件に一致する設定資料はありません。</p>
          {/each}
        </div>
      </aside>

      <section class="editor-pane">
        {#if entryDraft}
          <div class="form-heading">
            <div>
              <span>{categoryLabels[entryDraft.category].toUpperCase()} ENTRY</span>
              <h3>{entryDraft.name}</h3>
            </div>
            <button class="danger" type="button" onclick={deleteEntry}>削除</button>
          </div>
          <div class="two-columns">
            <label>カテゴリ
              <select bind:value={entryDraft.category}>
                {#each STORY_BIBLE_ENTRY_CATEGORIES as category}
                  <option value={category}>{categoryLabels[category]}</option>
                {/each}
              </select>
            </label>
            <label>名前<input bind:value={entryDraft.name} maxlength="120" /></label>
          </div>
          {#if entryDraft.category === "location"}
            <label>親となる場所
              <select bind:value={entryDraft.parentEntryId}>
                <option value={undefined}>指定なし</option>
                {#each availableParents as parent (parent.id)}
                  <option value={parent.id}>{parent.name}</option>
                {/each}
              </select>
            </label>
          {/if}
          <label>概要<textarea bind:value={entryDraft.summary} rows="2" maxlength="1000" placeholder="一覧で把握できる短い説明"></textarea></label>
          <label>詳細<textarea bind:value={entryDraft.details} rows="7" maxlength="20000" placeholder="歴史、ルール、雰囲気、制作時の注意など"></textarea></label>
          <label>タグ
            <input
              value={entryDraft.tags.join(", ")}
              oninput={(event) => updateEntryTags(event.currentTarget.value)}
              placeholder="学園, 秘密, 第一章"
            />
          </label>
          {#if usageScenes.length}
            <div class="backlinks">
              <span>この場所を使うシーン</span>
              {#each usageScenes as scene (scene.id)}<strong>{scene.title}</strong>{/each}
            </div>
          {/if}
          <div class="form-footer">
            <code>{entryDraft.id}</code>
            <button class="save" type="button" onclick={saveEntry} disabled={!entryDraft.name.trim()}>
              変更を適用
            </button>
          </div>
        {:else}
          <div class="blank">
            <span>▤</span><strong>作品の共通知識をまとめる</strong>
            <p>世界観、場所、組織、用語などを登録し、シーンから参照できます。</p>
            <button type="button" onclick={addEntry}>最初の設定を追加</button>
          </div>
        {/if}
      </section>
    </div>
  {:else if tab === "characters"}
    <div class="note-layout">
      <aside class="entity-list">
        {#each project.characters as character (character.id)}
          <button
            class:active={character.id === selectedCharacterId}
            type="button"
            onclick={() => (selectedCharacterId = character.id)}
          >
            <span>{character.name.slice(0, 1)}</span>
            <strong>{character.name}</strong>
            {#if bible.characterNotes.some((note) => note.characterId === character.id)}<i>記入済</i>{/if}
          </button>
        {:else}
          <p class="empty-list">先にキャラクターを追加してください。</p>
        {/each}
      </aside>
      <section class="editor-pane">
        {#if characterDraft && selectedCharacter}
          <div class="form-heading">
            <div><span>CHARACTER NOTES</span><h3>{selectedCharacter.name}の人物設計</h3></div>
          </div>
          <div class="two-columns">
            <label>背景<textarea bind:value={characterDraft.background} rows="4" maxlength="20000" placeholder="過去、育った環境"></textarea></label>
            <label>目的・望み<textarea bind:value={characterDraft.goal} rows="4" maxlength="20000" placeholder="物語で何を求めているか"></textarea></label>
            <label>秘密<textarea bind:value={characterDraft.secret} rows="4" maxlength="20000" placeholder="プレイヤーに伏せる情報"></textarea></label>
            <label>口調<textarea bind:value={characterDraft.speechStyle} rows="4" maxlength="20000" placeholder="語尾、一人称、話し方"></textarea></label>
            <label>成長・変化<textarea bind:value={characterDraft.arc} rows="4" maxlength="20000" placeholder="開始時から結末までの変化"></textarea></label>
            <label>関係メモ<textarea bind:value={characterDraft.relationshipNotes} rows="4" maxlength="20000" placeholder="他の人物との関係"></textarea></label>
          </div>
          <label>タグ
            <input
              value={characterDraft.tags.join(", ")}
              oninput={(event) => updateCharacterTags(event.currentTarget.value)}
              placeholder="主人公側, 秘密あり"
            />
          </label>
          <div class="form-footer">
            <small>全項目を空にして適用すると補足を削除します。</small>
            <button class="save" type="button" onclick={saveCharacterNote}>変更を適用</button>
          </div>
        {:else}
          <div class="blank"><span>人</span><strong>人物補足</strong><p>キャラクターを選ぶと、表に出ない背景や口調を記録できます。</p></div>
        {/if}
      </section>
    </div>
  {:else}
    <div class="note-layout">
      <aside class="entity-list">
        {#each project.story.scenes as scene (scene.id)}
          <button
            class:active={scene.id === selectedSceneId}
            type="button"
            onclick={() => (selectedSceneId = scene.id)}
          >
            <span>◇</span>
            <strong>{scene.title}</strong>
            {#if bible.sceneNotes.some((note) => note.sceneId === scene.id)}<i>記入済</i>{/if}
          </button>
        {:else}
          <p class="empty-list">先にシーンを追加してください。</p>
        {/each}
      </aside>
      <section class="editor-pane">
        {#if sceneDraft && selectedScene}
          <div class="form-heading">
            <div><span>SCENE NOTES</span><h3>{selectedScene.title}の演出設計</h3></div>
          </div>
          <div class="two-columns">
            <label>場所
              <select bind:value={sceneDraft.locationEntryId}>
                <option value={undefined}>指定なし</option>
                {#each locations as location (location.id)}
                  <option value={location.id}>{location.name}</option>
                {/each}
              </select>
            </label>
            <label>時間帯<input bind:value={sceneDraft.timeOfDay} maxlength="1000" placeholder="放課後、雨の夜など" /></label>
          </div>
          <label>このシーンの目的<textarea bind:value={sceneDraft.purpose} rows="3" maxlength="20000" placeholder="物語上・感情上の役割"></textarea></label>
          <label>伏線・回収<textarea bind:value={sceneDraft.foreshadowing} rows="3" maxlength="20000" placeholder="置く伏線、回収する情報"></textarea></label>
          <label>制作メモ<textarea bind:value={sceneDraft.notes} rows="4" maxlength="20000" placeholder="演出、テンポ、注意事項"></textarea></label>
          <fieldset>
            <legend>登場人物</legend>
            <div class="cast-grid">
              {#each project.characters as character (character.id)}
                <label>
                  <input
                    type="checkbox"
                    checked={sceneDraft.characterIds.includes(character.id)}
                    onchange={(event) => toggleSceneCharacter(character.id, event.currentTarget.checked)}
                  />
                  {character.name}
                </label>
              {:else}<small>キャラクターはまだいません。</small>{/each}
            </div>
          </fieldset>
          <div class="form-footer">
            <small>全項目を空にして適用すると補足を削除します。</small>
            <button class="save" type="button" onclick={saveSceneNote}>変更を適用</button>
          </div>
        {:else}
          <div class="blank"><span>◇</span><strong>シーン補足</strong><p>シーンを選ぶと、場所・目的・伏線・登場人物を整理できます。</p></div>
        {/if}
      </section>
    </div>
  {/if}
</div>

<style>
  .bible-editor { min-height: 0; height: 100%; display: grid; grid-template-rows: auto 1fr; }
  .bible-toolbar { min-height: 62px; display: grid; grid-template-columns: minmax(120px, 1fr) auto minmax(100px, 1fr); align-items: center; gap: 12px; padding: 10px 16px; border-bottom: 1px solid var(--line); }
  .bible-toolbar > div > span, .form-heading span { display: block; color: #777a89; font-size: 8px; font-weight: 700; letter-spacing: .15em; }
  .bible-toolbar > div > strong { display: block; margin-top: 3px; font-size: 11px; }
  .bible-toolbar nav { display: flex; padding: 3px; border: 1px solid var(--line); border-radius: 9px; background: #101118; }
  .bible-toolbar nav button { padding: 6px 10px; border: 0; border-radius: 6px; color: #777b89; background: transparent; cursor: pointer; font-size: 9px; }
  .bible-toolbar nav button.active { color: #eeeefe; background: rgba(124, 106, 226, .22); }
  .bible-toolbar nav small { margin-left: 3px; color: #9b90e4; font-size: 7px; }
  .save-status { justify-self: end; color: #727583; font-size: 8px; }
  .save-status.saving { color: #afa4f4; }
  .entry-layout { min-height: 0; display: grid; grid-template-columns: 230px 1fr; }
  .entry-list, .entity-list { min-height: 0; overflow: auto; border-right: 1px solid var(--line); background: #12131b; }
  .list-tools { position: sticky; top: 0; z-index: 1; display: grid; gap: 6px; padding: 10px; border-bottom: 1px solid var(--line); background: #12131b; }
  input, select, textarea { width: 100%; padding: 8px 9px; border: 1px solid var(--line); border-radius: 7px; outline: 0; color: #ececf2; background: #101118; font: inherit; font-size: 9px; }
  input, select { height: 34px; }
  textarea { resize: vertical; line-height: 1.55; }
  input:focus, select:focus, textarea:focus { border-color: rgba(141, 124, 255, .62); }
  .list-tools > button, .blank button { min-height: 31px; border: 1px solid rgba(141, 124, 255, .32); border-radius: 7px; color: #d7d0ff; background: rgba(124, 106, 226, .12); cursor: pointer; font-size: 9px; }
  .entry-scroll > button { width: 100%; display: grid; grid-template-columns: auto 1fr; gap: 4px 7px; padding: 11px 12px; border: 0; border-bottom: 1px solid rgba(255,255,255,.04); text-align: left; color: inherit; background: transparent; cursor: pointer; }
  .entry-scroll > button.active { background: rgba(124,106,226,.13); }
  .entry-scroll strong { align-self: center; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 10px; }
  .entry-scroll small, .entry-scroll em { grid-column: 1 / -1; overflow: hidden; color: #727583; font-size: 8px; font-style: normal; line-height: 1.45; }
  .entry-scroll em { color: #8f84cc; }
  .category { padding: 3px 5px; border-radius: 4px; color: #d9d3f8; background: #564c7c; font-size: 7px; }
  .category-location { color: #bde6d4; background: #315f50; }
  .category-organization { color: #f0d3ad; background: #675034; }
  .category-term, .category-item { color: #b9d9f0; background: #34536b; }
  .note-layout { min-height: 0; display: grid; grid-template-columns: 190px 1fr; }
  .entity-list > button { width: 100%; display: grid; grid-template-columns: 27px 1fr auto; align-items: center; gap: 8px; padding: 11px 12px; border: 0; border-bottom: 1px solid rgba(255,255,255,.04); text-align: left; color: inherit; background: transparent; cursor: pointer; }
  .entity-list > button.active { background: rgba(124,106,226,.13); }
  .entity-list > button > span { width: 27px; height: 27px; display: grid; place-items: center; border-radius: 7px; color: #d7d0ff; background: #554982; font-size: 9px; }
  .entity-list strong { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 10px; }
  .entity-list i { color: #76c9a7; font-size: 7px; font-style: normal; }
  .empty-list { padding: 14px 12px; color: #707381; font-size: 9px; line-height: 1.5; }
  .editor-pane { min-width: 0; overflow: auto; padding: 18px 20px; }
  .form-heading { display: flex; align-items: center; justify-content: space-between; margin-bottom: 16px; }
  h3 { margin: 4px 0 0; font-size: 15px; }
  label { display: block; margin-bottom: 12px; color: #aaaeba; font-size: 9px; font-weight: 600; }
  label input, label select, label textarea { margin-top: 6px; }
  .two-columns { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 12px; }
  .form-footer { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding-top: 3px; }
  .form-footer code, .form-footer small { min-width: 0; overflow: hidden; text-overflow: ellipsis; color: #696c79; font-size: 7px; }
  button.save, button.danger { min-height: 32px; padding: 0 12px; border: 0; border-radius: 8px; cursor: pointer; font-size: 9px; font-weight: 600; }
  button.save { flex: 0 0 auto; color: white; background: #7767df; }
  button.save:disabled { opacity: .4; }
  button.danger { color: #d99595; background: rgba(195,81,81,.08); }
  .backlinks { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 3px 0 14px; padding: 10px; border: 1px solid rgba(111, 199, 163, .17); border-radius: 8px; background: rgba(56, 113, 91, .07); }
  .backlinks span { width: 100%; color: #737e7b; font-size: 8px; }
  .backlinks strong { padding: 4px 7px; border-radius: 5px; color: #bce5d2; background: rgba(56,113,91,.22); font-size: 8px; }
  fieldset { margin: 2px 0 14px; padding: 10px; border: 1px solid var(--line); border-radius: 8px; }
  legend { padding: 0 4px; color: #aaaeba; font-size: 9px; font-weight: 600; }
  .cast-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 7px; }
  .cast-grid label { display: flex; align-items: center; gap: 6px; margin: 0; padding: 7px; border-radius: 6px; background: rgba(255,255,255,.025); }
  .cast-grid input { width: 13px; height: 13px; margin: 0; }
  .blank { height: 100%; display: grid; place-items: center; align-content: center; text-align: center; }
  .blank > span { width: 44px; height: 44px; display: grid; place-items: center; margin-bottom: 10px; border-radius: 12px; color: #b2a6ff; background: rgba(124,106,226,.13); }
  .blank strong { font-size: 12px; }
  .blank p { max-width: 270px; margin: 7px 0 13px; color: #737684; font-size: 9px; line-height: 1.6; }
  .blank button { padding: 0 12px; }
  @media (max-width: 850px) {
    .bible-toolbar { grid-template-columns: 1fr; }
    .bible-toolbar nav { justify-self: start; }
    .save-status { display: none; }
    .entry-layout, .note-layout { grid-template-columns: 170px 1fr; }
    .two-columns, .cast-grid { grid-template-columns: 1fr; }
  }
</style>
