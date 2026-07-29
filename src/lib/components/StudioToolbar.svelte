<script lang="ts">
  import type { StudioCapabilities } from "../project/capabilities";
  import {
    getSaveStateLabel,
    type StudioAutosaveState,
    type StudioBusyAction,
  } from "../studio/studio-toolbar";

  export let projectTitle: string;
  export let projectRootPath: string | null;
  export let capabilities: StudioCapabilities;
  export let busyAction: StudioBusyAction;
  export let autosaveState: StudioAutosaveState;
  export let isDirty: boolean;
  export let buildBusy: boolean;
  export let undoLabel: string | null;
  export let redoLabel: string | null;
  export let onsearch: () => void;
  export let onundo: () => void;
  export let onredo: () => void;
  export let onnewproject: () => void;
  export let onopenproject: () => void;
  export let onsave: () => void;
  export let onbuild: () => void;

  $: saveStateLabel = getSaveStateLabel(
    busyAction,
    autosaveState,
    isDirty,
    projectRootPath !== null,
    capabilities.surface === "desktop",
  );
</script>

<header class="topbar">
  <div class="brand">
    <div class="brand-mark" aria-hidden="true"><span></span></div>
    <div>
      <p class="eyebrow">AI VISUAL NOVEL STUDIO</p>
      <h1>{projectTitle}</h1>
      <span
        class:demo={capabilities.surface === "browser-demo"}
        class="surface-badge"
        title={capabilities.surfaceDescription}
      >{capabilities.surfaceLabel}</span>
      {#if projectRootPath}
        <span class="project-path" title={projectRootPath}>{projectRootPath}</span>
      {/if}
    </div>
  </div>

  <div class="project-actions">
    <span
      class:dirty={isDirty}
      class:error={autosaveState === "error"}
      class="save-state"
    ><i></i> {saveStateLabel}</span>
    <button
      class="project-search-button"
      type="button"
      onclick={onsearch}
      title="プロジェクト横断検索 (Ctrl+K)"
    ><span aria-hidden="true">⌕</span> 検索 <kbd>Ctrl K</kbd></button>
    <div class="history-actions" aria-label="編集履歴">
      <button
        type="button"
        onclick={onundo}
        disabled={!undoLabel || busyAction !== null || buildBusy}
        title={undoLabel
          ? `元に戻す: ${undoLabel} (Ctrl+Z)`
          : "元に戻せる編集はありません"}
        aria-label="元に戻す"
      ><span aria-hidden="true">↶</span> Undo</button>
      <button
        type="button"
        onclick={onredo}
        disabled={!redoLabel || busyAction !== null || buildBusy}
        title={redoLabel
          ? `やり直す: ${redoLabel} (Ctrl+Y / Ctrl+Shift+Z)`
          : "やり直せる編集はありません"}
        aria-label="やり直す"
      ><span aria-hidden="true">↷</span> Redo</button>
    </div>
    <div class="file-actions">
      <button
        class="button ghost"
        type="button"
        onclick={onnewproject}
        disabled={busyAction !== null}
      >新規</button>
      <button
        class="button ghost"
        type="button"
        onclick={onopenproject}
        disabled={busyAction !== null}
      >開く</button>
      <button
        class="button save-button"
        type="button"
        onclick={onsave}
        disabled={busyAction !== null && busyAction !== "save"}
      >保存 <span>Ctrl+S</span></button>
    </div>
    <button
      class="button primary build-button"
      type="button"
      onclick={onbuild}
      disabled={busyAction !== null || buildBusy}
      aria-label={capabilities.windowsBuildAvailable
        ? "Build"
        : "Build（デスクトップ版）"}
      title={capabilities.windowsBuildAvailable
        ? "Windows向け作品フォルダを生成"
        : "Windows Buildはデスクトップ版で利用できます"}
    >Build{#if !capabilities.windowsBuildAvailable}<span>Desktop</span>{/if}</button>
  </div>
</header>
