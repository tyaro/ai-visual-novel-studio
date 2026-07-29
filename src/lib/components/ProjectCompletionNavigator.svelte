<script lang="ts">
  import type {
    ProjectCompletionState,
    ProjectCompletionStep,
    ProjectCompletionStepId,
  } from "../guided/project-completion";

  export let state: ProjectCompletionState;
  export let onstep: (stepId: ProjectCompletionStepId) => void;

  $: currentStep =
    state.steps.find((step) => step.id === state.currentStepId) ?? null;

  function statusSymbol(step: ProjectCompletionStep): string {
    if (step.status === "complete") return "✓";
    return step.status === "current" ? "●" : "○";
  }

  function statusLabel(step: ProjectCompletionStep): string {
    if (step.status === "complete") return "完了";
    return step.status === "current" ? "次の作業" : "未完了";
  }
</script>

<section class="completion-navigator" aria-labelledby="completion-title">
  <header>
    <div>
      <p>PROJECT JOURNEY</p>
      <h2 id="completion-title">作品完成ガイド</h2>
    </div>
    <span
      class="completion-count"
      role="progressbar"
      aria-label="作品完成ガイドの進捗"
      aria-valuemin="0"
      aria-valuemax={state.totalCount}
      aria-valuenow={state.completedCount}
    >
      {state.completedCount} / {state.totalCount}
    </span>
  </header>

  <div class="completion-steps">
    {#each state.steps as step (step.id)}
      <button
        type="button"
        class:complete={step.status === "complete"}
        class:current={step.status === "current"}
        aria-current={step.status === "current" ? "step" : undefined}
        aria-label={`${step.label}: ${statusLabel(step)}`}
        onclick={() => onstep(step.id)}
      >
        <span aria-hidden="true">{statusSymbol(step)}</span>
        <strong>{step.label}</strong>
      </button>
    {/each}
  </div>

  <div class="completion-next">
    {#if currentStep}
      <p><strong>次の作業:</strong> {currentStep.description}</p>
      <button type="button" onclick={() => onstep(currentStep.id)}>
        {currentStep.actionLabel}
        <span aria-hidden="true">→</span>
      </button>
    {:else}
      <p class="all-complete">
        <strong>最小構成の確認完了</strong>
        作品を広げるか、Buildして配布状態を確認できます。
      </p>
      <button type="button" onclick={() => onstep("build")}>
        Buildを確認
        <span aria-hidden="true">→</span>
      </button>
    {/if}
  </div>
</section>

<style>
  .completion-navigator {
    display: grid;
    gap: 7px;
    padding: 9px 12px 10px;
    border-bottom: 1px solid var(--line);
    background:
      linear-gradient(90deg, rgba(124, 106, 226, 0.08), transparent 58%),
      #15161f;
  }

  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }

  header p {
    margin: 0 0 2px;
    color: #746aa8;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.14em;
  }

  header h2 {
    margin: 0;
    font-size: 14px;
    font-weight: 650;
  }

  .completion-count {
    min-width: 42px;
    padding: 4px 7px;
    border: 1px solid rgba(141, 124, 255, 0.18);
    border-radius: 99px;
    color: #b9b0ec;
    background: rgba(124, 106, 226, 0.08);
    text-align: center;
    font-size: 10px;
    font-weight: 700;
  }

  .completion-steps {
    display: grid;
    grid-template-columns: repeat(6, minmax(54px, 1fr));
    gap: 4px;
  }

  .completion-steps button {
    min-width: 0;
    min-height: 48px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    padding: 4px 5px;
    border: 1px solid rgba(255, 255, 255, 0.06);
    border-radius: 6px;
    color: var(--text-subtle);
    background: rgba(255, 255, 255, 0.018);
    cursor: pointer;
  }

  .completion-steps button:hover {
    color: #c5c1da;
    border-color: rgba(141, 124, 255, 0.25);
  }

  .completion-steps button.complete {
    color: #88cba6;
    border-color: rgba(80, 176, 125, 0.16);
    background: rgba(70, 161, 112, 0.06);
  }

  .completion-steps button.current {
    color: #e1dcff;
    border-color: rgba(141, 124, 255, 0.4);
    background: rgba(124, 106, 226, 0.16);
    box-shadow: inset 0 0 0 1px rgba(141, 124, 255, 0.08);
  }

  .completion-steps span {
    flex: 0 0 auto;
    font-size: 10px;
  }

  .completion-steps strong {
    min-width: 0;
    line-height: 1.25;
    text-align: center;
    font-size: 11px;
    font-weight: 600;
  }

  .completion-next {
    min-height: 36px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }

  .completion-next p {
    min-width: 0;
    margin: 0;
    overflow: hidden;
    color: var(--text-muted);
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 11px;
  }

  .completion-next p strong {
    color: #c2b9f2;
    font-weight: 600;
  }

  .completion-next p.all-complete strong {
    margin-right: 5px;
    color: #8fd0ac;
  }

  .completion-next > button {
    flex: 0 0 auto;
    min-height: 36px;
    padding: 0 11px;
    border: 1px solid rgba(141, 124, 255, 0.28);
    border-radius: 6px;
    color: #d7d1fa;
    background: rgba(124, 106, 226, 0.12);
    cursor: pointer;
    font-size: 11px;
    font-weight: 600;
  }

  .completion-next > button:hover {
    border-color: rgba(141, 124, 255, 0.48);
    background: rgba(124, 106, 226, 0.2);
  }

  .completion-next > button span {
    margin-left: 4px;
  }

  @media (max-width: 760px) {
    .completion-steps {
      grid-template-columns: repeat(3, minmax(74px, 1fr));
    }
  }
</style>
