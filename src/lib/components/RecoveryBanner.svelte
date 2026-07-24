<script lang="ts">
  export let savedAt: string;
  export let busy = false;
  export let onrecover: () => void;
  export let ondiscard: () => void;

  $: formattedTime = new Intl.DateTimeFormat("ja-JP", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(savedAt));
</script>

<aside class="recovery-banner" aria-label="自動保存の復旧">
  <div class="recovery-symbol" aria-hidden="true">↻</div>
  <div>
    <strong>未保存の編集内容が見つかりました</strong>
    <span>{formattedTime} の自動保存から作業を再開できます。</span>
  </div>
  <div class="recovery-actions">
    <button class="button ghost" type="button" onclick={ondiscard} disabled={busy}>破棄</button>
    <button class="button primary" type="button" onclick={onrecover} disabled={busy}>{busy ? "処理中…" : "復旧する"}</button>
  </div>
</aside>
