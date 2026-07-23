<script lang="ts">
  import { applyProjectCommand } from "./lib/domain/commands";
  import { sampleProject } from "./lib/domain/sample-project";
  import type { AssetType, Project, StoryNode } from "./lib/domain/types";

  type ChatMessage = {
    id: number;
    role: "assistant" | "user";
    content: string;
    commandLabel?: string;
  };

  let project: Project = structuredClone(sampleProject);
  let draft = "";
  let nextMessageId = 4;
  let selectedAssetType: AssetType | "all" = "all";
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
          summary: "卒業を前に、幼い日の約束を探す主人公。",
          traits: ["誠実", "少し忘れっぽい"],
          portraits: [],
        },
      });

      if (result.ok) {
        project = result.project;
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

  function handleComposerKeydown(event: KeyboardEvent): void {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      sendMessage();
    }
  }

  function iconForAsset(type: AssetType): string {
    return { background: "景", character: "人", bgm: "音", voice: "声" }[type];
  }
</script>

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
      </div>
    </div>

    <div class="project-actions">
      <span class="save-state"><i></i> ローカル下書き</span>
      <button class="button ghost" type="button">共有</button>
      <button class="button primary" type="button">Build <span>⌘B</span></button>
    </div>
  </header>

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
            {#if message.role === "assistant"}
              <div class="ai-avatar" aria-hidden="true">✦</div>
            {/if}
            <div class="message-body">
              <p>{message.content}</p>
              {#if message.commandLabel}
                <span class="command-chip">✓ {message.commandLabel}</span>
              {/if}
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
          <h2>{activeScene?.title ?? "シーン未作成"}</h2>
        </div>
        <div class="preview-tools">
          <span>{project.settings.gameWidth} × {project.settings.gameHeight}</span>
          <button class="round-button" type="button" aria-label="その他の操作">•••</button>
        </div>
      </div>

      <div class="preview-frame">
        <div class="stage" class:playing={isPlaying}>
          <div class="sun-glow"></div>
          <div class="window-grid" aria-hidden="true">
            <i></i><i></i><i></i><i></i><i></i><i></i>
          </div>
          <div class="desk-lines" aria-hidden="true"><i></i><i></i><i></i></div>
          <div class="character-silhouette" aria-label="キャラクター立ち絵プレースホルダー">
            <span class="head"></span><span class="body"></span>
          </div>
          <div class="scene-label">SCENE 01 · AFTER SCHOOL</div>
          <div class="novel-box">
            {#if speaker}<strong>{speaker}</strong>{/if}
            <p>{previewNode?.text ?? "シーンに台詞またはナレーションを追加してください。"}</p>
            <span class="continue-mark">◆</span>
          </div>
        </div>
        <div class="preview-controls">
          <button class="play-button" type="button" onclick={() => (isPlaying = !isPlaying)} aria-label={isPlaying ? "停止" : "再生"}>
            {isPlaying ? "■" : "▶"}
          </button>
          <span>{isPlaying ? "プレビュー実行中" : "プレビューを再生"}</span>
          <div class="control-spacer"></div>
          <span class="runtime-state">SCENE 1 / {project.story.scenes.length}</span>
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
      <button class="button import-button" type="button">＋ Import</button>
    </div>

    <div class="asset-strip">
      {#each filteredAssets as asset (asset.id)}
        <article class="asset-card">
          <div class="asset-thumb classroom-thumb"><span>{iconForAsset(asset.type)}</span></div>
          <div><strong>{asset.name}</strong><span>{asset.type} · {asset.width ?? "—"} × {asset.height ?? "—"}</span></div>
        </article>
      {:else}
        <div class="empty-assets">この種類のアセットはまだありません。</div>
      {/each}

      <button class="add-asset-card" type="button"><span>＋</span>アセットを追加</button>
    </div>
  </section>
</div>
