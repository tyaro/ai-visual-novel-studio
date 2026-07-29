<script lang="ts">
  import type { Project } from "../domain/types";
  import type { StudioStoryBible } from "../bible/types";
  import {
    buildSelectedStoryBibleContext,
    createEmptyStoryBibleContextSelection,
    isStoryBibleContextSelectionEmpty,
    selectedStoryBibleContextHasSensitiveFields,
    summarizeStoryBibleContextSelection,
    type StoryBibleContextSelection,
  } from "../ai/story-bible-context";

  /** 対象 Project。人物・シーン名の表示に使う。 */
  export let project: Project;
  /** 現行 Story Bible。 */
  export let bible: StudioStoryBible;
  /** 現在の選択状態。 */
  export let selection: StoryBibleContextSelection =
    createEmptyStoryBibleContextSelection();
  /** 選択変更コールバック。 */
  export let onchange: (next: StoryBibleContextSelection) => void = () => {};

  let expanded = false;

  $: buildResult = buildSelectedStoryBibleContext(bible, selection);
  $: context = buildResult.ok ? buildResult.context : null;
  $: summary = context
    ? summarizeStoryBibleContextSelection(selection, context)
    : buildResult.ok
      ? "設定資料は添えていません"
      : buildResult.error.message;
  $: hasSensitive = context
    ? selectedStoryBibleContextHasSensitiveFields(context)
    : false;
  $: empty = isStoryBibleContextSelectionEmpty(selection);
  $: characterLabels = new Map(
    project.characters.map((character) => [character.id, character.name]),
  );
  $: sceneLabels = new Map(
    project.story.scenes.map((scene) => [scene.id, scene.title]),
  );

  /** エントリー選択を切り替える。 */
  function toggleEntry(entryId: string): void {
    const next = structuredClone(selection);
    next.entryIds = toggleId(next.entryIds, entryId);
    onchange(next);
  }

  /** 人物補足選択を切り替える。 */
  function toggleCharacter(characterId: string): void {
    const next = structuredClone(selection);
    next.characterIds = toggleId(next.characterIds, characterId);
    onchange(next);
  }

  /** シーン補足選択を切り替える。 */
  function toggleScene(sceneId: string): void {
    const next = structuredClone(selection);
    next.sceneIds = toggleId(next.sceneIds, sceneId);
    onchange(next);
  }

  /** 選択をすべて解除する。 */
  function clearSelection(): void {
    onchange(createEmptyStoryBibleContextSelection());
  }

  function toggleId(ids: string[], id: string): string[] {
    return ids.includes(id) ? ids.filter((value) => value !== id) : [...ids, id];
  }
</script>

<div class="bible-context-picker">
  <div class="bible-context-summary">
    <button
      type="button"
      class="bible-context-toggle"
      aria-expanded={expanded}
      onclick={() => (expanded = !expanded)}
    >
      <strong>設定資料を添える</strong>
      <span>{summary}</span>
      {#if hasSensitive}
        <em>秘密・伏線あり</em>
      {/if}
    </button>
    {#if !empty}
      <button type="button" class="bible-context-clear" onclick={clearSelection}>
        解除
      </button>
    {/if}
  </div>

  {#if expanded}
    <div class="bible-context-panels" role="group" aria-label="AIへ添える設定資料">
      <section>
        <h4>エントリー</h4>
        {#if bible.entries.length === 0}
          <p>設定資料エントリーがありません。</p>
        {:else}
          <ul>
            {#each bible.entries as entry (entry.id)}
              <li>
                <label>
                  <input
                    type="checkbox"
                    checked={selection.entryIds.includes(entry.id)}
                    onchange={() => toggleEntry(entry.id)}
                  />
                  <span>{entry.name}</span>
                  <small>{entry.category}</small>
                </label>
              </li>
            {/each}
          </ul>
        {/if}
      </section>

      <section>
        <h4>人物補足</h4>
        {#if bible.characterNotes.length === 0}
          <p>人物補足がありません。</p>
        {:else}
          <ul>
            {#each bible.characterNotes as note (note.characterId)}
              <li>
                <label>
                  <input
                    type="checkbox"
                    checked={selection.characterIds.includes(note.characterId)}
                    onchange={() => toggleCharacter(note.characterId)}
                  />
                  <span>{characterLabels.get(note.characterId) ?? note.characterId}</span>
                  {#if note.secret.trim()}
                    <small class="sensitive">秘密</small>
                  {/if}
                </label>
              </li>
            {/each}
          </ul>
        {/if}
      </section>

      <section>
        <h4>シーン補足</h4>
        {#if bible.sceneNotes.length === 0}
          <p>シーン補足がありません。</p>
        {:else}
          <ul>
            {#each bible.sceneNotes as note (note.sceneId)}
              <li>
                <label>
                  <input
                    type="checkbox"
                    checked={selection.sceneIds.includes(note.sceneId)}
                    onchange={() => toggleScene(note.sceneId)}
                  />
                  <span>{sceneLabels.get(note.sceneId) ?? note.sceneId}</span>
                  {#if note.foreshadowing.trim()}
                    <small class="sensitive">伏線</small>
                  {/if}
                </label>
              </li>
            {/each}
          </ul>
        {/if}
      </section>
    </div>
  {/if}
</div>
