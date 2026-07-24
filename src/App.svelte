<script lang="ts">
  import NewProjectModal from "./lib/components/NewProjectModal.svelte";
  import RecoveryBanner from "./lib/components/RecoveryBanner.svelte";
  import { applyProjectCommand } from "./lib/domain/commands";
  import { sampleProject } from "./lib/domain/sample-project";
  import type { Asset, AssetType, Project, StoryNode } from "./lib/domain/types";
  import { selectAssetFiles, selectProjectFile, selectProjectParent } from "./lib/project/dialogs";
  import { createProjectGateway, normalizeProjectError } from "./lib/project/gateway";
  import type { ProjectSession } from "./lib/project/types";

  type ChatMessage = {
    id: number;
    role: "assistant" | "user";
    content: string;
    commandLabel?: string;
  };

  const gateway = createProjectGateway();

  let project: Project = structuredClone(sampleProject);
  let session: ProjectSession | null = null;
  let isDirty = false;
  let autosaveState: "idle" | "pending" | "saving" | "saved" | "error" = "idle";
  let lastAutosavedAt = "";
  let autosaveTimer: ReturnType<typeof setTimeout> | undefined;
  let busyAction: "create" | "open" | "save" | "recover" | "import" | null = null;
  let notification = "";
  let notificationKind: "success" | "error" = "success";
  let notificationTimer: ReturnType<typeof setTimeout> | undefined;
  let thumbnails: Record<string, string> = {};

  let showNewProject = false;
  let newProjectTitle = "新しい物語";
  let newProjectParent = gateway.native ? "" : "browser://projects";
  let newProjectError = "";

  let draft = "";
  let nextMessageId = 4;
  let selectedAssetType: AssetType | "all" = "all";
  let importType: AssetType = "background";
  let isPlaying = false;
  let messages: ChatMessage[] = [
    {
      id: 1,
      role: "assistant",
      content: "どんな物語を作りたいですか？ 世界観や登場人物を一言から教えてください。",
    },
    {
      id: 2,
      role: "user",
      content: "卒業前の学園を舞台に、幼なじみとの約束を思い出す物語にしたい。",
    },
    {
      id: 3,
      role: "assistant",
      content: "プロローグとヒロインの「あかり」を用意しました。右側のプレビューで冒頭を確認できます。",
      commandLabel: "2件の変更を適用済み",
    },
  ];

  const assetTypes: Array<{ id: AssetType | "all"; label: string }> = [
    { id: "all", label: "すべて" },
    { id: "background", label: "背景" },
    { id: "character", label: "立ち絵" },
    { id: "bgm", label: "BGM" },
    { id: "voice", label: "Voice" },
  ];

  const importTypes: Array<{ id: AssetType; label: string }> = [
    { id: "background", label: "背景" },
    { id: "character", label: "立ち絵" },
    { id: "bgm", label: "BGM" },
    { id: "voice", label: "Voice" },
  ];

  $: activeScene =
    project.story.scenes.find((scene) => scene.id === project.story.startSceneId) ??
    project.story.scenes[0];
  $: previewNode = activeScene?.nodes.find(
    (node): node is Extract<StoryNode, { type: "dialogue" | "narration" }> =>
      node.type === "dialogue" || node.type === "narration",
  );
  $: speaker =
    previewNode?.type === "dialogue"
      ? project.characters.find((character) => character.id === previewNode.characterId)?.name
      : undefined;
  $: filteredAssets = project.assets.filter(
    (asset) => selectedAssetType === "all" || asset.type === selectedAssetType,
  );
  $: saveStateLabel = getSaveStateLabel(
    busyAction,
    autosaveState,
    isDirty,
    session !== null,
    gateway.native,
  );

  function openNewProjectModal(): void {
    if (!confirmReplaceCurrentProject()) return;
    newProjectTitle = session ? "新しい物語" : project.title;
    newProjectParent = gateway.native ? "" : "browser://projects";
    newProjectError = "";
    showNewProject = true;
  }

  async function chooseProjectParent(): Promise<void> {
    try {
      const selected = await selectProjectParent();
      if (selected) newProjectParent = selected;
    } catch (error) {
      newProjectError = normalizeProjectError(error).message;
    }
  }

  async function createProject(): Promise<void> {
    if (!newProjectTitle.trim() || !newProjectParent) return;
    busyAction = "create";
    newProjectError = "";
    try {
      const created = await gateway.createProject({
        parentPath: newProjectParent,
        title: newProjectTitle.trim(),
      });
      await activateSession(created);
      messages = [
        {
          id: nextMessageId++,
          role: "assistant",
          content: `「${created.project.title}」を作成しました。まず登場人物や舞台について教えてください。`,
          commandLabel: "project.json を作成",
        },
      ];
      showNewProject = false;
      notify("新しいプロジェクトを作成しました。", "success");
    } catch (error) {
      newProjectError = normalizeProjectError(error).message;
    } finally {
      busyAction = null;
    }
  }

  async function openExistingProject(): Promise<void> {
    if (!confirmReplaceCurrentProject()) return;
    busyAction = "open";
    try {
      const selected = await selectProjectFile();
      if (!selected) return;
      const opened = await gateway.openProject(selected);
      await activateSession(opened);
      messages = [
        {
          id: nextMessageId++,
          role: "assistant",
          content: `「${opened.project.title}」を開きました。続きを一緒に作りましょう。`,
          commandLabel: "Project JSONを検証済み",
        },
      ];
      notify("プロジェクトを開きました。", "success");
    } catch (error) {
      notify(normalizeProjectError(error).message, "error");
    } finally {
      busyAction = null;
    }
  }

  async function saveCurrentProject(): Promise<void> {
    if (!session) {
      openNewProjectModal();
      return;
    }
    if (busyAction) return;
    if (autosaveTimer) clearTimeout(autosaveTimer);
    busyAction = "save";
    try {
      const saved = await gateway.saveProject({
        rootPath: session.rootPath,
        project: structuredClone(project),
      });
      session = saved;
      project = saved.project;
      isDirty = false;
      autosaveState = "idle";
      notify("プロジェクトを保存しました。", "success");
    } catch (error) {
      notify(normalizeProjectError(error).message, "error");
    } finally {
      busyAction = null;
    }
  }

  async function recoverAutosave(): Promise<void> {
    if (!session) return;
    busyAction = "recover";
    try {
      project = await gateway.recoverProject(session.rootPath);
      session = { ...session, recovery: undefined };
      isDirty = true;
      autosaveState = "saved";
      notify("自動保存から復旧しました。内容を確認して保存してください。", "success");
    } catch (error) {
      notify(normalizeProjectError(error).message, "error");
    } finally {
      busyAction = null;
    }
  }

  async function discardAutosave(): Promise<void> {
    if (!session) return;
    busyAction = "recover";
    try {
      await gateway.discardRecovery(session.rootPath);
      session = { ...session, recovery: undefined };
      notify("復旧データを破棄しました。", "success");
    } catch (error) {
      notify(normalizeProjectError(error).message, "error");
    } finally {
      busyAction = null;
    }
  }

  async function importAssets(): Promise<void> {
    if (!session) {
      notify("先にプロジェクトを新規作成または開いてください。", "error");
      return;
    }
    if (!gateway.native) {
      notify("アセット取込はデスクトップアプリで利用できます。", "error");
      return;
    }
    busyAction = "import";
    try {
      const selected = await selectAssetFiles(importType);
      if (selected.length === 0) return;
      let nextProject = project;
      const nextThumbnails = { ...thumbnails };
      let importedCount = 0;
      for (const sourcePath of selected) {
        const imported = await gateway.importAsset({
          rootPath: session.rootPath,
          sourcePath,
          assetType: importType,
        });
        const result = applyProjectCommand(nextProject, {
          type: "asset.upsert",
          payload: imported.asset,
        });
        if (!result.ok) throw new Error(result.error.message);
        nextProject = result.project;
        if (imported.thumbnailDataUrl) nextThumbnails[imported.asset.id] = imported.thumbnailDataUrl;
        importedCount += 1;
      }
      thumbnails = nextThumbnails;
      markProjectDirty(nextProject);
      selectedAssetType = importType;
      notify(`${importedCount}件のアセットを取り込みました。`, "success");
    } catch (error) {
      notify(normalizeProjectError(error).message, "error");
    } finally {
      busyAction = null;
    }
  }

  function sendMessage(): void {
    const prompt = draft.trim();
    if (!prompt) return;
    messages = [...messages, { id: nextMessageId++, role: "user", content: prompt }];
    draft = "";

    if (prompt.includes("主人公")) {
      const quotedName = prompt.match(/[「『](.+?)[」』]/)?.[1];
      const name = quotedName || "一樹";
      const result = applyProjectCommand(project, {
        type: "character.upsert",
        payload: {
          id: "character-protagonist",
          name,
          role: "protagonist",
          summary: "物語を進める主人公。",
          traits: ["誠実", "少し忘れっぽい"],
          portraits: [],
        },
      });
      if (result.ok) {
        markProjectDirty(result.project);
        messages = [
          ...messages,
          {
            id: nextMessageId++,
            role: "assistant",
            content: `主人公「${name}」を追加しました。性格や外見も続けて調整できます。`,
            commandLabel: "character.upsert を適用",
          },
        ];
        return;
      }
    }

    messages = [
      ...messages,
      {
        id: nextMessageId++,
        role: "assistant",
        content:
          "内容を受け取りました。AI Provider接続後は、ここに変更案と適用前の差分が表示されます。今は「主人公を『名前』で追加」と入力するとProject Commandのデモを試せます。",
      },
    ];
  }

  function markProjectDirty(nextProject: Project): void {
    project = nextProject;
    isDirty = true;
    scheduleAutosave();
  }

  function scheduleAutosave(): void {
    if (autosaveTimer) clearTimeout(autosaveTimer);
    if (!session) {
      autosaveState = "idle";
      return;
    }
    autosaveState = "pending";
    const rootPath = session.rootPath;
    autosaveTimer = setTimeout(async () => {
      if (!session || session.rootPath !== rootPath) return;
      const snapshot = structuredClone(project);
      autosaveState = "saving";
      try {
        const receipt = await gateway.autosaveProject({ rootPath, project: snapshot });
        lastAutosavedAt = receipt.savedAt;
        autosaveState = "saved";
      } catch (error) {
        autosaveState = "error";
        notify(normalizeProjectError(error).message, "error");
      }
    }, 1200);
  }

  async function activateSession(nextSession: ProjectSession): Promise<void> {
    if (autosaveTimer) clearTimeout(autosaveTimer);
    session = nextSession;
    project = nextSession.project;
    isDirty = false;
    autosaveState = "idle";
    lastAutosavedAt = "";
    thumbnails = {};
    await refreshThumbnails(nextSession);
  }

  async function refreshThumbnails(nextSession: ProjectSession): Promise<void> {
    const entries = await Promise.all(
      nextSession.project.assets
        .filter((asset) => asset.thumbnailRelativePath)
        .map(async (asset) => {
          try {
            const dataUrl = await gateway.loadAssetThumbnail(
              nextSession.rootPath,
              asset.thumbnailRelativePath!,
            );
            return dataUrl ? ([asset.id, dataUrl] as const) : null;
          } catch {
            return null;
          }
        }),
    );
    thumbnails = Object.fromEntries(entries.filter((entry): entry is readonly [string, string] => entry !== null));
  }

  function confirmReplaceCurrentProject(): boolean {
    return !isDirty || window.confirm("未保存の変更があります。保存せずにプロジェクトを切り替えますか？");
  }

  function handleComposerKeydown(event: KeyboardEvent): void {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      sendMessage();
    }
  }

  function handleGlobalKeydown(event: KeyboardEvent): void {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
      event.preventDefault();
      void saveCurrentProject();
    }
  }

  function notify(message: string, kind: "success" | "error"): void {
    notification = message;
    notificationKind = kind;
    if (notificationTimer) clearTimeout(notificationTimer);
    notificationTimer = setTimeout(() => (notification = ""), 4200);
  }

  function getSaveStateLabel(
    action: typeof busyAction,
    autosave: typeof autosaveState,
    dirty: boolean,
    hasSession: boolean,
    native: boolean,
  ): string {
    if (action === "save") return "保存中…";
    if (autosave === "saving") return "自動保存中…";
    if (autosave === "pending") return "自動保存待ち";
    if (autosave === "saved") return "自動保存済み";
    if (autosave === "error") return "自動保存エラー";
    if (dirty) return "未保存";
    if (hasSession) return "保存済み";
    return native ? "未保存のサンプル" : "ブラウザーデモ";
  }

  function iconForAsset(type: AssetType): string {
    return { background: "景", character: "人", bgm: "音", voice: "声" }[type];
  }

  function assetMetadata(asset: Asset): string {
    if (asset.width && asset.height) return `${asset.type} · ${asset.width} × ${asset.height}`;
    return asset.mediaType ? `${asset.type} · ${asset.mediaType}` : asset.type;
  }
