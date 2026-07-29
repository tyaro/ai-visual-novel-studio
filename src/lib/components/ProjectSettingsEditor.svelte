<script lang="ts">
  import {
    applyProjectCommands,
    type ProjectCommand,
  } from "../domain/commands";
  import type { Project } from "../domain/types";
  import {
    normalizedDraftsEqual,
    type DraftGuardReporter,
  } from "../editor/draft-guard";

  interface ProjectSettingsDraft {
    title: string;
    description: string;
    gameWidth: number;
    gameHeight: number;
    textSpeed: number;
    windowTitle: string;
  }

  export let project: Project;
  export let oncommands: (
    label: string,
    commands: ProjectCommand[],
  ) => boolean;
  export let onguardchange: DraftGuardReporter = () => undefined;

  let baseline: ProjectSettingsDraft | null = null;
  let draft: ProjectSettingsDraft | null = null;
  let loadedProjectId = "";
  let loadedUpdatedAt = "";

  $: draftDirty = !normalizedDraftsEqual(
    baseline,
    draft,
    normalizeDraft,
  );
  $: if (
    project.id !== loadedProjectId ||
    (project.updatedAt !== loadedUpdatedAt && !draftDirty)
  ) {
    loadProject(project);
  }
  $: draftValidationMessage = validateDraft(draft, project);
  $: draftCanApply = draftValidationMessage === "";
  $: onguardchange(
    draft
      ? {
          id: `project-settings:${project.id}`,
          label: "Project基本設定",
          dirty: draftDirty,
          canApply: draftCanApply,
          apply: applySettings,
          discard: discardDraft,
        }
      : null,
  );

  function loadProject(source: Project): void {
    const next = draftFromProject(source);
    baseline = structuredClone(next);
    draft = next;
    loadedProjectId = source.id;
    loadedUpdatedAt = source.updatedAt;
  }

  function applySettings(): boolean {
    if (!draft || !draftCanApply || !draftDirty) return false;
    const normalized = normalizeDraft(draft);
    const applied = oncommands(
      "Project基本設定を更新",
      commandsFromDraft(normalized, project),
    );
    if (!applied) return false;
    baseline = structuredClone(normalized);
    draft = structuredClone(normalized);
    return true;
  }

  function discardDraft(): void {
    if (!baseline) return;
    draft = structuredClone(baseline);
  }

  function draftFromProject(source: Project): ProjectSettingsDraft {
    return {
      title: source.title,
      description: source.description,
      gameWidth: source.settings.gameWidth,
      gameHeight: source.settings.gameHeight,
      textSpeed: source.settings.textSpeed,
      windowTitle: source.settings.windowTitle,
    };
  }

  function normalizeDraft(source: ProjectSettingsDraft): ProjectSettingsDraft {
    return {
      title: source.title.trim(),
      description: source.description.trim(),
      gameWidth: Number(source.gameWidth),
      gameHeight: Number(source.gameHeight),
      textSpeed: Number(source.textSpeed),
      windowTitle: source.windowTitle.trim(),
    };
  }

  function commandsFromDraft(
    source: ProjectSettingsDraft,
    currentProject: Project,
  ): ProjectCommand[] {
    return [
      {
        type: "project.rename",
        payload: {
          title: source.title,
          description: source.description,
        },
      },
      {
        type: "settings.update",
        payload: {
          locale: currentProject.settings.locale,
          gameWidth: source.gameWidth,
          gameHeight: source.gameHeight,
          textSpeed: source.textSpeed,
          windowTitle: source.windowTitle,
        },
      },
    ];
  }

  function validateDraft(
    source: ProjectSettingsDraft | null,
    currentProject: Project,
  ): string {
    if (!source) return "Project設定を読み込めません。";
    const normalized = normalizeDraft(source);
    const result = applyProjectCommands(
      currentProject,
      commandsFromDraft(normalized, currentProject),
      currentProject.updatedAt,
    );
    return result.ok ? "" : result.error.message;
  }
