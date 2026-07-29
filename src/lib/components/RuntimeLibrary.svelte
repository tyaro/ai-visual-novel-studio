<script lang="ts">
  import { modalFocus } from "../accessibility/modal-focus";
  import type {
    Project,
    RuntimeSaveSummary,
    RuntimeState,
  } from "../domain/types";
  import {
    MANUAL_SAVE_SLOTS,
    QUICK_SAVE_SLOT,
    runtimeSaveBySlot,
  } from "../runtime/saves";

  export let project: Project;
  export let state: RuntimeState | null;
  export let summaries: RuntimeSaveSummary[];
  export let initialTab: "save" | "load" | "backlog";
  export let busy: boolean;
  export let canSave: boolean;
  export let onclose: () => void;
  export let onsave: (slot: string) => void | Promise<void>;
  export let onload: (slot: string) => void | Promise<void>;
  export let ondelete: (slot: string) => void | Promise<void>;

  let activeTab = initialTab;

  const slots = [QUICK_SAVE_SLOT, ...MANUAL_SAVE_SLOTS];

  function slotLabel(slot: string): string {
    return slot === QUICK_SAVE_SLOT
      ? "Quick Save"
      : `Save ${Number(slot.split("-")[1])}`;
  }

  function sceneLabel(sceneId: string | undefined): string {
    if (!sceneId) return "Scene不明";
    return (
      project.story.scenes.find((scene) => scene.id === sceneId)?.title ??
      `不明なScene (${sceneId})`
    );
  }

  function speakerLabel(characterId: string | undefined): string {
    if (!characterId) return "Narration";
    return (
      project.characters.find((character) => character.id === characterId)
        ?.name ?? "不明な話者"
    );
  }

  function savedAtLabel(value: string | undefined): string {
    if (!value) return "日時不明";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "日時不明";
    return new Intl.DateTimeFormat(project.settings.locale || "ja-JP", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).format(date);
  }

  function saveTo(slot: string, summary: RuntimeSaveSummary | undefined): void {
    if (
      summary &&
      !window.confirm(
        `${slotLabel(slot)}を現在の進行で上書きしますか？`,
      )
    ) {
      return;
    }
    void onsave(slot);
  }

  function deleteSlot(
    slot: string,
    summary: RuntimeSaveSummary | undefined,
  ): void {
    if (
      !summary ||
      !window.confirm(`${slotLabel(slot)}を削除しますか？`)
    ) {
      return;
    }
    void ondelete(slot);
  }
</script>