</script>

<svelte:window onkeydown={handleGlobalKeydown} />

<svelte:head>
  <title>{project.title} — AI Visual Novel Studio</title>
</svelte:head>

<div class="studio-shell">
  <header class="topbar">
    <div class="brand">
      <div class="brand-mark" aria-hidden="true"><span></span></div>
      <div>
        <p class="eyebrow">AI VISUAL NOVEL STUDIO</p>
        <h1>{project.title}</h1>
        {#if session}<span class="project-path" title={session.rootPath}>{session.rootPath}</span>{/if}
      </div>
    </div>

    <div class="project-actions">
      <span class:dirty={isDirty} class:error={autosaveState === "error"} class="save-state"><i></i> {saveStateLabel}</span>
      <div class="file-actions">
        <button class="button ghost" type="button" onclick={openNewProjectModal} disabled={busyAction !== null}>新規</button>
        <button class="button ghost" type="button" onclick={openExistingProject} disabled={busyAction !== null}>開く</button>
        <button class="button save-button" type="button" onclick={saveCurrentProject} disabled={busyAction !== null && busyAction !== "save"}>保存 <span>Ctrl+S</span></button>
      </div>
      <button class="button primary build-button" type="button">Build</button>
    </div>
  </header>

  {#if session?.recovery}
    <RecoveryBanner
      savedAt={session.recovery.savedAt}
      busy={busyAction === "recover"}
      onrecover={recoverAutosave}
      ondiscard={discardAutosave}
    />
  {/if}

  <main class="workspace">
    <section class="panel chat-panel" aria-label="AIチャット">
      <div class="panel-heading">
        <div>
          <p class="section-kicker">CREATE WITH AI</p>
          <h2>物語をつくる</h2>
        </div>
        <button class="round-button" type="button" aria-label="新しい会話">＋</button>
      </div>

      <div class="chat-scroll" aria-live="polite">
        <div class="day-separator"><span>今日</span></div>
        {#each messages as message (message.id)}
          <article class:assistant-message={message.role === "assistant"} class:user-message={message.role === "user"} class="message">
            {#if message.role === "assistant"}<div class="ai-avatar" aria-hidden="true">✦</div>{/if}
            <div class="message-body">
              <p>{message.content}</p>
              {#if message.commandLabel}<span class="command-chip">✓ {message.commandLabel}</span>{/if}
            </div>
          </article>
        {/each}
      </div>

      <div class="composer-wrap">
        <div class="suggestions" aria-label="入力候補">
          <button type="button" onclick={() => (draft = "主人公を『一樹』で追加")}>主人公を追加</button>
          <button type="button" onclick={() => (draft = "次のシーンを考えて")}>次のシーン</button>
          <button type="button" onclick={() => (draft = "設定の矛盾を確認して")}>矛盾を確認</button>
        </div>
        <div class="composer">
          <textarea
            bind:value={draft}
            onkeydown={handleComposerKeydown}
            rows="2"
            aria-label="AIへのメッセージ"
            placeholder="作りたいものを話してください…"
          ></textarea>
          <div class="composer-footer">
            <span>Enterで送信 · Shift+Enterで改行</span>
            <button class="send-button" type="button" onclick={sendMessage} disabled={!draft.trim()} aria-label="送信">↑</button>
          </div>
        </div>
      </div>
    </section>

    <section class="panel preview-panel" aria-label="ゲームプレビュー">
      <div class="panel-heading preview-heading">
        <div>
          <p class="section-kicker">LIVE PREVIEW</p>
          <h2>{activeScene?.title ?? "シーンを作成してください"}</h2>
        </div>
        <div class="preview-tools">
          <span>{project.settings.gameWidth} × {project.settings.gameHeight}</span>
          <button class="round-button" type="button" aria-label="その他の操作">•••</button>
        </div>
      </div>

      <div class="preview-frame">
        <div class:empty={!activeScene} class:playing={isPlaying} class="stage">
          <div class="sun-glow"></div>
          <div class="window-grid" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></div>
          <div class="desk-lines" aria-hidden="true"><i></i><i></i><i></i></div>
          {#if activeScene}
            <div class="character-silhouette" aria-label="キャラクター立ち絵プレースホルダー">
              <span class="head"></span><span class="body"></span>
            </div>
            <div class="scene-label">SCENE 01 · AFTER SCHOOL</div>
            <div class="novel-box">
              {#if speaker}<strong>{speaker}</strong>{/if}
              <p>{previewNode?.text ?? "シーンに台詞またはナレーションを追加してください。"}</p>
              <span class="continue-mark">◆</span>
            </div>
          {:else}
            <div class="empty-stage-message"><span>✦</span><strong>最初のシーンを作りましょう</strong><p>AIチャットに舞台や冒頭の出来事を伝えてください。</p></div>
          {/if}
        </div>
        <div class="preview-controls">
          <button class="play-button" type="button" onclick={() => (isPlaying = !isPlaying)} disabled={!activeScene} aria-label={isPlaying ? "停止" : "再生"}>
            {isPlaying ? "■" : "▶"}
          </button>
          <span>{isPlaying ? "プレビュー実行中" : "プレビューを再生"}</span>
          <div class="control-spacer"></div>
          <span class="runtime-state">SCENE {project.story.scenes.length > 0 ? 1 : 0} / {project.story.scenes.length}</span>
        </div>
      </div>

      <div class="project-summary">
        <div><strong>{project.characters.length}</strong><span>Characters</span></div>
        <div><strong>{project.story.scenes.length}</strong><span>Scenes</span></div>
        <div><strong>{project.assets.length}</strong><span>Assets</span></div>
        <div><strong>{project.variables.length}</strong><span>Variables</span></div>
      </div>
    </section>
  </main>

  <section class="assets-panel" aria-label="アセット">
    <div class="assets-heading">
      <div>
        <p class="section-kicker">PROJECT LIBRARY</p>
        <h2>Assets</h2>
      </div>
      <nav class="asset-tabs" aria-label="アセット種別">
        {#each assetTypes as type}
          <button class:active={selectedAssetType === type.id} type="button" onclick={() => (selectedAssetType = type.id)}>{type.label}</button>
        {/each}
      </nav>
      <div class="import-controls">
        <select bind:value={importType} aria-label="取り込むアセット種別" disabled={busyAction === "import"}>
          {#each importTypes as type}<option value={type.id}>{type.label}</option>{/each}
        </select>
        <button class="button import-button" type="button" onclick={importAssets} disabled={busyAction === "import"}>
          {busyAction === "import" ? "取込中…" : "＋ Import"}
        </button>
      </div>
    </div>

    <div class="asset-strip">
      {#each filteredAssets as asset (asset.id)}
        <article class="asset-card">
          <div class="asset-thumb">
            {#if thumbnails[asset.id]}
              <img src={thumbnails[asset.id]} alt={`${asset.name}のサムネイル`} />
            {:else}
              <span>{iconForAsset(asset.type)}</span>
            {/if}
          </div>
          <div><strong>{asset.name}</strong><span>{assetMetadata(asset)}</span></div>
        </article>
      {:else}
        <div class="empty-assets">この種類のアセットはまだありません。</div>
      {/each}
      <button class="add-asset-card" type="button" onclick={importAssets}><span>＋</span>アセットを追加</button>
    </div>
  </section>
</div>

<NewProjectModal
  visible={showNewProject}
  bind:title={newProjectTitle}
  bind:parentPath={newProjectParent}
  native={gateway.native}
  busy={busyAction === "create"}
  error={newProjectError}
  onclose={() => (showNewProject = false)}
  onchoose={chooseProjectParent}
  oncreate={createProject}
/>

{#if notification}
  <div class:error={notificationKind === "error"} class="toast" role="status">{notificationKind === "error" ? "!" : "✓"} {notification}</div>
{/if}
