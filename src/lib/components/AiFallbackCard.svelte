<script lang="ts">
  import type { AiFailureRecovery } from "../ai/fallback";

  export let recovery: AiFailureRecovery;
  export let busy = false;
  export let onretry: () => void;
  export let onguide: () => void;
  export let onsettings: () => void;
  export let onclose: () => void;

  const categoryLabels = {
    configuration: "設定",
    unavailable: "接続",
    "invalid-response": "安全性",
    unexpected: "処理",
  } as const;
</script>

<section class="ai-fallback-card" aria-label="AI障害からの復旧">
  <div class="fallback-heading">
    <div>
      <span class="fallback-kicker">SAFE RECOVERY</span>
      <h3>{recovery.plan.title}</h3>
    </div>
    <span class={`fallback-category ${recovery.plan.category}`}>
      {categoryLabels[recovery.plan.category]}
    </span>
  </div>

  <p class="fallback-status">{recovery.plan.statusMessage}</p>
  <p class="fallback-error">{recovery.error.message}</p>

  <div class="retained-request">
    <span>依頼を保持しました · Projectへの変更なし</span>
    <q>{recovery.request.prompt}</q>
  </div>

  <div class="offline-route">
    <span>API不要の復旧経路</span>
    <strong>{recovery.plan.workflowLabel}</strong>
    <p>{recovery.plan.workflowReason}</p>
  </div>

  <div class="fallback-actions">
    <button class="button primary" type="button" onclick={onguide} disabled={busy}>
      {recovery.plan.workflowLabel}
    </button>
    <button class="button ghost" type="button" onclick={onretry} disabled={busy}>
      {busy ? "再試行中…" : "同じ依頼を再試行"}
    </button>
    <button class="button ghost" type="button" onclick={onsettings} disabled={busy}>
      {recovery.plan.settingsRecommended ? "AI設定を確認" : "AI設定"}
    </button>
    <button class="fallback-close" type="button" onclick={onclose} disabled={busy}>
      閉じる
    </button>
  </div>
</section>
