<script lang="ts">
  import { modalFocus } from "../accessibility/modal-focus";

  export let visible = false;
  export let label = "";
  export let canApply = false;
  export let busy = false;
  export let onapply: () => void;
  export let ondiscard: () => void;
  export let onstay: () => void;
</script>

{#if visible}
  <div class="draft-guard-backdrop" role="presentation">
    <div
      class="draft-guard-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="draft-guard-title"
      aria-describedby="draft-guard-description"
      use:modalFocus={{ onEscape: () => !busy && onstay() }}
    >
      <div class="draft-guard-symbol" aria-hidden="true">✎</div>
      <p class="eyebrow">UNAPPLIED DRAFT</p>
      <h2 id="draft-guard-title">未適用の変更があります</h2>
      <p id="draft-guard-description">
        {label}の変更を、移動する前にどう扱うか選んでください。
      </p>
      {#if !canApply}
        <p class="draft-guard-error">
          入力内容にエラーがあるため適用できません。破棄するか編集を続けてください。
        </p>
      {/if}
      <div class="draft-guard-actions">
        <button type="button" class="stay" onclick={onstay} disabled={busy} data-modal-initial-focus>
          編集を続ける
        </button>
        <button type="button" class="discard" onclick={ondiscard} disabled={busy}>
          破棄して移動
        </button>
        <button
          type="button"
          class="apply"
          onclick={onapply}
          disabled={busy || !canApply}
        >
          {busy ? "処理中…" : "適用して移動"}
        </button>
      </div>
    </div>
  </div>
{/if}

<style>
  .draft-guard-backdrop {
    position: fixed;
    z-index: 80;
    inset: 0;
    display: grid;
    place-items: center;
    padding: 22px;
    background: rgba(7, 8, 13, .78);
    backdrop-filter: blur(9px);
  }
  .draft-guard-modal {
    width: min(470px, 100%);
    padding: 27px;
    border: 1px solid rgba(240, 187, 114, .22);
    border-radius: 15px;
    background:
      radial-gradient(circle at 88% 5%, rgba(240, 187, 114, .09), transparent 13rem),
      #181922;
    box-shadow: 0 24px 70px rgba(0, 0, 0, .5);
  }
  .draft-guard-symbol {
    width: 39px;
    height: 39px;
    display: grid;
    place-items: center;
    margin-bottom: 14px;
    border-radius: 11px;
    color: #f1c27f;
    background: rgba(240, 187, 114, .11);
    font-size: 17px;
  }
  .eyebrow {
    margin: 0 0 5px;
    color: #a58d6d;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: .17em;
  }
  h2 {
    margin: 0;
    font-size: 18px;
  }
  #draft-guard-description {
    margin: 11px 0 0;
    color: #9b9eaa;
    font-size: 12px;
    line-height: 1.7;
  }
  .draft-guard-error {
    margin: 13px 0 0;
    padding: 9px 11px;
    border-radius: 8px;
    color: #e8b0b0;
    background: rgba(173, 65, 65, .12);
    font-size: 11px;
    line-height: 1.55;
  }
  .draft-guard-actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 24px;
  }
  button {
    min-height: 36px;
    padding: 0 13px;
    border: 1px solid var(--line);
    border-radius: 8px;
    color: #b8bbc6;
    background: #20212b;
    cursor: pointer;
    font-size: 12px;
    font-weight: 600;
  }
  button:disabled {
    opacity: .42;
    cursor: not-allowed;
  }
  button.stay {
    margin-right: auto;
    background: transparent;
  }
  button.discard {
    color: #dc9d9d;
    border-color: rgba(214, 111, 111, .18);
    background: rgba(172, 68, 68, .08);
  }
  button.apply {
    color: white;
    border-color: transparent;
    background: #7767df;
  }
</style>