<div class="runtime-library-backdrop" role="presentation">
  <div
    class="runtime-library"
    role="dialog"
    aria-modal="true"
    aria-label="RuntimeセーブとBacklog"
    use:modalFocus={{
      onEscape: onclose,
      initialFocus: '[role="tab"][aria-selected="true"]',
    }}
  >
    <header>
      <div>
        <span>RUNTIME LIBRARY</span>
        <h2>進行と履歴</h2>
      </div>
      <button type="button" onclick={onclose} aria-label="Runtimeライブラリを閉じる">×</button>
    </header>

    <div class="library-tabs" role="tablist" aria-label="Runtimeライブラリの表示">
      <button
        class:active={activeTab === "save"}
        type="button"
        role="tab"
        aria-selected={activeTab === "save"}
        onclick={() => (activeTab = "save")}
      >Save</button>
      <button
        class:active={activeTab === "load"}
        type="button"
        role="tab"
        aria-selected={activeTab === "load"}
        onclick={() => (activeTab = "load")}
      >Load</button>
      <button
        class:active={activeTab === "backlog"}
        type="button"
        role="tab"
        aria-selected={activeTab === "backlog"}
        onclick={() => (activeTab = "backlog")}
      >Backlog ({state?.history.length ?? 0})</button>
    </div>

    <div class="library-content">
      {#if activeTab === "backlog"}
        <div class="backlog-list" aria-label="全文Backlog">
          {#each state?.history ?? [] as entry, index (`${entry.sceneId}:${entry.nodeId}:${index}`)}
            <article>
              <div>
                <span>{String(index + 1).padStart(3, "0")}</span>
                <strong>{speakerLabel(entry.characterId)}</strong>
                <small>{sceneLabel(entry.sceneId)}</small>
              </div>
              <p>{entry.text}</p>
            </article>
          {:else}
            <div class="empty-library">
              <span>≡</span>
              <strong>表示できる履歴がありません</strong>
              <p>本文を読み進めると、ここへ古い順に記録されます。</p>
            </div>
          {/each}
        </div>
      {:else}
        <div class="save-list">
          {#each slots as slot}
            {@const summary = runtimeSaveBySlot(summaries, slot)}
            <article class:invalid={summary?.status === "invalid"}>
              <div class="slot-number">
                {slot === QUICK_SAVE_SLOT ? "Q" : slot.split("-")[1]}
              </div>
              <div class="slot-details">
                <strong>{slotLabel(slot)}</strong>
                {#if summary?.status === "ready"}
                  <span>{sceneLabel(summary.currentSceneId)}</span>
                  <small>
                    {savedAtLabel(summary.savedAt)} ·
                    {summary.historyCount ?? 0} entries
                  </small>
                {:else if summary?.status === "invalid"}
                  <span>読込不可</span>
                  <small>{summary.errorMessage ?? "セーブデータが破損しています。"}</small>
                {:else}
                  <span>Empty</span>
                  <small>保存データはありません。</small>
                {/if}
              </div>
              <div class="slot-actions">
                {#if activeTab === "save"}
                  <button
                    type="button"
                    onclick={() => saveTo(slot, summary)}
                    disabled={!state || !canSave || busy}
                  >
                    {summary ? "上書き" : "保存"}
                  </button>
                {:else}
                  <button
                    type="button"
                    onclick={() => void onload(slot)}
                    disabled={summary?.status !== "ready" || busy}
                  >読込</button>
                {/if}
                {#if summary}
                  <button
                    class="delete"
                    type="button"
                    onclick={() => deleteSlot(slot, summary)}
                    disabled={busy}
                    aria-label={`${slotLabel(slot)}を削除`}
                  >削除</button>
                {/if}
              </div>
            </article>
          {/each}
        </div>
      {/if}
    </div>
  </div>
</div>

<style>
  .runtime-library-backdrop { position: fixed; z-index: 100; inset: 0; display: grid; place-items: center; padding: 24px; color: #eceaf3; background: rgba(7,7,12,.76); backdrop-filter: blur(10px); }
  .runtime-library { width: min(760px, 100%); max-height: min(780px, calc(100vh - 48px)); display: grid; grid-template-rows: auto auto 1fr; overflow: hidden; border: 1px solid rgba(255,255,255,.13); border-radius: 15px; background: #171721; box-shadow: 0 30px 90px rgba(0,0,0,.45); }
  header { display: flex; align-items: center; justify-content: space-between; padding: 18px 20px; border-bottom: 1px solid rgba(255,255,255,.08); }
  header span { color: #8278bb; font-size: 10px; font-weight: 700; letter-spacing: .2em; }
  header h2 { margin: 4px 0 0; font-size: 16px; }
  header button { width: 36px; height: 36px; border: 1px solid var(--line); border-radius: 50%; color: #c0bdc9; background: transparent; cursor: pointer; }
  .library-tabs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 5px; padding: 9px 12px; border-bottom: 1px solid rgba(255,255,255,.08); }
  .library-tabs button { min-height: 36px; border: 1px solid transparent; border-radius: 7px; color: var(--text-subtle); background: transparent; cursor: pointer; font-size: 11px; }
  .library-tabs button.active { color: #d9d4f5; border-color: rgba(125,109,218,.25); background: rgba(125,109,218,.12); }
  .library-content { min-height: 0; overflow: auto; padding: 13px; }
  .save-list, .backlog-list { display: grid; gap: 8px; }
  .save-list article { display: grid; grid-template-columns: 34px minmax(0, 1fr) auto; align-items: center; gap: 11px; min-height: 72px; padding: 10px 11px; border: 1px solid rgba(255,255,255,.075); border-radius: 10px; background: rgba(255,255,255,.025); }
  .save-list article.invalid { border-color: rgba(202,82,88,.2); background: rgba(202,82,88,.045); }
  .slot-number { width: 34px; height: 34px; display: grid; place-items: center; border-radius: 9px; color: #aaa1e0; background: rgba(124,106,226,.13); font-size: 10px; font-weight: 700; }
  .slot-details { min-width: 0; display: grid; gap: 3px; }
  .slot-details strong, .slot-details span, .slot-details small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .slot-details strong { color: #d8d6e0; font-size: 10px; }
  .slot-details span { color: #aaaab6; font-size: 11px; }
  .slot-details small { color: var(--text-subtle); font-size: 10px; }
  .slot-actions { display: flex; gap: 5px; }
  .slot-actions button { min-width: 56px; min-height: 36px; padding: 0 9px; border: 1px solid rgba(124,106,226,.32); border-radius: 7px; color: #d0c9f2; background: rgba(124,106,226,.11); cursor: pointer; font-size: 11px; }
  .slot-actions button.delete { min-width: 42px; color: #b98b8e; border-color: rgba(194,77,82,.15); background: rgba(194,77,82,.055); }
  .slot-actions button:disabled { opacity: .32; cursor: default; }
  .backlog-list article { padding: 13px 14px; border: 1px solid rgba(255,255,255,.065); border-radius: 10px; background: rgba(255,255,255,.022); }
  .backlog-list article > div { display: flex; align-items: center; gap: 8px; }
  .backlog-list article > div span { color: #655d91; font-size: 10px; }
  .backlog-list article > div strong { color: #bfb7ea; font-size: 11px; }
  .backlog-list article > div small { margin-left: auto; color: var(--text-subtle); font-size: 10px; }
  .backlog-list p { margin: 8px 0 0; color: #cccad3; font-size: 10px; line-height: 1.8; white-space: pre-wrap; }
  .empty-library { min-height: 260px; display: grid; place-items: center; align-content: center; text-align: center; }
  .empty-library > span { color: #71699b; font-size: 25px; }
  .empty-library strong { margin-top: 9px; color: #b6b4c0; font-size: 11px; }
  .empty-library p { margin: 5px 0 0; color: var(--text-subtle); font-size: 10px; }
  @media (max-width: 560px) {
    .runtime-library-backdrop { padding: 10px; }
    .runtime-library { max-height: calc(100vh - 20px); }
    .save-list article { grid-template-columns: 30px minmax(0, 1fr); }
    .slot-number { width: 30px; height: 30px; }
    .slot-actions { grid-column: 2; }
  }
</style>
