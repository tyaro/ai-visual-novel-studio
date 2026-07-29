<script lang="ts">
  import { commandLabel, type AiProposalPreview } from "../ai/proposal";

  export let preview: AiProposalPreview;
  export let onapply: () => void;
  export let oncancel: () => void;

  const kindLabels = {
    added: "追加",
    updated: "更新",
    deleted: "削除",
  } as const;
</script>

<section class="ai-proposal-card" aria-label="変更案">
  <div class="ai-proposal-heading">
    <div>
      <span class="proposal-kicker">REVIEW CHANGES</span>
      <h3>制作アシストからの変更案</h3>
    </div>
    <span class="proposal-provider">{preview.proposal.provider} · {preview.proposal.model}</span>
  </div>
  <p class="proposal-summary">{preview.proposal.summary}</p>

  {#if preview.changes.length > 0}
    <ul class="proposal-diff">
      {#each preview.changes as change (`${change.entity}:${change.sceneId ?? ""}:${change.id}:${change.kind}`)}
        <li class:deleted={change.kind === "deleted"}>
          <span class={`diff-kind ${change.kind}`}>{kindLabels[change.kind]}</span>
          <span>
            <strong>{change.label}</strong>
            <small>
              {change.entity}
              {#if change.sceneId}
                · scene {change.sceneId}
              {/if}
              · {change.id}
            </small>
          </span>
        </li>
      {/each}
    </ul>
  {:else}
    <p class="proposal-empty">Projectに差分はありません。</p>
  {/if}

  <details class="proposal-commands">
    <summary>{preview.proposal.commands.length}件のProject Command</summary>
    <ol>
      {#each preview.proposal.commands as command}
        <li><code>{command.type}</code><span>{commandLabel(command)}</span></li>
      {/each}
    </ol>
  </details>

  <div class="proposal-actions">
    <button class="button ghost" type="button" onclick={oncancel}>破棄</button>
    <button
      class="button primary"
      type="button"
      onclick={onapply}
      disabled={preview.changes.length === 0}
    >
      変更を適用
    </button>
  </div>
</section>
