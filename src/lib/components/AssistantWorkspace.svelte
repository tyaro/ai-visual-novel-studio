<script lang="ts">
  import { CHAT_MESSAGE_MAX_CHARS } from "../ai/conversation";
  import type { ProjectFinding } from "../domain/inspector";
  import type { Project } from "../domain/types";
  import type { StudioStoryBible } from "../bible/types";
  import { GUIDED_WORKFLOWS } from "../guided/workflows";
  import type { AssistantSessionCoordinator } from "../assistant/assistant-session";
  import type { AssistantWorkspaceActions } from "../assistant/assistant-workspace";
  import AiFallbackCard from "./AiFallbackCard.svelte";
  import AiProjectFocusPicker from "./AiProjectFocusPicker.svelte";
  import AiProposalCard from "./AiProposalCard.svelte";
  import AiStoryBibleContextPicker from "./AiStoryBibleContextPicker.svelte";
  import ProjectInspector from "./ProjectInspector.svelte";

  export let project: Project;
  export let bible: StudioStoryBible;
  export let assistant: AssistantSessionCoordinator;
  export let hasProjectSession: boolean;
  export let aiNative: boolean;
  export let providerLabel: string;
  export let inspectorVisible: boolean;
  export let inspectionFindings: ProjectFinding[];
  export let actions: AssistantWorkspaceActions;

  $: composerPlaceholder =
    $assistant.mode === "ai"
      ? "自由な相談や創作の依頼を入力してください…"
      : $assistant.guidedWorkflow?.prompt.placeholder ??
        "上の固定ガイドを選んでください";
  $: composerLabel =
    $assistant.mode === "ai"
      ? "AIへのメッセージ"
      : $assistant.guidedWorkflow?.prompt.inputLabel ??
        "固定ガイドへの回答";

  function handleComposerKeydown(event: KeyboardEvent): void {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void actions.sendMessage();
    }
  }
</script>

