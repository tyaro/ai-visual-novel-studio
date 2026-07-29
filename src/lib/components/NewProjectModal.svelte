<script lang="ts">
  import { modalFocus } from "../accessibility/modal-focus";
  import { getStudioCapabilities } from "../project/capabilities";

  export let visible = false;
  export let title = "";
  export let parentPath = "";
  export let native = false;
  export let busy = false;
  export let error = "";
  export let onclose: () => void;
  export let onchoose: () => void;
  export let oncreate: () => void;

  $: capabilities = getStudioCapabilities(native);

  function handleSubmit(event: SubmitEvent): void {
    event.preventDefault();
    if (title.trim() && parentPath && !busy) oncreate();
  }
</script>

{#if visible}
  <div class="modal-backdrop" role="presentation" onclick={(event) => event.target === event.currentTarget && !busy && onclose()}>
    <div
      class="project-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-project-title"
      use:modalFocus={{ onEscape: () => !busy && onclose() }}
    >
      <form onsubmit={handleSubmit}>
        <div class="modal-icon" aria-hidden="true">✦</div>
        <p class="section-kicker">NEW PROJECT</p>
        <h2 id="new-project-title">新しい物語をはじめる</h2>
        <p class="modal-description">{capabilities.newProjectDescription}</p>

        <label class="field-label" for="project-title">作品名</label>
        <input id="project-title" class="text-field" bind:value={title} placeholder="例：夏空メモリーズ" autocomplete="off" data-modal-initial-focus />

        <label class="field-label" for="project-parent">{capabilities.projectStorageLabel}</label>
        <div class="path-field">
          <input id="project-parent" class="text-field" bind:value={parentPath} readonly placeholder="保存先フォルダを選択" />
          <button type="button" onclick={onchoose} disabled={busy}>{native ? "選択" : "デモ"}</button>
        </div>
        {#if parentPath}
          <p class="folder-preview">作成先: {parentPath}<span>/</span>{title.trim() || "作品名"}</p>
        {/if}
        <p class:demo={!native} class="storage-notice">{capabilities.storageNotice}</p>
        {#if error}<p class="form-error" role="alert">{error}</p>{/if}

        <div class="modal-actions">
          <button class="button ghost" type="button" onclick={onclose} disabled={busy}>キャンセル</button>
          <button class="button primary" type="submit" disabled={busy || !title.trim() || !parentPath}>
            {busy ? "作成中…" : "プロジェクトを作成"}
          </button>
        </div>
      </form>
    </div>
  </div>
{/if}