</script>

<div class="settings-editor">
  <div class="settings-heading">
    <div>
      <span>PROJECT SETTINGS</span>
      <h3>作品の基本設定</h3>
    </div>
    <button
      class="save"
      type="button"
      onclick={applySettings}
      disabled={!draftCanApply || !draftDirty}
    >変更を適用</button>
  </div>

  {#if draft}
    <section aria-labelledby="project-information-heading">
      <div class="section-heading">
        <span>INFORMATION</span>
        <h4 id="project-information-heading">作品情報</h4>
      </div>
      <label>
        タイトル
        <input bind:value={draft.title} placeholder="作品タイトル" />
      </label>
      <label>
        説明
        <textarea
          bind:value={draft.description}
          rows="5"
          placeholder="作品の概要や制作意図"
        ></textarea>
      </label>
    </section>

    <section aria-labelledby="game-display-heading">
      <div class="section-heading">
        <span>GAME DISPLAY</span>
        <h4 id="game-display-heading">ゲーム表示</h4>
      </div>
      <div class="dimension-fields">
        <label>
          画面幅
          <input type="number" min="1" step="1" bind:value={draft.gameWidth} />
        </label>
        <label>
          画面高さ
          <input type="number" min="1" step="1" bind:value={draft.gameHeight} />
        </label>
      </div>
      <label>
        既定テキスト速度
        <input type="number" min="0" step="1" bind:value={draft.textSpeed} />
        <small>値が小さいほど速く表示されます。0は即時表示です。</small>
      </label>
      <label>
        ウィンドウタイトル
        <input bind:value={draft.windowTitle} placeholder="ゲームウィンドウのタイトル" />
      </label>
    </section>

    {#if draftValidationMessage}
      <p class="validation-error">{draftValidationMessage}</p>
    {/if}

    <div class="settings-note">
      <strong>Projectへ保存される設定</strong>
      <p>音量、全画面、Auto、Skipなどのプレイヤー環境設定はここには保存しません。</p>
    </div>
  {/if}
</div>

<style>
  .settings-editor { min-width: 0; height: 100%; overflow: auto; padding: 20px 22px 28px; }
  .settings-heading { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 18px; }
  .settings-heading span, .section-heading span { display: block; color: var(--text-subtle); font-size: 10px; font-weight: 700; letter-spacing: .15em; }
  h3 { margin: 4px 0 0; font-size: 16px; }
  section { margin-bottom: 14px; padding: 15px 16px 4px; border: 1px solid var(--line); border-radius: 10px; background: #14151d; }
  .section-heading { margin-bottom: 13px; }
  h4 { margin: 3px 0 0; font-size: 11px; }
  label { display: block; margin-bottom: 13px; color: #aaaeba; font-size: 11px; font-weight: 600; }
  input, textarea { width: 100%; margin-top: 6px; padding: 9px 10px; border: 1px solid var(--line); border-radius: 8px; outline: 0; color: #ececf2; background: #0f1016; font: inherit; font-size: 12px; }
  input { height: 37px; }
  textarea { resize: vertical; line-height: 1.6; }
  input:focus, textarea:focus { border-color: rgba(141,124,255,.6); }
  label small { display: block; margin-top: 5px; color: var(--text-subtle); font-size: 10px; font-weight: 400; }
  .dimension-fields { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  button.save { min-height: 36px; padding: 0 13px; border: 0; border-radius: 8px; color: white; background: #7767df; cursor: pointer; font-size: 12px; font-weight: 600; }
  button.save:disabled { opacity: .4; cursor: default; }
  .validation-error { margin: 0 0 12px; color: #e2a1a1; font-size: 10px; line-height: 1.5; }
  .settings-note { padding: 11px 13px; border-radius: 9px; color: #858896; background: rgba(124,106,226,.08); font-size: 10px; }
  .settings-note strong { color: #b7b0d4; }
  .settings-note p { margin: 4px 0 0; line-height: 1.6; }
</style>
