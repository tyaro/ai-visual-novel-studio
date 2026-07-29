<script lang="ts">
  import type { StudioStoryBible } from "../bible/types";
  import type { Project } from "../domain/types";
  import {
    searchProject,
    type ProjectSearchResult,
  } from "../search/project-search";

  export let visible = false;
  export let project: Project;
  export let bible: StudioStoryBible;
  export let onclose: () => void;
  export let onselect: (result: ProjectSearchResult) => void;

  let query = "";
  let selectedIndex = 0;
  let searchInput: HTMLInputElement;
  let wasVisible = false;

  $: results = searchProject(project, bible, query);
  $: if (selectedIndex >= results.length) {
    selectedIndex = Math.max(0, results.length - 1);
  }
  $: if (visible && !wasVisible) {
    query = "";
    selectedIndex = 0;
    queueMicrotask(() => searchInput?.focus());
  }
  $: wasVisible = visible;

  function choose(result: ProjectSearchResult): void {
    onselect(result);
  }

  function handleKeydown(event: KeyboardEvent): void {
    if (event.key === "Escape") {
      event.preventDefault();
      onclose();
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (results.length) {
        selectedIndex = (selectedIndex + 1) % results.length;
      }
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (results.length) {
        selectedIndex =
          (selectedIndex - 1 + results.length) % results.length;
      }
      return;
    }
    if (event.key === "Enter" && results[selectedIndex]) {
      event.preventDefault();
      choose(results[selectedIndex]);
    }
  }
</script>

{#if visible}
  <div
    class="search-backdrop"
    role="presentation"
    onclick={(event) => {
      if (event.target === event.currentTarget) onclose();
    }}
    onkeydown={(event) => event.key === "Escape" && onclose()}
  >
    <div
      class="search-modal"
      role="dialog"
      aria-modal="true"
      aria-label="プロジェクト横断検索"
    >
      <header>
        <span aria-hidden="true">⌕</span>
        <input
          bind:this={searchInput}
          bind:value={query}
          onkeydown={handleKeydown}
          aria-label="プロジェクトを横断検索"
          placeholder="キャラクター、シーン本文、変数、設定資料を検索"
          autocomplete="off"
        />
        <kbd>ESC</kbd>
      </header>

      <div class="search-results" role="listbox" aria-label="検索結果">
        {#if !query.trim()}
          <div class="search-empty">
            <strong>Project全体から探す</strong>
            <span>空白で区切ると複数の語をすべて含む項目を検索します。</span>
          </div>
        {:else if results.length === 0}
          <div class="search-empty">
            <strong>一致する項目はありません</strong>
            <span>語句を短くするか、別の表記を試してください。</span>
          </div>
        {:else}
          {#each results as result, index (result.id)}
            <button
              class:selected={index === selectedIndex}
              type="button"
              role="option"
              aria-selected={index === selectedIndex}
              onmouseenter={() => (selectedIndex = index)}
              onclick={() => choose(result)}
            >
              <span class="result-kind">{result.kindLabel}</span>
              <span class="result-body">
                <strong>{result.title}</strong>
                <small>{result.snippet}</small>
              </span>
              <span class="result-location">{result.location}<i>↗</i></span>
            </button>
          {/each}
        {/if}
      </div>

      <footer>
        <span><kbd>↑</kbd><kbd>↓</kbd> 選択</span>
        <span><kbd>Enter</kbd> 開く</span>
        {#if results.length}<em>{results.length}件</em>{/if}
      </footer>
    </div>
  </div>
{/if}

<style>
  .search-backdrop {
    position: fixed;
    z-index: 40;
    inset: 0;
    display: grid;
    place-items: start center;
    padding: 11vh 20px 20px;
    background: rgba(5, 6, 10, 0.72);
    backdrop-filter: blur(8px);
  }
  .search-modal {
    width: min(680px, 100%);
    overflow: hidden;
    border: 1px solid rgba(255, 255, 255, 0.13);
    border-radius: 15px;
    background: linear-gradient(155deg, #1b1c27, #12131b);
    box-shadow: 0 28px 90px rgba(0, 0, 0, 0.58);
  }
  header {
    display: grid;
    grid-template-columns: auto 1fr auto;
    align-items: center;
    gap: 11px;
    min-height: 58px;
    padding: 0 16px;
    border-bottom: 1px solid var(--line);
  }
  header > span {
    color: #a89cf4;
    font-size: 22px;
  }
  input {
    width: 100%;
    border: 0;
    outline: 0;
    color: #f1f1f7;
    background: transparent;
    font: inherit;
    font-size: 13px;
  }
  input::placeholder {
    color: var(--text-subtle);
  }
  kbd {
    padding: 3px 5px;
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 5px;
    color: var(--text-subtle);
    background: rgba(255, 255, 255, 0.04);
    font-family: inherit;
    font-size: 10px;
  }
  .search-results {
    max-height: min(56vh, 480px);
    overflow: auto;
    padding: 7px;
  }
  .search-results button {
    width: 100%;
    min-height: 52px;
    display: grid;
    grid-template-columns: 82px minmax(0, 1fr) 145px;
    align-items: center;
    gap: 11px;
    padding: 10px 11px;
    border: 1px solid transparent;
    border-radius: 9px;
    color: inherit;
    background: transparent;
    text-align: left;
    cursor: pointer;
  }
  .search-results button.selected {
    border-color: rgba(141, 124, 255, 0.22);
    background: rgba(124, 106, 226, 0.13);
  }
  .result-kind {
    overflow: hidden;
    color: #9488da;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .result-body {
    min-width: 0;
  }
  .result-body strong,
  .result-body small {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .result-body strong {
    color: #dddde6;
    font-size: 12px;
  }
  .result-body small {
    margin-top: 3px;
    color: var(--text-subtle);
    font-size: 10px;
  }
  .result-location {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 7px;
    overflow: hidden;
    color: var(--text-subtle);
    font-size: 10px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .result-location i {
    color: #8f83d7;
    font-style: normal;
  }
  .search-empty {
    min-height: 180px;
    display: grid;
    place-items: center;
    align-content: center;
    gap: 6px;
    color: var(--text-subtle);
    text-align: center;
  }
  .search-empty strong {
    color: #a7a9b5;
    font-size: 11px;
  }
  .search-empty span {
    font-size: 10px;
  }
  footer {
    min-height: 38px;
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 0 15px;
    border-top: 1px solid var(--line);
    color: var(--text-subtle);
    font-size: 10px;
  }
  footer kbd {
    margin-right: 3px;
  }
  footer em {
    margin-left: auto;
    color: #8176bf;
    font-style: normal;
  }
  @media (max-width: 620px) {
    .search-backdrop {
      padding: 7vh 10px 10px;
    }
    .search-results button {
      grid-template-columns: 65px minmax(0, 1fr);
    }
    .result-location {
      display: none;
    }
  }
</style>
