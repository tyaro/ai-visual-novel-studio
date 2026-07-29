<script lang="ts">
  import type { WorkspaceViewMode } from "../workspace/layout";

  export let mode: WorkspaceViewMode;
  export let assetsCollapsed: boolean;
  export let onmodechange: (mode: WorkspaceViewMode) => void;
  export let onassetschange: (collapsed: boolean) => void;

  const modes: Array<{
    id: WorkspaceViewMode;
    label: string;
    icon: string;
    title: string;
  }> = [
    {
      id: "split",
      label: "分割",
      icon: "◫",
      title: "制作EditorとRuntimeを並べて表示",
    },
    {
      id: "editor",
      label: "制作集中",
      icon: "▤",
      title: "制作Editorを広く表示",
    },
    {
      id: "runtime",
      label: "試遊集中",
      icon: "▶",
      title: "Runtime Previewを広く表示",
    },
  ];
</script>

<div class="workspace-view-controls" role="toolbar" aria-label="ワークスペース表示">
  <span class="toolbar-label">表示</span>
  <div class="view-mode-group" role="group" aria-label="表示比率">
    {#each modes as option (option.id)}
      <button
        class:active={mode === option.id}
        type="button"
        aria-pressed={mode === option.id}
        title={option.title}
        onclick={() => onmodechange(option.id)}
      >
        <span aria-hidden="true">{option.icon}</span>
        {option.label}
      </button>
    {/each}
  </div>
  <span class="toolbar-divider" aria-hidden="true"></span>
  <button
    class="assets-toggle"
    class:active={assetsCollapsed}
    type="button"
    aria-controls="assets-library"
    aria-expanded={!assetsCollapsed}
    aria-pressed={assetsCollapsed}
    title={assetsCollapsed
      ? "Asset Libraryを表示"
      : "Asset Libraryを折り畳む"}
    onclick={() => onassetschange(!assetsCollapsed)}
  >
    <span aria-hidden="true">{assetsCollapsed ? "⌄" : "⌃"}</span>
    {assetsCollapsed ? "Assetsを表示" : "Assetsを折り畳む"}
  </button>
</div>

<style>
  .workspace-view-controls {
    min-height: 50px;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 7px 28px;
    border-bottom: 1px solid var(--line);
    background: #101117;
  }
  .toolbar-label {
    color: var(--text-subtle);
    font-size: 10px;
    font-weight: 700;
    letter-spacing: .12em;
    text-transform: uppercase;
  }
  .view-mode-group {
    display: flex;
    align-items: center;
    gap: 3px;
    padding: 3px;
    border: 1px solid var(--line);
    border-radius: 9px;
    background: rgba(255, 255, 255, .018);
  }
  button {
    min-height: 36px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    padding: 0 11px;
    border: 1px solid transparent;
    border-radius: 7px;
    color: var(--text-muted);
    background: transparent;
    cursor: pointer;
    font-size: 11px;
    font-weight: 600;
  }
  button:hover {
    color: #d2cdef;
    background: rgba(141, 124, 255, .08);
  }
  button.active {
    border-color: rgba(141, 124, 255, .25);
    color: #ece9ff;
    background: rgba(124, 106, 226, .16);
  }
  button > span {
    color: #9d91e7;
    font-size: 12px;
  }
  .toolbar-divider {
    width: 1px;
    height: 24px;
    margin-left: auto;
    background: var(--line);
  }
  .assets-toggle {
    border-color: var(--line);
    background: rgba(255, 255, 255, .018);
  }
  @media (max-width: 620px) {
    .workspace-view-controls {
      align-items: stretch;
      flex-wrap: wrap;
      padding: 7px 16px;
    }
    .toolbar-label,
    .toolbar-divider {
      display: none;
    }
    .view-mode-group {
      flex: 1 1 auto;
      overflow-x: auto;
    }
    .view-mode-group button {
      flex: 1 0 auto;
    }
    .assets-toggle {
      flex: 1 0 auto;
    }
  }
</style>