<div class="chat-view">
  <div class="panel-heading">
    <div>
      <p class="section-kicker">HYBRID CREATION</p>
      <h2>物語をつくる</h2>
    </div>
    <div class="ai-heading-actions">
      {#if hasProjectSession && $assistant.messages.length > 1}
        <button
          class="reset-chat-button"
          type="button"
          onclick={() => void actions.resetConversation()}
          disabled={$assistant.chatHistoryBusy || $assistant.aiBusy}
        >会話をリセット</button>
      {/if}
      <button
        class="round-button"
        type="button"
        onclick={actions.openSettings}
        aria-label="AI Provider設定"
        title={aiNative
          ? "AI Provider設定"
          : "ブラウザーデモは外部AIへ接続せずDemo Providerを使用します"}
      >⚙</button>
    </div>
  </div>

  <div
    class="assistant-mode-switch"
    role="tablist"
    aria-label="制作アシスト種別"
  >
    <button
      class:active={$assistant.mode === "guide"}
      type="button"
      role="tab"
      aria-selected={$assistant.mode === "guide"}
      onclick={() => actions.setMode("guide")}
    >
      <strong>制作ガイド</strong>
      <span>固定フロー · API不要</span>
    </button>
    <button
      class:active={$assistant.mode === "ai"}
      type="button"
      role="tab"
      aria-selected={$assistant.mode === "ai"}
      onclick={() => actions.setMode("ai")}
    >
      <strong>AI相談</strong>
      <span>自由な相談・創作</span>
    </button>
  </div>

  <div class="chat-scroll" aria-live="polite">
    <div class="day-separator"><span>今日</span></div>
    {#each $assistant.messages as message (message.id)}
      <article
        class:assistant-message={message.role === "assistant"}
        class:user-message={message.role === "user"}
        class="message"
      >
        {#if message.role === "assistant"}
          <div class="ai-avatar" aria-hidden="true">✦</div>
        {/if}
        <div class="message-body">
          <p>{message.content}</p>
          {#if message.commandLabel}
            <span class="command-chip">{message.commandLabel}</span>
          {/if}
        </div>
      </article>
    {/each}
    {#if $assistant.failureRecovery}
      <AiFallbackCard
        recovery={$assistant.failureRecovery}
        busy={$assistant.aiBusy}
        onretry={() => void actions.retryFailedRequest()}
        onguide={actions.continueOffline}
        onsettings={actions.openSettings}
        onclose={actions.dismissFailure}
      />
    {/if}
    {#if $assistant.inlineError}
      <article class="message assistant-message ai-error-message">
        <div class="ai-avatar" aria-hidden="true">!</div>
        <div class="message-body">
          <p>{$assistant.inlineError}</p>
          <span class="command-chip">履歴には保存されません</span>
        </div>
      </article>
    {/if}
    {#if $assistant.aiBusy}
      <article class="message assistant-message ai-thinking">
        <div class="ai-avatar" aria-hidden="true">✦</div>
        <div class="message-body">
          <p><span></span>変更案を生成しています…</p>
        </div>
      </article>
    {/if}
    {#if $assistant.pendingProposal}
      <AiProposalCard
        preview={$assistant.pendingProposal.preview}
        onapply={actions.applyProposal}
        oncancel={actions.discardProposal}
      />
    {/if}
    {#if inspectorVisible}
      <ProjectInspector
        findings={inspectionFindings}
        onclose={actions.closeInspector}
        onrefresh={actions.refreshInspector}
      />
    {/if}
  </div>

  <div class="composer-wrap">
    {#if $assistant.mode === "guide"}
      <div
        class="suggestions guided-suggestions"
        aria-label="固定制作ガイド"
      >
        <button
          type="button"
          onclick={actions.beginRecommendedWorkflow}
        >おすすめの次作業</button>
        {#each GUIDED_WORKFLOWS as workflow (workflow.id)}
          <button
            type="button"
            title={workflow.description}
            onclick={() => actions.beginWorkflow(workflow.id)}
          >{workflow.label}</button>
        {/each}
        <button
          type="button"
          onclick={actions.openInspector}
        >矛盾・不足を検査</button>
      </div>
      <div class="guided-composer-status">
        {#if $assistant.guidedWorkflow}
          <span>{$assistant.guidedWorkflow.prompt.progressLabel}</span>
          <strong>{$assistant.guidedWorkflow.prompt.inputLabel}</strong>
        {:else}
          <span>固定ガイド · 待機中</span>
          <strong>上のガイドを選ぶと質問が始まります</strong>
        {/if}
      </div>
    {:else}
      <div class="suggestions" aria-label="AI入力候補">
        <button
          type="button"
          onclick={() => assistant.setDraft("主人公を『一樹』で追加")}
        >主人公を提案</button>
        <button
          type="button"
          onclick={() => assistant.setDraft("次のシーンを考えて")}
        >次のシーンを相談</button>
        <button
          type="button"
          onclick={actions.openInspector}
        >矛盾・不足を検査</button>
      </div>
      <AiProjectFocusPicker
        {project}
        selection={$assistant.projectFocusSelection}
        onchange={assistant.setProjectFocusSelection}
      />
      <AiStoryBibleContextPicker
        {project}
        {bible}
        selection={$assistant.storyBibleContextSelection}
        onchange={assistant.setStoryBibleContextSelection}
      />
    {/if}
    <div class="composer">
      <textarea
        value={$assistant.draft}
        oninput={(event) => assistant.setDraft(event.currentTarget.value)}
        onkeydown={handleComposerKeydown}
        rows="2"
        maxlength={$assistant.mode === "ai"
          ? CHAT_MESSAGE_MAX_CHARS
          : 1_000}
        aria-label={composerLabel}
        placeholder={composerPlaceholder}
        disabled={$assistant.mode === "guide" &&
          !$assistant.guidedWorkflow}
      ></textarea>
      <div class="composer-footer">
        {#if $assistant.mode === "ai"}
          <button
            class="provider-indicator"
            type="button"
            onclick={actions.openSettings}
          >
            <i></i>{providerLabel}
          </button>
        {:else}
          <span class="guide-indicator">
            <i></i>固定ガイド · オフライン
          </span>
        {/if}
        <span>Enterで送信 · Shift+Enterで改行</span>
        <button
          class="send-button"
          type="button"
          onclick={() => void actions.sendMessage()}
          disabled={!$assistant.draft.trim() ||
            $assistant.aiBusy ||
            $assistant.chatHistoryBusy ||
            ($assistant.mode === "guide" &&
              !$assistant.guidedWorkflow)}
          aria-label="送信"
        >↑</button>
      </div>
    </div>
  </div>
</div>
