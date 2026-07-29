<script lang="ts">
  import type { Project } from "../domain/types";
  import {
    createEmptyProjectFocusSelection,
    isProjectFocusSelectionEmpty,
    summarizeProjectFocusSelection,
    type ProjectFocusSelection,
  } from "../ai/project-focus";

  /** 対象 Project。 */
  export let project: Project;
  /** 現在のフォーカス選択。 */
  export let selection: ProjectFocusSelection = createEmptyProjectFocusSelection();
  /** 選択変更コールバック。 */
  export let onchange: (next: ProjectFocusSelection) => void = () => {};

  let expanded = false;

  $: empty = isProjectFocusSelectionEmpty(selection);
  $: summary = summarizeProjectFocusSelection(project, selection);

  /** シーン選択を切り替える。 */
  function toggleScene(sceneId: string): void {
    const next = structuredClone(selection);
    next.sceneIds = toggleId(next.sceneIds, sceneId);
    onchange(next);
  }

  /** 追加人物選択を切り替える。 */
  function toggleCharacter(characterId: string): void {
    const next = structuredClone(selection);
    next.characterIds = toggleId(next.characterIds, characterId);
    onchange(next);
  }

  /** 選択をすべて解除する。 */
  function clearSelection(): void {
    onchange(createEmptyProjectFocusSelection());
  }

  function toggleId(ids: string[], id: string): string[] {
    return ids.includes(id) ? ids.filter((value) => value !== id) : [...ids, id];
  }
</script>

<div class="bible-context-picker project-focus-picker">
  <div class="bible-context-summary">
    <button
      type="button"
      class="bible-context-toggle"
      aria-expanded={expanded}
      onclick={() => (expanded = !expanded)}
    >
      <strong>送信するシーンを絞る</strong>
      <span>{summary}</span>
    </button>
    {#if !empty}
      <button type="button" class="bible-context-clear" onclick={clearSelection}>
        解除
      </button>
    {/if}
  </div>

  {#if expanded}
    <div class="bible-context-panels" role="group" aria-label="AIへ送るシーン範囲">
      <section>
        <h4>シーン</h4>
        {#if project.story.scenes.length === 0}
          <p>シーンがありません。</p>
        {:else}
          <ul>
            {#each project.story.scenes as scene (scene.id)}
              <li>
                <label>
                  <input
                    type="checkbox"
                    checked={selection.sceneIds.includes(scene.id)}
                    onchange={() => toggleScene(scene.id)}
                  />
                  <span>{scene.title}</span>
                  {#if project.story.startSceneId === scene.id}
                    <small>開始</small>
                  {/if}
                </label>
              </li>
            {/each}
          </ul>
        {/if}
      </section>

      <section>
        <h4>追加キャラクター</h4>
        <p>シーンを選んだときだけ反映されます。</p>
        {#if project.characters.length === 0}
          <p>キャラクターがありません。</p>
        {:else}
          <ul>
            {#each project.characters as character (character.id)}
              <li>
                <label>
                  <input
                    type="checkbox"
                    checked={selection.characterIds.includes(character.id)}
                    onchange={() => toggleCharacter(character.id)}
                  />
                  <span>{character.name}</span>
                  <small>{character.role}</small>
                </label>
              </li>
            {/each}
          </ul>
        {/if}
      </section>
    </div>
  {/if}
</div>
