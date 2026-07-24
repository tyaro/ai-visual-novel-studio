<script lang="ts">
  import type { ProjectFinding } from "../domain/inspector";

  export let findings: ProjectFinding[];
  export let onclose: () => void;
  export let onrefresh: () => void;

  $: errors = findings.filter((finding) => finding.severity === "error").length;
  $: warnings = findings.filter((finding) => finding.severity === "warning").length;
  $: information = findings.filter((finding) => finding.severity === "info").length;

  const severityLabels = {
    error: "エラー",
    warning: "注意",
    info: "情報",
  } as const;
</script>

<section class="inspector-card" aria-label="作品検査">
  <div class="inspector-heading">
    <div>
      <span class="proposal-kicker">PROJECT INSPECTOR</span>
      <h3>設定・アセット検査</h3>
    </div>
    <button class="inspector-close" type="button" onclick={onclose} aria-label="検査結果を閉じる">×</button>
  </div>
  <div class="inspection-counts">
    <span class:error={errors > 0}>{errors} エラー</span>
    <span class:warning={warnings > 0}>{warnings} 注意</span>
    <span>{information} 情報</span>
  </div>

  {#if findings.length === 0}
    <div class="inspection-clear"><strong>✓ 問題は見つかりませんでした</strong><span>現在のProjectは検査項目を満たしています。</span></div>
  {:else}
    <ul class="inspection-findings">
      {#each findings as finding (finding.id)}
        <li class={finding.severity}>
          <span class="finding-symbol">{finding.severity === "error" ? "!" : finding.severity === "warning" ? "△" : "i"}</span>
          <span>
            <strong>{finding.target}</strong>
            <small>{finding.message}</small>
          </span>
          <em>{severityLabels[finding.severity]}</em>
        </li>
      {/each}
    </ul>
  {/if}

  <button class="inspection-refresh" type="button" onclick={onrefresh}>↻ 現在のProjectを再検査</button>
</section>
