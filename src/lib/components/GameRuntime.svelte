<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import type {
    Asset,
    Project,
    RuntimeSaveSummary,
    RuntimeState,
  } from "../domain/types";
  import { createGameRuntimeGateway } from "../runtime/gateway";
  import RuntimeLibrary from "./RuntimeLibrary.svelte";
  import RuntimePlayerControls from "./RuntimePlayerControls.svelte";
  import {
    advanceRuntime,
    chooseRuntimeChoice,
    createRuntimeState,
    getRuntimeFrame,
    resumeRuntimeState,
    type RuntimeResult,
  } from "../runtime/engine";
  import {
    createDefaultPlayerSettings,
    createPlayerSettingsGateway,
    readNodeKey,
    type PlayerSettings,
  } from "../runtime/player-settings";
  import {
    decidePlayback,
    type RuntimePlaybackMode,
  } from "../runtime/playback";

  export let project: Project;

  const gateway = createGameRuntimeGateway();
  const playerSettingsGateway = createPlayerSettingsGateway();
  const pendingAssets = new Set<string>();

  let runtimeState: RuntimeState | null = null;
  let runtimeMessage = "Startを押して物語を始めてください。";
  let assetUrls: Record<string, string> = {};
  let saveBusy = false;
  let saveSummaries: RuntimeSaveSummary[] = [];
  let runtimeLibraryTab: "save" | "load" | "backlog" | null = null;
  let menuOpen = false;
  let displayedText = "";
  let displayedNodeId = "";
  let playerSettings = createDefaultPlayerSettings();
  let readNodeKeys = new Set<string>();
  let playbackMode: RuntimePlaybackMode = "manual";
  let playerPanelOpen = false;
  let documentHidden = false;
  let bgmElement: HTMLAudioElement | undefined;
  let voiceElement: HTMLAudioElement | undefined;
  let textTimer: ReturnType<typeof setInterval> | undefined;
  let playbackTimer: ReturnType<typeof setTimeout> | undefined;
  let playbackScheduleKey = "";
  let playerSettingsSaveTimer: ReturnType<typeof setTimeout> | undefined;
  let readProgressSaveTimer: ReturnType<typeof setTimeout> | undefined;
  let fullscreenVerificationTimer: ReturnType<typeof setTimeout> | undefined;
  let playerSettingsWriteQueue: Promise<void> = Promise.resolve();
  let playerSettingsDirty = false;
  let playerSettingsRevision = 0;
  let readProgressWriteQueue: Promise<void> = Promise.resolve();
  let readProgressLoaded = false;
  let readProgressDirty = false;
  let readProgressRevision = 0;

  $: frameResult = runtimeState ? getRuntimeFrame(project, runtimeState) : null;
  $: frame = frameResult?.ok ? frameResult.value : null;
  $: activeSceneId = runtimeState?.currentSceneId ?? project.story.startSceneId;
  $: activeScene = project.story.scenes.find((scene) => scene.id === activeSceneId);
  $: speakerCharacter =
    frame?.type === "text" && frame.characterId
      ? project.characters.find((character) => character.id === frame.characterId)
      : undefined;
  $: backgroundAsset = assetById(activeScene?.backgroundAssetId);
  $: bgmAsset = assetById(activeScene?.bgmAssetId);
  $: portraitAsset = resolvePortraitAsset();
  $: voiceAsset = frame?.type === "text" ? assetById(frame.voiceAssetId) : undefined;
  $: backgroundUrl = backgroundAsset ? assetUrls[backgroundAsset.id] : undefined;
  $: bgmUrl = bgmAsset ? assetUrls[bgmAsset.id] : undefined;
  $: portraitUrl = portraitAsset ? assetUrls[portraitAsset.id] : undefined;
  $: voiceUrl = voiceAsset ? assetUrls[voiceAsset.id] : undefined;
  $: voicePlaybackKey =
    frame?.type === "text" && voiceUrl ? `${frame.nodeId}:${voiceUrl}` : "";
  $: void ensureAsset(backgroundAsset);
  $: void ensureAsset(bgmAsset);
  $: void ensureAsset(portraitAsset);
  $: void ensureAsset(voiceAsset);
  $: syncDisplayedText(frame);
  $: if (bgmElement) bgmElement.volume = playerSettings.bgmVolume;
  $: if (voiceElement) voiceElement.volume = playerSettings.voiceVolume;
  $: syncPlaybackSchedule(
    frame,
    runtimeState,
    displayedText,
    playbackMode,
    playerSettings,
    readNodeKeys,
    menuOpen ||
      Boolean(runtimeLibraryTab) ||
      playerPanelOpen ||
      documentHidden,
  );

  onMount(() => {
    documentHidden = document.hidden;
    const handleVisibility = () => {
      documentHidden = document.hidden;
    };
    const handleFullscreenChange = () => {
      if (
        !playerSettingsGateway.native &&
        playerSettings.fullscreen &&
        !document.fullscreenElement
      ) {
        updatePlayerSettings({ ...playerSettings, fullscreen: false });
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    const fullscreenMonitor = window.setInterval(() => {
      if (
        !playerSettingsGateway.native &&
        playerSettings.fullscreen &&
        !document.fullscreenElement
      ) {
        updatePlayerSettings({ ...playerSettings, fullscreen: false });
        runtimeMessage =
          "全画面が解除されたため通常表示へ設定を戻しました。";
      }
    }, 1_000);
    void initializePlayerData();
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      window.clearInterval(fullscreenMonitor);
    };
  });

  onDestroy(() => {
    if (textTimer) clearInterval(textTimer);
    if (playbackTimer) clearTimeout(playbackTimer);
    if (playerSettingsSaveTimer) clearTimeout(playerSettingsSaveTimer);
    if (readProgressSaveTimer) clearTimeout(readProgressSaveTimer);
    if (fullscreenVerificationTimer) clearTimeout(fullscreenVerificationTimer);
    void persistPlayerSettings();
    void persistReadProgress();
  });

  function startRuntime(): void {
    menuOpen = false;
    acceptState(createRuntimeState(project), "物語を開始しました。");
  }

  function advance(): void {
    if (!runtimeState) {
      startRuntime();
      return;
    }
    if (frame?.type === "text" && displayedText !== frame.text) {
      revealCurrentText();
      return;
    }
    advanceCurrentText();
  }

  function choose(choiceId: string): void {
    if (!runtimeState) return;
    acceptState(chooseRuntimeChoice(project, runtimeState, choiceId));
  }

  function acceptState(result: RuntimeResult<RuntimeState>, message?: string): void {
    if (!result.ok) {
      runtimeMessage = result.error.message;
      return;
    }
    runtimeState = result.value;
    if (message) runtimeMessage = message;
  }

  async function quickSave(): Promise<void> {
    await saveGameSlot("quick");
    menuOpen = false;
  }

  async function saveGameSlot(slot: string): Promise<void> {
    if (!runtimeState) {
      runtimeMessage = "物語を開始してからセーブしてください。";
      return;
    }
    saveBusy = true;
    try {
      const receipt = await gateway.saveProgress({
        projectId: project.id,
        slot,
        state: structuredClone(runtimeState),
      });
      runtimeMessage = `${formatTime(receipt.savedAt)} に${saveSlotLabel(slot)}へ保存しました。`;
      await refreshGameSaves();
    } catch (error) {
      runtimeMessage = errorMessage(error);
    } finally {
      saveBusy = false;
    }
  }

  async function quickLoad(): Promise<void> {
    await loadGameSlot("quick");
  }

  async function loadGameSlot(slot: string): Promise<void> {
    saveBusy = true;
    try {
      const loaded = await gateway.loadProgress({
        projectId: project.id,
        slot,
      });
      const resumed = resumeRuntimeState(project, loaded);
      if (!resumed.ok) throw resumed.error;
      mergeHistoryReadProgress(resumed.value);
      runtimeState = resumed.value;
      runtimeMessage = `${saveSlotLabel(slot)}から再開しました。`;
      menuOpen = false;
      runtimeLibraryTab = null;
    } catch (error) {
      runtimeMessage = errorMessage(error);
    } finally {
      saveBusy = false;
    }
  }

  async function openRuntimeLibrary(
    tab: "save" | "load" | "backlog",
  ): Promise<void> {
    menuOpen = false;
    playerPanelOpen = false;
    runtimeLibraryTab = tab;
    await refreshGameSaves();
  }

  async function refreshGameSaves(): Promise<void> {
    saveBusy = true;
    try {
      saveSummaries = await gateway.listProgress({ projectId: project.id });
    } catch (error) {
      runtimeMessage = errorMessage(error);
    } finally {
      saveBusy = false;
    }
  }

  async function deleteGameSlot(slot: string): Promise<void> {
    saveBusy = true;
    try {
      await gateway.deleteProgress({ projectId: project.id, slot });
      runtimeMessage = `${saveSlotLabel(slot)}を削除しました。`;
      await refreshGameSaves();
    } catch (error) {
      runtimeMessage = errorMessage(error);
    } finally {
      saveBusy = false;
    }
  }

  function restart(): void {
    if (runtimeState && !window.confirm("現在の進行を破棄して最初から始めますか？")) return;
    runtimeLibraryTab = null;
    startRuntime();
  }

  function handleKeydown(event: KeyboardEvent): void {
    if (event.target instanceof HTMLButtonElement || event.target instanceof HTMLInputElement) return;
    if (playerPanelOpen) return;
    if (runtimeLibraryTab) {
      if (event.key === "Escape") runtimeLibraryTab = null;
      return;
    }
    if (event.key === "Escape") {
      menuOpen = !menuOpen;
      return;
    }
    if (menuOpen) return;
    if ((event.key === "Enter" || event.key === " ") && frame?.type === "text") {
      event.preventDefault();
      advance();
    }
  }

  function closeMenuFromBackdrop(event: MouseEvent): void {
    if (event.target === event.currentTarget) menuOpen = false;
  }

  function toggleMenu(): void {
    playerPanelOpen = false;
    menuOpen = !menuOpen;
  }

  function syncDisplayedText(currentFrame: typeof frame): void {
    if (currentFrame?.type !== "text") {
      displayedNodeId = "";
      displayedText = "";
      if (textTimer) clearInterval(textTimer);
      textTimer = undefined;
      return;
    }
    if (displayedNodeId === currentFrame.nodeId) return;
    displayedNodeId = currentFrame.nodeId;
    displayedText = "";
    if (textTimer) clearInterval(textTimer);
    const text = currentFrame.text;
    let index = 0;
    const interval = Math.max(8, Math.min(120, project.settings.textSpeed));
    textTimer = setInterval(() => {
      index += 1;
      displayedText = text.slice(0, index);
      if (index >= text.length && textTimer) {
        clearInterval(textTimer);
        textTimer = undefined;
      }
    }, interval);
  }

  function revealCurrentText(): void {
    if (frame?.type !== "text") return;
    if (textTimer) clearInterval(textTimer);
    textTimer = undefined;
    displayedText = frame.text;
  }

  async function initializePlayerData(): Promise<void> {
    try {
      const [settings, savedReadNodeKeys] = await Promise.all([
        playerSettingsGateway.loadSettings(),
        playerSettingsGateway.loadReadProgress(project.id),
      ]);
      playerSettings = playerSettingsGateway.native
        ? settings
        : {
            ...settings,
            fullscreen: Boolean(document.fullscreenElement),
          };
      readNodeKeys = new Set([...savedReadNodeKeys, ...readNodeKeys]);
      readProgressLoaded = true;
      if (readProgressDirty) scheduleReadProgressSave();
    } catch (error) {
      runtimeMessage = `Player Settingsを読み込めません: ${errorMessage(error)}`;
    }
  }

  function toggleAuto(): void {
    playbackMode = playbackMode === "auto" ? "manual" : "auto";
    runtimeMessage =
      playbackMode === "auto"
        ? "Autoを開始しました。"
        : "Autoを停止しました。";
  }

  function toggleSkip(): void {
    playbackMode = playbackMode === "skip" ? "manual" : "skip";
    runtimeMessage =
      playbackMode === "skip"
        ? playerSettings.skipUnread
          ? "未読を含むSkipを開始しました。"
          : "既読Skipを開始しました。"
        : "Skipを停止しました。";
  }

  function updatePlayerSettings(settings: PlayerSettings): void {
    playerSettings = settings;
    playerSettingsDirty = true;
    playerSettingsRevision += 1;
    if (playerSettingsSaveTimer) clearTimeout(playerSettingsSaveTimer);
    playerSettingsSaveTimer = setTimeout(() => {
      playerSettingsSaveTimer = undefined;
      void persistPlayerSettings();
    }, 250);
  }

  function persistPlayerSettings(): Promise<void> {
    if (!playerSettingsDirty) return Promise.resolve();
    const settings = structuredClone(playerSettings);
    const revision = playerSettingsRevision;
    const operation = playerSettingsWriteQueue.then(async () => {
      try {
        const saved = await playerSettingsGateway.saveSettings(settings);
        if (revision === playerSettingsRevision) {
          playerSettings = saved;
          playerSettingsDirty = false;
        }
      } catch (error) {
        runtimeMessage = `Player Settingsを保存できません: ${errorMessage(error)}`;
      }
    });
    playerSettingsWriteQueue = operation;
    return operation;
  }

  async function toggleFullscreen(): Promise<void> {
    const enabled = !playerSettings.fullscreen;
    try {
      await playerSettingsGateway.setWindowFullscreen(enabled);
      updatePlayerSettings({ ...playerSettings, fullscreen: enabled });
      runtimeMessage = enabled
        ? "全画面表示に切り替えました。"
        : "通常表示に戻しました。";
      if (enabled && !playerSettingsGateway.native) {
        if (fullscreenVerificationTimer) {
          clearTimeout(fullscreenVerificationTimer);
        }
        fullscreenVerificationTimer = setTimeout(() => {
          fullscreenVerificationTimer = undefined;
          if (document.fullscreenElement) return;
          updatePlayerSettings({ ...playerSettings, fullscreen: false });
          runtimeMessage =
            "ブラウザーが全画面を維持できなかったため通常表示に戻しました。";
        }, 500);
      }
    } catch (error) {
      updatePlayerSettings({ ...playerSettings, fullscreen: false });
      runtimeMessage = `全画面を切り替えられません: ${errorMessage(error)}`;
    }
  }

  function syncPlaybackSchedule(
    currentFrame: typeof frame,
    currentState: RuntimeState | null,
    currentDisplayedText: string,
    mode: RuntimePlaybackMode,
    settings: PlayerSettings,
    currentReadNodeKeys: ReadonlySet<string>,
    blocked: boolean,
  ): void {
    const decision = decidePlayback({
      mode,
      frame: currentFrame,
      state: currentState,
      settings,
      readNodeKeys: currentReadNodeKeys,
      textComplete:
        currentFrame?.type !== "text" ||
        currentDisplayedText === currentFrame.text,
      blocked,
    });
    const scheduleKey = JSON.stringify([
      mode,
      currentFrame?.type,
      currentFrame && "sceneId" in currentFrame
        ? currentFrame.sceneId
        : "",
      currentFrame?.type === "text" ? currentFrame.nodeId : "",
      decision,
      currentState?.history.length ?? 0,
      currentReadNodeKeys.size,
      blocked,
    ]);
    if (scheduleKey === playbackScheduleKey) return;
    playbackScheduleKey = scheduleKey;
    if (playbackTimer) clearTimeout(playbackTimer);
    playbackTimer = undefined;

    if (decision.action === "stop-skip") {
      playbackMode = "manual";
      runtimeMessage =
        decision.reason === "unread"
          ? "未読本文に到達したためSkipを停止しました。"
          : "選択肢またはEndingでSkipを停止しました。";
      return;
    }
    if (decision.action !== "advance") return;
    playbackTimer = setTimeout(() => {
      playbackTimer = undefined;
      if (scheduleKey !== playbackScheduleKey) return;
      advanceCurrentText();
    }, decision.delayMs);
  }

  function advanceCurrentText(): void {
    if (!runtimeState || frame?.type !== "text") return;
    markCurrentFrameRead();
    acceptState(advanceRuntime(project, runtimeState));
  }

  function markCurrentFrameRead(): void {
    if (frame?.type !== "text") return;
    addReadNodeKeys([readNodeKey(frame.sceneId, frame.nodeId)]);
  }

  function mergeHistoryReadProgress(state: RuntimeState): void {
    addReadNodeKeys(
      state.history.map((entry) =>
        readNodeKey(entry.sceneId, entry.nodeId),
      ),
    );
  }

  function addReadNodeKeys(nodeKeys: string[]): void {
    const next = new Set(readNodeKeys);
    for (const nodeKey of nodeKeys) next.add(nodeKey);
    if (next.size === readNodeKeys.size) return;
    readNodeKeys = next;
    readProgressDirty = true;
    readProgressRevision += 1;
    scheduleReadProgressSave();
  }

  function scheduleReadProgressSave(): void {
    if (!readProgressLoaded) return;
    if (readProgressSaveTimer) clearTimeout(readProgressSaveTimer);
    readProgressSaveTimer = setTimeout(() => {
      readProgressSaveTimer = undefined;
      void persistReadProgress();
    }, 250);
  }

  function persistReadProgress(): Promise<void> {
    if (!readProgressLoaded || !readProgressDirty) {
      return Promise.resolve();
    }
    const nodeKeys = [...readNodeKeys];
    const revision = readProgressRevision;
    const operation = readProgressWriteQueue.then(async () => {
      try {
        await playerSettingsGateway.saveReadProgress({
          projectId: project.id,
          nodeKeys,
        });
        if (revision === readProgressRevision) {
          readProgressDirty = false;
        }
      } catch (error) {
        runtimeMessage = `既読台帳を保存できません: ${errorMessage(error)}`;
      }
    });
    readProgressWriteQueue = operation;
    return operation;
  }

  async function ensureAsset(asset: Asset | undefined): Promise<void> {
    if (!asset || assetUrls[asset.id] || pendingAssets.has(asset.id)) return;
    pendingAssets.add(asset.id);
    try {
      const dataUrl = await gateway.loadAsset(asset.relativePath);
      assetUrls = { ...assetUrls, [asset.id]: dataUrl };
    } catch (error) {
      runtimeMessage = `アセット「${asset.name}」を読み込めません: ${errorMessage(error)}`;
    } finally {
      pendingAssets.delete(asset.id);
    }
  }

  function resolvePortraitAsset(): Asset | undefined {
    if (!speakerCharacter || frame?.type !== "text") return undefined;
    const portrait =
      speakerCharacter.portraits.find(
        (candidate) => candidate.expression === frame.expression,
      ) ?? speakerCharacter.portraits[0];
    return assetById(portrait?.assetId);
  }

  function assetById(assetId: string | undefined): Asset | undefined {
    return assetId ? project.assets.find((asset) => asset.id === assetId) : undefined;
  }

  function errorMessage(error: unknown): string {
    if (typeof error === "object" && error !== null && "message" in error) {
      return String(error.message);
    }
    return String(error);
  }

  function formatTime(value: string): string {
    return new Intl.DateTimeFormat(project.settings.locale || "ja-JP", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).format(new Date(value));
  }

  function saveSlotLabel(slot: string): string {
    return slot === "quick"
      ? "Quick Save"
      : `Save ${slot.split("-")[1] ?? slot}`;
  }
</script>

<svelte:window onkeydown={handleKeydown} />

<svelte:head>
  <title>{project.settings.windowTitle || project.title}</title>
</svelte:head>

<main class="game-shell">
  <div
    class:has-background={Boolean(backgroundUrl)}
    class="game-stage"
    style:background-image={backgroundUrl
      ? `linear-gradient(rgba(7, 6, 13, .08), rgba(7, 6, 13, .3)), url("${backgroundUrl}")`
      : undefined}
  >
    <div class="fallback-light" aria-hidden="true"></div>
    <header class="game-header">
      <div>
        <span>VISUAL NOVEL</span>
        <strong>{project.title}</strong>
      </div>
      <button type="button" onclick={toggleMenu} aria-label="メニュー">
        <i></i><i></i><i></i>
      </button>
    </header>

    <RuntimePlayerControls
      settings={playerSettings}
      fullscreenActive={playerSettings.fullscreen}
      autoActive={playbackMode === "auto"}
      skipActive={playbackMode === "skip"}
      panelOpen={playerPanelOpen}
      disabled={frame?.type !== "text"}
      variant="game"
      ontoggleauto={toggleAuto}
      ontoggleskip={toggleSkip}
      onupdate={updatePlayerSettings}
      ontogglefullscreen={toggleFullscreen}
      onpanelchange={(open) => (playerPanelOpen = open)}
    />

    {#if portraitUrl}
      <img class="character-portrait" src={portraitUrl} alt={speakerCharacter?.name ?? "登場人物"} />
    {:else if speakerCharacter}
      <div class="character-fallback" aria-hidden="true">
        <span>{speakerCharacter.name.slice(0, 1)}</span>
      </div>
    {/if}

    {#if !runtimeState}
      <section class="title-card">
        <p>AI VISUAL NOVEL</p>
        <h1>{project.title}</h1>
        {#if project.description}<span>{project.description}</span>{/if}
        <button type="button" onclick={startRuntime}>Start</button>
        <button class="subtle" type="button" onclick={quickLoad} disabled={saveBusy}>Quick Load</button>
      </section>
    {:else if frame?.type === "choice"}
      <section class="choice-panel">
        <p>CHOICE</p>
        <h2>どうしますか？</h2>
        <div>
          {#each frame.choices as choice (choice.id)}
            <button type="button" onclick={() => choose(choice.id)}>
              <span>{choice.label}</span><i>›</i>
            </button>
          {:else}
            <span class="choice-empty">選べる選択肢がありません。</span>
          {/each}
        </div>
      </section>
    {:else if frame?.type === "end"}
      <section class="ending-panel">
        <p>THE END</p>
        <h1>{frame.endingName ?? (frame.implicit ? "物語の終わり" : project.title)}</h1>
        <button type="button" onclick={restart}>最初から</button>
      </section>
    {:else if frame?.type === "text"}
      <button class="dialogue-panel" type="button" onclick={advance}>
        {#if speakerCharacter}<strong>{speakerCharacter.name}</strong>{/if}
        <p>{displayedText || "　"}</p>
        <span class="advance-mark">◆</span>
      </button>
    {/if}

    <footer class="game-footer">
      <span>{activeScene?.title ?? project.title}</span>
      <p>{runtimeMessage}</p>
      <span>{runtimeState?.history.length ?? 0}</span>
    </footer>

    {#if menuOpen}
      <div class="menu-backdrop" role="presentation" onclick={closeMenuFromBackdrop}>
        <div class="game-menu" role="dialog" aria-label="ゲームメニュー">
          <header><span>GAME MENU</span><button type="button" onclick={() => (menuOpen = false)}>×</button></header>
          <button type="button" onclick={quickSave} disabled={!runtimeState || saveBusy}>
            <strong>Quick Save</strong><span>現在の場面を保存</span>
          </button>
          <button type="button" onclick={quickLoad} disabled={saveBusy}>
            <strong>Quick Load</strong><span>保存した場面から再開</span>
          </button>
          <button type="button" onclick={() => void openRuntimeLibrary("save")} disabled={saveBusy}>
            <strong>Save Slots</strong><span>8件の手動セーブを管理</span>
          </button>
          <button type="button" onclick={() => void openRuntimeLibrary("load")} disabled={saveBusy}>
            <strong>Load Slots</strong><span>保存した進行を一覧から選択</span>
          </button>
          <button type="button" onclick={() => void openRuntimeLibrary("backlog")}>
            <strong>Backlog</strong><span>既読本文を最初から確認</span>
          </button>
          <button type="button" onclick={restart}>
            <strong>Restart</strong><span>物語を最初から始める</span>
          </button>
        </div>
      </div>
    {/if}
  </div>

  {#if bgmUrl}
    <audio bind:this={bgmElement} src={bgmUrl} autoplay loop></audio>
  {/if}
  {#key voicePlaybackKey}
    {#if voiceUrl}<audio bind:this={voiceElement} src={voiceUrl} autoplay></audio>{/if}
  {/key}
</main>

{#if runtimeLibraryTab}
  <RuntimeLibrary
    {project}
    state={runtimeState}
    summaries={saveSummaries}
    initialTab={runtimeLibraryTab}
    busy={saveBusy}
    canSave={true}
    onclose={() => (runtimeLibraryTab = null)}
    onsave={saveGameSlot}
    onload={loadGameSlot}
    ondelete={deleteGameSlot}
  />
{/if}

<style>
  :global(body) { overflow: hidden; }
  .game-shell {
    width: 100vw;
    height: 100vh;
    min-width: 640px;
    min-height: 480px;
    color: #f5f1f7;
    background: #100e17;
  }
  .game-stage {
    position: relative;
    width: 100%;
    height: 100%;
    overflow: hidden;
    background:
      linear-gradient(145deg, rgba(57, 42, 72, .1), rgba(25, 20, 38, .38)),
      linear-gradient(135deg, #a86372, #dc9b80 46%, #554057);
    background-position: center;
    background-size: cover;
    isolation: isolate;
  }
  .game-stage::after {
    content: "";
    position: absolute;
    z-index: -1;
    inset: 0;
    background: linear-gradient(180deg, rgba(7, 7, 12, .16), transparent 35%, rgba(7, 7, 12, .42));
  }
  .fallback-light {
    position: absolute;
    z-index: -2;
    top: -18%;
    right: 4%;
    width: min(48vw, 620px);
    aspect-ratio: 1;
    border-radius: 50%;
    background: radial-gradient(circle, rgba(255, 230, 177, .78), rgba(247, 161, 127, .2) 47%, transparent 70%);
    filter: blur(7px);
  }
  .has-background .fallback-light { display: none; }
  .game-header {
    position: absolute;
    z-index: 5;
    top: 0;
    left: 0;
    right: 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 22px 28px;
    background: linear-gradient(rgba(5, 5, 10, .35), transparent);
  }
  .game-header div { display: grid; gap: 2px; }
  .game-header span, .title-card > p, .choice-panel > p, .ending-panel > p {
    color: rgba(238, 232, 250, .6);
    font-size: clamp(7px, .75vw, 10px);
    font-weight: 700;
    letter-spacing: .25em;
  }
  .game-header strong { font-size: clamp(12px, 1.2vw, 17px); }
  .game-header button {
    width: 39px;
    height: 39px;
    display: grid;
    place-content: center;
    gap: 4px;
    border: 1px solid rgba(255,255,255,.2);
    border-radius: 50%;
    background: rgba(18, 15, 26, .28);
    backdrop-filter: blur(9px);
    cursor: pointer;
  }
  .game-header button i { width: 14px; border-top: 1px solid white; }
  .character-portrait {
    position: absolute;
    z-index: 0;
    right: 7%;
    bottom: 0;
    max-width: 52%;
    height: 88%;
    object-fit: contain;
    object-position: bottom;
    filter: drop-shadow(0 20px 35px rgba(14, 8, 18, .38));
  }
  .character-fallback {
    position: absolute;
    right: 11%;
    bottom: 12%;
    width: min(30vw, 360px);
    aspect-ratio: .62;
    display: grid;
    place-items: center;
    border-radius: 50% 50% 13% 13%;
    color: rgba(255,255,255,.2);
    background: linear-gradient(145deg, rgba(45, 35, 58, .62), rgba(92, 62, 80, .48));
    box-shadow: 0 28px 65px rgba(20, 12, 25, .28);
    font-size: clamp(50px, 8vw, 120px);
  }
  .title-card, .ending-panel {
    position: absolute;
    z-index: 2;
    inset: 0;
    display: grid;
    place-items: center;
    align-content: center;
    padding: 8%;
    text-align: center;
    background: rgba(12, 9, 18, .18);
    backdrop-filter: blur(2px);
  }
  .title-card h1, .ending-panel h1 {
    max-width: 850px;
    margin: 7px 0 10px;
    font-family: "Noto Sans JP", serif;
    font-size: clamp(30px, 5vw, 68px);
    font-weight: 500;
    letter-spacing: .08em;
    text-shadow: 0 5px 28px rgba(26, 13, 27, .46);
  }
  .title-card > span {
    max-width: 650px;
    margin-bottom: 30px;
    color: rgba(242, 237, 245, .74);
    font-size: clamp(10px, 1.1vw, 15px);
    line-height: 1.9;
  }
  .title-card button, .ending-panel button {
    min-width: 190px;
    height: 46px;
    margin-top: 9px;
    border: 1px solid rgba(255,255,255,.28);
    border-radius: 99px;
    color: white;
    background: rgba(35, 29, 48, .62);
    backdrop-filter: blur(12px);
    cursor: pointer;
    font-size: 12px;
    letter-spacing: .14em;
  }
  .title-card button:hover, .ending-panel button:hover { background: rgba(105, 86, 170, .68); }
  .title-card button.subtle {
    height: 34px;
    margin-top: 4px;
    border: 0;
    color: rgba(255,255,255,.65);
    background: transparent;
    font-size: 9px;
  }
  .dialogue-panel {
    position: absolute;
    z-index: 3;
    left: 5%;
    right: 5%;
    bottom: 7%;
    width: 90%;
    min-height: 24%;
    padding: clamp(21px, 3vw, 38px) clamp(50px, 7vw, 90px);
    border: 1px solid rgba(255,255,255,.24);
    border-radius: 14px;
    color: inherit;
    text-align: left;
    background: linear-gradient(110deg, rgba(22, 17, 31, .9), rgba(31, 24, 42, .8));
    box-shadow: 0 22px 60px rgba(10, 6, 16, .35);
    backdrop-filter: blur(17px);
    cursor: pointer;
  }
  .dialogue-panel strong {
    display: block;
    margin-bottom: 9px;
    color: #cfc3ff;
    font-size: clamp(12px, 1.3vw, 18px);
  }
  .dialogue-panel p {
    margin: 0;
    font-family: "Noto Sans JP", sans-serif;
    font-size: clamp(13px, 1.55vw, 21px);
    line-height: 1.95;
    letter-spacing: .035em;
  }
  .advance-mark {
    position: absolute;
    right: 28px;
    bottom: 20px;
    color: #b9acff;
    font-size: 9px;
    animation: blink 1.1s ease-in-out infinite;
  }
  .choice-panel {
    position: absolute;
    z-index: 3;
    inset: 0;
    display: grid;
    place-content: center;
    padding: 8%;
    background: rgba(10, 8, 16, .36);
    backdrop-filter: blur(5px);
  }
  .choice-panel h2 { margin: 4px 0 22px; font-size: clamp(21px, 2.6vw, 34px); }
  .choice-panel > div { width: min(620px, 75vw); display: grid; gap: 10px; }
  .choice-panel button {
    min-height: 54px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 21px;
    border: 1px solid rgba(255,255,255,.18);
    border-radius: 11px;
    color: #f2eef5;
    background: rgba(28, 23, 39, .78);
    backdrop-filter: blur(13px);
    cursor: pointer;
    font-size: clamp(11px, 1.2vw, 16px);
  }
  .choice-panel button:hover { border-color: rgba(186, 169, 255, .65); background: rgba(90, 73, 148, .68); }
  .choice-panel button i { color: #bdb1f8; font-size: 20px; font-style: normal; }
  .choice-empty { color: #e5b1b1; font-size: 12px; }
  .ending-panel h1 { font-size: clamp(27px, 4vw, 54px); }
  .game-footer {
    position: absolute;
    z-index: 4;
    left: 28px;
    right: 28px;
    bottom: 15px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 15px;
    pointer-events: none;
    color: rgba(255,255,255,.42);
    font-size: 8px;
    letter-spacing: .09em;
  }
  .game-footer p {
    margin: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .menu-backdrop {
    position: absolute;
    z-index: 10;
    inset: 0;
    display: flex;
    justify-content: flex-end;
    background: rgba(7, 6, 11, .58);
    backdrop-filter: blur(8px);
  }
  .game-menu {
    width: min(390px, 85vw);
    height: 100%;
    padding: 27px;
    overflow: auto;
    border-left: 1px solid rgba(255,255,255,.12);
    background: rgba(20, 17, 29, .96);
    box-shadow: -20px 0 60px rgba(0,0,0,.27);
  }
  .game-menu header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 24px; }
  .game-menu header span { color: #8b849b; font-size: 9px; font-weight: 700; letter-spacing: .2em; }
  .game-menu header button {
    width: 32px;
    height: 32px;
    border: 1px solid rgba(255,255,255,.12);
    border-radius: 50%;
    color: #aaa4b6;
    background: transparent;
    cursor: pointer;
  }
  .game-menu > button {
    width: 100%;
    display: grid;
    gap: 4px;
    padding: 15px;
    margin-bottom: 8px;
    border: 1px solid rgba(255,255,255,.09);
    border-radius: 10px;
    text-align: left;
    color: #ece8f0;
    background: rgba(255,255,255,.035);
    cursor: pointer;
  }
  .game-menu > button:hover { border-color: rgba(165, 145, 255, .45); background: rgba(126, 104, 217, .12); }
  .game-menu > button:disabled { opacity: .35; }
  .game-menu > button strong { font-size: 12px; }
  .game-menu > button span { color: #777281; font-size: 9px; }
  audio { display: none; }
  @keyframes blink { 50% { opacity: .25; transform: translateY(2px); } }
  @media (max-height: 560px) {
    .dialogue-panel { min-height: 29%; bottom: 8%; padding-top: 18px; padding-bottom: 18px; }
    .game-footer { bottom: 8px; }
  }
</style>
