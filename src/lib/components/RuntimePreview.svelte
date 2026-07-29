<script lang="ts">
  import { onDestroy, onMount, tick } from "svelte";
  import type {
    Asset,
    Project,
    RuntimeSaveSummary,
    RuntimeState,
  } from "../domain/types";
  import type { ProjectGateway } from "../project/types";
  import RuntimeLibrary from "./RuntimeLibrary.svelte";
  import RuntimePlayerControls from "./RuntimePlayerControls.svelte";
  import {
    advanceRuntime,
    chooseRuntimeChoice,
    completeRuntimeStage,
    createRuntimeState,
    createRuntimeStateFromScene,
    getRuntimeFrame,
    resumeRuntimeState,
    type RuntimeFrame,
    type RuntimeResult,
  } from "../runtime/engine";
  import {
    createDefaultPlayerSettings,
    createPlayerSettingsGateway,
    readNodeKey,
    setElementFullscreen,
    type PlayerSettings,
  } from "../runtime/player-settings";
  import {
    decidePlayback,
    resolveStageDurationMs,
    type RuntimePlaybackMode,
  } from "../runtime/playback";
  import { createRuntimeProjectRevision } from "../runtime/project-revision";
  import {
    captureRuntimeImageDecode,
    createRuntimeImageDecodeState,
    failRuntimeImageDecode,
    hasRuntimeImageDecodeFailed,
    loadRuntimeImageDecode,
    resetRuntimeImageDecode,
  } from "../runtime/image-decode";
  import { resolveRuntimePortraits } from "../runtime/presentation";
  import {
    canCommitRuntimeAsset,
    canCommitRuntimeStage,
    canCommitRuntimeStageAfterUpdate,
    isCurrentRuntimeBgmSource,
    runRuntimeStageSideEffect,
    RuntimeBgmPlaybackGuard,
    RuntimeStageExecutionGuard,
    runtimeStageExecutionKey,
  } from "../runtime/stage-execution";
  import { waitForStageDuration } from "../runtime/stage-timing";

  export let project: Project;
  export let rootPath: string | null;
  export let gateway: ProjectGateway;
  export let thumbnails: Record<string, string>;
  export let onnotify: (message: string, kind: "success" | "error") => void;
  export let onactivitychange: (active: boolean) => void = () => {};
  export let scenePreviewRequest: {
    requestId: number;
    sceneId: string;
  } | null = null;

  const playerSettingsGateway = createPlayerSettingsGateway();
  const stageExecutionGuard = new RuntimeStageExecutionGuard();
  const bgmPlaybackGuard = new RuntimeBgmPlaybackGuard();
  const pendingAssets = new Map<string, Promise<string>>();
  const activeSeElements = new Set<HTMLAudioElement>();

  let runtimeState: RuntimeState | null = null;
  let runtimeRevision = "";
  let projectRevision = "";
  let runtimeMessage = "開始ボタンで最初から試遊できます。";
  let saveBusy = false;
  let saveSummaries: RuntimeSaveSummary[] = [];
  let runtimeLibraryTab: "save" | "load" | "backlog" | null = null;
  let playerSettings = createDefaultPlayerSettings();
  let readNodeKeys = new Set<string>();
  let playbackMode: RuntimePlaybackMode = "manual";
  let playerPanelOpen = false;
  let previewFullscreen = false;
  let documentHidden = false;
  let previewFrameElement: HTMLElement;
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
  let readProgressProjectId = "";
  let readProgressGeneration = 0;
  let runtimeSaveContext = "";
  let runtimeProjectId = "";
  let handledScenePreviewRequestId = 0;
  let assetGeneration = 0;
  let portraitDecodeState = createRuntimeImageDecodeState();
  let stageProcessing = false;
  let stageGeneration = 0;
  let settleStageEarly: (() => void) | null = null;
  let fadeOverlayOpacity = 0;
  let fadeTransitionMs = 0;
  let assetUrls: Record<string, string> = {};
  let bgmElement: HTMLAudioElement | undefined;
  let bgmElementGeneration = 0;
  let runtimeOrigin:
    | { type: "project" }
    | { type: "scene"; sceneId: string } = { type: "project" };

  $: projectRevision = createRuntimeProjectRevision(project);
  $: {
    const nextSaveContext = `${projectRevision}:${rootPath ?? ""}`;
    if (nextSaveContext !== runtimeSaveContext) {
      cancelStageProcessing();
      resetRuntimeAssetContext();
      runtimeSaveContext = nextSaveContext;
      saveSummaries = [];
      runtimeLibraryTab = null;
    }
  }
  $: onactivitychange(Boolean(runtimeState));
  $: if (runtimeState && runtimeRevision !== projectRevision) {
    cancelStageProcessing();
    runtimeState = null;
    runtimeRevision = projectRevision;
    runtimeOrigin = { type: "project" };
    runtimeMessage = "Projectが変更されたためプレビューをリセットしました。";
  }
  $: if (project.id !== runtimeProjectId) {
    const hadProject = Boolean(runtimeProjectId);
    cancelStageProcessing();
    runtimeProjectId = project.id;
    runtimeState = null;
    runtimeRevision = projectRevision;
    runtimeOrigin = { type: "project" };
    if (hadProject) {
      runtimeMessage =
        "Projectが切り替わったためプレビューをリセットしました。";
    }
  }
  $: if (
    scenePreviewRequest &&
    scenePreviewRequest.requestId !== handledScenePreviewRequestId
  ) {
    startScenePreview(scenePreviewRequest);
  }
  $: frameResult = runtimeState ? getRuntimeFrame(project, runtimeState) : null;
  $: frame = frameResult?.ok ? frameResult.value : null;
  $: activeSceneId = runtimeState?.currentSceneId ?? project.story.startSceneId;
  $: activeScene = project.story.scenes.find((scene) => scene.id === activeSceneId);
  $: backgroundAsset = project.assets.find(
    (asset) => asset.id === runtimeState?.presentation.backgroundAssetId,
  );
  $: backgroundUrl = backgroundAsset ? thumbnails[backgroundAsset.id] : undefined;
  $: bgmAsset = assetById(runtimeState?.presentation.bgmAssetId);
  $: bgmUrl = bgmAsset ? assetUrls[bgmAsset.id] : undefined;
  $: resolvedPortraits = resolveRuntimePortraits(
    project,
    runtimeState,
    frame,
  );
  $: void ensureAudioAsset(bgmAsset);
  $: speaker =
    frame?.type === "text" && frame.characterId
      ? project.characters.find((character) => character.id === frame.characterId)?.name
      : undefined;
  $: if (project.id !== readProgressProjectId) {
    if (readProgressSaveTimer) {
      clearTimeout(readProgressSaveTimer);
      readProgressSaveTimer = undefined;
    }
    if (readProgressProjectId && readProgressLoaded && readProgressDirty) {
      void persistReadProgress(readProgressProjectId, [...readNodeKeys]);
    }
    readProgressProjectId = project.id;
    readNodeKeys = new Set();
    readProgressLoaded = false;
    readProgressDirty = false;
    readProgressRevision = 0;
    void refreshReadProgress(project.id);
  }
  $: if (bgmElement) bgmElement.volume = playerSettings.bgmVolume;
  $: if (!bgmUrl) bgmPlaybackGuard.reset();
  $: if (frame?.type === "stage" && runtimeState) {
    void processRuntimeStage(frame, runtimeState);
  } else {
    stageExecutionGuard.leaveStage();
  }
  $: if (!stageProcessing) {
    fadeOverlayOpacity =
      runtimeState?.presentation.screenFade === "black" ? 1 : 0;
    fadeTransitionMs = 0;
  }
  $: syncPlaybackSchedule(
    frame,
    runtimeState,
    playbackMode,
    playerSettings,
    readNodeKeys,
    Boolean(runtimeLibraryTab) || playerPanelOpen || documentHidden,
  );

  onMount(() => {
    documentHidden = document.hidden;
    const handleVisibility = () => {
      documentHidden = document.hidden;
    };
    const handleFullscreenChange = () => {
      const nextFullscreen = document.fullscreenElement === previewFrameElement;
      if (previewFullscreen && !nextFullscreen) {
        updatePlayerSettings({ ...playerSettings, fullscreen: false });
      }
      previewFullscreen = nextFullscreen;
    };
    document.addEventListener("visibilitychange", handleVisibility);
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    const fullscreenMonitor = window.setInterval(() => {
      if (
        previewFullscreen &&
        document.fullscreenElement !== previewFrameElement
      ) {
        previewFullscreen = false;
        updatePlayerSettings({ ...playerSettings, fullscreen: false });
        runtimeMessage =
          "全画面が解除されたため通常表示へ設定を戻しました。";
      }
    }, 1_000);
    void initializePlayerSettings();
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      window.clearInterval(fullscreenMonitor);
    };
  });

  onDestroy(() => {
    if (playbackTimer) clearTimeout(playbackTimer);
    if (playerSettingsSaveTimer) clearTimeout(playerSettingsSaveTimer);
    if (readProgressSaveTimer) clearTimeout(readProgressSaveTimer);
    if (fullscreenVerificationTimer) clearTimeout(fullscreenVerificationTimer);
    cancelStageProcessing();
    resetRuntimeAssetContext();
    void persistPlayerSettings();
    void persistReadProgress();
  });

  function startRuntime(): void {
    cancelStageProcessing();
    if (acceptState(createRuntimeState(project), "開始SceneからRuntimeを開始しました。")) {
      runtimeOrigin = { type: "project" };
    }
  }

  function startScenePreview(request: {
    requestId: number;
    sceneId: string;
  }): void {
    cancelStageProcessing();
    handledScenePreviewRequestId = request.requestId;
    const scene = project.story.scenes.find(
      (candidate) => candidate.id === request.sceneId,
    );
    if (
      acceptState(
        createRuntimeStateFromScene(project, request.sceneId),
        `「${scene?.title ?? request.sceneId}」の先頭からSceneプレビューを開始しました。`,
      )
    ) {
      runtimeOrigin = { type: "scene", sceneId: request.sceneId };
    }
  }

  function restartRuntime(): void {
    if (runtimeOrigin.type === "scene") {
      startScenePreview({
        requestId: handledScenePreviewRequestId,
        sceneId: runtimeOrigin.sceneId,
      });
      return;
    }
    startRuntime();
  }

  function advance(): void {
    if (settleStageEarly) {
      settleStageEarly();
      return;
    }
    if (!runtimeState) {
      startRuntime();
      return;
    }
    advanceCurrentText();
  }

  function choose(choiceId: string): void {
    if (!runtimeState) return;
    acceptState(chooseRuntimeChoice(project, runtimeState, choiceId));
  }

  function acceptState(
    result: RuntimeResult<RuntimeState>,
    message?: string,
  ): boolean {
    if (!result.ok) {
      runtimeMessage = result.error.message;
      onnotify(result.error.message, "error");
      return false;
    }
    runtimeState = result.value;
    runtimeRevision = projectRevision;
    if (message) runtimeMessage = message;
    return true;
  }

  async function quickSave(): Promise<void> {
    await saveRuntimeSlot("quick");
  }

  async function saveRuntimeSlot(slot: string): Promise<void> {
    if (runtimeOrigin.type === "scene") {
      onnotify("SceneプレビューはRuntime Saveへ保存できません。", "error");
      return;
    }
    if (!runtimeState) {
      onnotify("先にRuntimeを開始してください。", "error");
      return;
    }
    if (stageProcessing || frame?.type === "stage") {
      onnotify("演出処理が完了してからセーブしてください。", "error");
      return;
    }
    if (!rootPath) {
      onnotify("Runtimeを保存するには、先にProjectを新規作成または開いてください。", "error");
      return;
    }
    saveBusy = true;
    try {
      const receipt = await gateway.saveRuntimeState({
        rootPath,
        slot,
        state: structuredClone(runtimeState),
      });
      runtimeMessage = `${formatTime(receipt.savedAt)} に${saveSlotLabel(slot)}へ保存しました。`;
      onnotify(`Runtimeを${saveSlotLabel(slot)}へ保存しました。`, "success");
      await refreshRuntimeSaves();
    } catch (error) {
      const message = errorMessage(error);
      runtimeMessage = message;
      onnotify(message, "error");
    } finally {
      saveBusy = false;
    }
  }

  async function quickLoad(): Promise<void> {
    await loadRuntimeSlot("quick");
  }

  async function loadRuntimeSlot(slot: string): Promise<void> {
    if (!rootPath) {
      onnotify("Runtimeをロードするには、先にProjectを新規作成または開いてください。", "error");
      return;
    }
    if (stageProcessing || frame?.type === "stage") {
      onnotify("演出処理が完了してからロードしてください。", "error");
      return;
    }
    saveBusy = true;
    try {
      const loaded = await gateway.loadRuntimeState({ rootPath, slot });
      const resumed = resumeRuntimeState(project, loaded);
      if (!resumed.ok) throw resumed.error;
      mergeHistoryReadProgress(resumed.value);
      cancelStageProcessing();
      runtimeState = resumed.value;
      runtimeRevision = projectRevision;
      runtimeOrigin = { type: "project" };
      runtimeMessage = `${saveSlotLabel(slot)}から再開しました。`;
      onnotify(`${saveSlotLabel(slot)}をロードしました。`, "success");
      runtimeLibraryTab = null;
    } catch (error) {
      const message = errorMessage(error);
      runtimeMessage = message;
      onnotify(message, "error");
    } finally {
      saveBusy = false;
    }
  }

  async function openRuntimeLibrary(
    tab: "save" | "load" | "backlog",
  ): Promise<void> {
    playerPanelOpen = false;
    runtimeLibraryTab = tab;
    if (rootPath) await refreshRuntimeSaves();
  }

  async function refreshRuntimeSaves(): Promise<void> {
    if (!rootPath) {
      saveSummaries = [];
      return;
    }
    saveBusy = true;
    try {
      saveSummaries = await gateway.listRuntimeSaves({ rootPath });
    } catch (error) {
      const message = errorMessage(error);
      runtimeMessage = message;
      onnotify(message, "error");
    } finally {
      saveBusy = false;
    }
  }

  async function deleteRuntimeSlot(slot: string): Promise<void> {
    if (!rootPath) return;
    saveBusy = true;
    try {
      await gateway.deleteRuntimeState({ rootPath, slot });
      runtimeMessage = `${saveSlotLabel(slot)}を削除しました。`;
      onnotify(`${saveSlotLabel(slot)}を削除しました。`, "success");
      await refreshRuntimeSaves();
    } catch (error) {
      const message = errorMessage(error);
      runtimeMessage = message;
      onnotify(message, "error");
    } finally {
      saveBusy = false;
    }
  }

  function resetRuntime(): void {
    cancelStageProcessing();
    runtimeState = null;
    runtimeRevision = projectRevision;
    runtimeOrigin = { type: "project" };
    runtimeMessage = "Runtimeをリセットしました。";
  }

  async function initializePlayerSettings(): Promise<void> {
    try {
      playerSettings = await playerSettingsGateway.loadSettings();
      previewFullscreen = document.fullscreenElement === previewFrameElement;
    } catch (error) {
      const message = `Player Settingsを読み込めません: ${errorMessage(error)}`;
      runtimeMessage = message;
      onnotify(message, "error");
    }
  }

  async function refreshReadProgress(projectId: string): Promise<void> {
    const generation = ++readProgressGeneration;
    try {
      const saved = await playerSettingsGateway.loadReadProgress(projectId);
      if (
        generation !== readProgressGeneration ||
        projectId !== project.id
      ) {
        return;
      }
      readNodeKeys = new Set([...saved, ...readNodeKeys]);
      readProgressLoaded = true;
      if (readProgressDirty) scheduleReadProgressSave();
    } catch (error) {
      if (generation !== readProgressGeneration) return;
      const message = `既読台帳を読み込めません: ${errorMessage(error)}`;
      runtimeMessage = message;
      onnotify(message, "error");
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
        const message = `Player Settingsを保存できません: ${errorMessage(error)}`;
        runtimeMessage = message;
        onnotify(message, "error");
      }
    });
    playerSettingsWriteQueue = operation;
    return operation;
  }

  async function toggleFullscreen(): Promise<void> {
    const enabled = !previewFullscreen;
    try {
      await setElementFullscreen(previewFrameElement, enabled);
      previewFullscreen = enabled;
      updatePlayerSettings({ ...playerSettings, fullscreen: enabled });
      runtimeMessage = enabled
        ? "Runtimeプレビューを全画面にしました。"
        : "Runtimeプレビューを通常表示に戻しました。";
      if (enabled) {
        if (fullscreenVerificationTimer) {
          clearTimeout(fullscreenVerificationTimer);
        }
        fullscreenVerificationTimer = setTimeout(() => {
          fullscreenVerificationTimer = undefined;
          if (document.fullscreenElement === previewFrameElement) return;
          previewFullscreen = false;
          updatePlayerSettings({ ...playerSettings, fullscreen: false });
          runtimeMessage =
            "全画面を維持できなかったため通常表示に戻しました。";
        }, 500);
      }
    } catch (error) {
      previewFullscreen = false;
      updatePlayerSettings({ ...playerSettings, fullscreen: false });
      const message = `全画面を切り替えられません: ${errorMessage(error)}`;
      runtimeMessage = message;
      onnotify(message, "error");
    }
  }

  function syncPlaybackSchedule(
    currentFrame: RuntimeFrame | null,
    currentState: RuntimeState | null,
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
      textComplete: true,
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
    const projectId = project.id;
    const nodeKeys = [...readNodeKeys];
    const revision = readProgressRevision;
    readProgressSaveTimer = setTimeout(() => {
      readProgressSaveTimer = undefined;
      void persistReadProgress(projectId, nodeKeys, revision);
    }, 250);
  }

  function persistReadProgress(
    projectId = project.id,
    nodeKeys = [...readNodeKeys],
    revision = readProgressRevision,
  ): Promise<void> {
    if (!projectId || (!readProgressLoaded && projectId === project.id)) {
      return Promise.resolve();
    }
    const operation = readProgressWriteQueue.then(async () => {
      try {
        await playerSettingsGateway.saveReadProgress({
          projectId,
          nodeKeys,
        });
        if (
          projectId === project.id &&
          revision === readProgressRevision
        ) {
          readProgressDirty = false;
        }
      } catch (error) {
        const message = `既読台帳を保存できません: ${errorMessage(error)}`;
        runtimeMessage = message;
        onnotify(message, "error");
      }
    });
    readProgressWriteQueue = operation;
    return operation;
  }

  async function ensureAudioAsset(asset: Asset | undefined): Promise<void> {
    if (!asset || !rootPath) return;
    const generation = assetGeneration;
    const runtimeGeneration = stageGeneration;
    try {
      await loadAssetUrl(asset);
    } catch {
      if (
        canCommitRuntimeAsset(generation, assetGeneration) &&
        runtimeGeneration === stageGeneration
      ) {
        runtimeMessage = `音声アセット「${asset.name}」を読み込めません。`;
      }
    }
  }

  function loadAssetUrl(asset: Asset): Promise<string> {
    const loaded = assetUrls[asset.id];
    if (loaded) return Promise.resolve(loaded);
    const pending = pendingAssets.get(asset.id);
    if (pending) return pending;
    if (!rootPath) {
      return Promise.reject(new Error("Project is not saved"));
    }
    const generation = assetGeneration;
    let operation: Promise<string>;
    operation = gateway
      .loadProjectAsset(rootPath, asset.relativePath)
      .then((dataUrl) => {
        if (canCommitRuntimeAsset(generation, assetGeneration)) {
          assetUrls = { ...assetUrls, [asset.id]: dataUrl };
        }
        return dataUrl;
      })
      .finally(() => {
        if (pendingAssets.get(asset.id) === operation) {
          pendingAssets.delete(asset.id);
        }
      });
    pendingAssets.set(asset.id, operation);
    return operation;
  }

  async function processRuntimeStage(
    stageFrame: Extract<RuntimeFrame, { type: "stage" }>,
    state: RuntimeState,
  ): Promise<void> {
    const key = runtimeStageExecutionKey(
      stageFrame.sceneId,
      stageFrame.nodeId,
    );
    if (!stageExecutionGuard.tryBegin(key)) return;
    const generation = stageGeneration;
    stageProcessing = true;
    try {
      const action = stageFrame.action;
      if (
        action.type === "background.set" ||
        action.type === "bgm.play" ||
        action.type === "se.play"
      ) {
        if (action.type === "background.set" && action.assetId === null) {
          // Clearing the background is synchronous.
        } else {
          const asset = assetById(action.assetId ?? undefined);
          if (!asset) {
            warnStageIfCurrent(
              generation,
              key,
              "演出アセットを利用できないため、演出を省略しました。",
            );
          } else if (action.type === "background.set") {
            if (!thumbnails[asset.id]) {
              warnStageIfCurrent(
                generation,
                key,
                "背景を表示できないため、演出を省略しました。",
              );
            }
          } else {
            try {
              const url = await loadAssetUrl(asset);
              if (action.type === "se.play") {
                if (!stageEffectIsCurrent(generation, key)) {
                  return;
                }
                await playSe(url, generation);
              }
            } catch {
              warnStageIfCurrent(
                generation,
                key,
                "音声を利用できないため、演出を省略しました。",
              );
            }
          }
        }
      } else if (
        action.type === "portrait.show" ||
        action.type === "portrait.expression"
      ) {
        const asset = portraitAssetForAction(
          action.characterId,
          action.expression,
        );
        if (!asset || !thumbnails[asset.id]) {
          warnStageIfCurrent(
            generation,
            key,
            "立ち絵を表示できないため、演出を省略しました。",
          );
        }
      } else if (
        action.type === "fade.out" ||
        action.type === "fade.in" ||
        action.type === "wait"
      ) {
        const durationMs = resolveStageDurationMs(
          action.durationMs,
          playbackMode,
        );
        if (action.type === "fade.out") {
          fadeTransitionMs = durationMs;
          fadeOverlayOpacity = 1;
        } else if (action.type === "fade.in") {
          fadeTransitionMs = durationMs;
          fadeOverlayOpacity = 0;
        }
        const wait = waitForStageDuration(durationMs);
        settleStageEarly = wait.settleEarly;
        try {
          await wait.promise;
        } finally {
          if (generation === stageGeneration) {
            settleStageEarly = null;
          }
        }
        if (!stageEffectIsCurrent(generation, key)) {
          return;
        }
      }
      if (!(await canCommitRuntimeStageAfterUpdate(
        tick,
        () => ({
          startedGeneration: generation,
          currentGeneration: stageGeneration,
          startedKey: key,
          currentKey: runtimeState ? currentStageKey(runtimeState) : null,
        }),
      ))) {
        return;
      }
      acceptState(completeRuntimeStage(project, state));
    } finally {
      if (generation === stageGeneration) {
        stageExecutionGuard.complete(key);
        stageProcessing = false;
      }
    }
  }

  function currentStageKey(state: RuntimeState): string | null {
    const current = getRuntimeFrame(project, state);
    return current.ok && current.value.type === "stage"
      ? runtimeStageExecutionKey(
          current.value.sceneId,
          current.value.nodeId,
        )
      : null;
  }

  function stageEffectIsCurrent(
    generation: number,
    key: string,
  ): boolean {
    return canCommitRuntimeStage({
      startedGeneration: generation,
      currentGeneration: stageGeneration,
      startedKey: key,
      currentKey: runtimeState ? currentStageKey(runtimeState) : null,
    });
  }

  function warnStageIfCurrent(
    generation: number,
    key: string,
    message: string,
  ): void {
    runRuntimeStageSideEffect(
      {
        startedGeneration: generation,
        currentGeneration: stageGeneration,
        startedKey: key,
        currentKey: runtimeState ? currentStageKey(runtimeState) : null,
      },
      () => warnStage(message),
    );
  }

  function cancelStageProcessing(): void {
    stageGeneration += 1;
    bgmElementGeneration += 1;
    stageExecutionGuard.cancel();
    bgmPlaybackGuard.reset();
    settleStageEarly?.();
    settleStageEarly = null;
    stageProcessing = false;
    if (bgmElement) {
      bgmElement.pause();
      bgmElement.currentTime = 0;
    }
    for (const audio of activeSeElements) {
      audio.pause();
      audio.currentTime = 0;
    }
    activeSeElements.clear();
  }

  function resetRuntimeAssetContext(): void {
    assetGeneration += 1;
    assetUrls = {};
    pendingAssets.clear();
    portraitDecodeState = resetRuntimeImageDecode(portraitDecodeState);
    bgmPlaybackGuard.reset();
    bgmElementGeneration += 1;
    if (bgmElement) {
      bgmElement.pause();
      bgmElement.currentTime = 0;
    }
  }

  function warnStage(message: string): void {
    runtimeMessage = message;
    onnotify(message, "error");
  }

  async function playSe(
    url: string,
    generation: number,
  ): Promise<void> {
    const audio = new Audio(url);
    audio.volume = playerSettings.seVolume;
    activeSeElements.add(audio);
    const release = () => activeSeElements.delete(audio);
    audio.addEventListener("ended", release, { once: true });
    audio.addEventListener("error", () => {
      release();
      if (generation === stageGeneration) {
        warnStage("SEを再生できなかったため、演出を省略しました。");
      }
    }, { once: true });
    try {
      await audio.play();
    } catch {
      release();
      throw new Error("SE playback rejected");
    }
  }

  async function startBgm(
    audio: HTMLAudioElement,
    assetId: string,
    url: string,
  ): Promise<void> {
    if (!isCurrentBgmEvent(audio, assetId, url)) return;
    const elementGeneration = bgmElementGeneration;
    const key = `${assetId}\u0000${url}`;
    if (!bgmPlaybackGuard.tryBegin(key)) return;
    audio.volume = playerSettings.bgmVolume;
    try {
      await audio.play();
      if (
        elementGeneration !== bgmElementGeneration ||
        !isCurrentBgmEvent(audio, assetId, url)
      ) {
        audio.pause();
      }
    } catch {
      if (
        elementGeneration === bgmElementGeneration &&
        isCurrentBgmEvent(audio, assetId, url)
      ) {
        bgmPlaybackGuard.reset();
        warnStage("BGMを再生できませんでした。物語は続行できます。");
      } else {
        audio.pause();
      }
    }
  }

  function isCurrentBgmEvent(
    audio: HTMLAudioElement,
    assetId: string,
    url: string,
  ): boolean {
    const source = audio.currentSrc || audio.src;
    return (
      audio === bgmElement &&
      source === url &&
      isCurrentRuntimeBgmSource({
        eventAssetId: assetId,
        eventUrl: url,
        currentAssetId: bgmAsset?.id,
        currentUrl: bgmUrl,
      })
    );
  }

  function handleBgmError(
    audio: HTMLAudioElement,
    assetId: string,
    url: string,
  ): void {
    if (!isCurrentBgmEvent(audio, assetId, url)) return;
    bgmPlaybackGuard.reset();
    warnStage("BGMを読み込めませんでした。物語は続行できます。");
  }

  function assetById(assetId: string | undefined): Asset | undefined {
    return assetId
      ? project.assets.find((asset) => asset.id === assetId)
      : undefined;
  }

  function portraitAssetForAction(
    characterId: string,
    expression: string,
  ): Asset | undefined {
    const portrait = project.characters
      .find((character) => character.id === characterId)
      ?.portraits.find(
        (candidate) => candidate.expression === expression,
      );
    return assetById(portrait?.assetId);
  }

  function errorMessage(error: unknown): string {
    if (typeof error === "object" && error !== null && "message" in error) {
      return String(error.message);
    }
    return String(error);
  }

  function formatTime(value: string): string {
    return new Intl.DateTimeFormat("ja-JP", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).format(new Date(value));
  }

  function variableLabel(id: string): string {
    return project.variables.find((variable) => variable.id === id)?.name ?? id;
  }

  function saveSlotLabel(slot: string): string {
    return slot === "quick"
      ? "Quick Save"
      : `Save ${slot.split("-")[1] ?? slot}`;
  }
</script>

<section class="panel preview-panel" aria-label="Runtimeプレビュー">
  <div class="panel-heading preview-heading">
    <div>
      <p class="section-kicker">RUNTIME PREVIEW</p>
      <h2>{frame?.sceneTitle ?? activeScene?.title ?? "開始シーンを設定してください"}</h2>
    </div>
    <div class="preview-tools">
      <span>{project.settings.gameWidth} × {project.settings.gameHeight}</span>
      <span class:running={runtimeState} class="runtime-pill">
        {runtimeState
          ? runtimeOrigin.type === "scene"
            ? "SCENE PREVIEW"
            : "RUNNING"
          : "READY"}
      </span>
    </div>
  </div>

  <div class="preview-frame" bind:this={previewFrameElement}>
    <div
      class:empty={!activeScene}
      class:has-background={Boolean(backgroundUrl)}
      class="stage"
      style:background-image={backgroundUrl ? `linear-gradient(rgba(15,12,23,.2), rgba(15,12,23,.38)), url("${backgroundUrl}")` : undefined}
    >
      <div class="sun-glow"></div>
      <div class="window-grid" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></div>
      <div class="desk-lines" aria-hidden="true"><i></i><i></i><i></i></div>
      <div
        class="screen-fade"
        class:instant={fadeTransitionMs <= 0 || playbackMode === "skip"}
        style:opacity={fadeOverlayOpacity}
        style:transition-duration={`${fadeTransitionMs}ms`}
        aria-hidden="true"
      ></div>
      {#if activeScene}
        <div class="preview-portraits" role="group" aria-label="登場人物">
          {#each resolvedPortraits as portrait (portrait.position)}
            {@const portraitUrl = portrait.assetId ? thumbnails[portrait.assetId] : undefined}
            {@const portraitDecodeContext =
              portrait.assetId && portraitUrl
                ? captureRuntimeImageDecode(
                    portraitDecodeState,
                    portrait.assetId,
                    portraitUrl,
                  )
                : undefined}
            {#if portraitUrl &&
              portraitDecodeContext &&
              !hasRuntimeImageDecodeFailed(
                portraitDecodeState,
                portraitDecodeContext,
              )}
              <img
                class:portrait-left={portrait.position === "left"}
                class:portrait-center={portrait.position === "center"}
                class:portrait-right={portrait.position === "right"}
                class="preview-portrait"
                src={portraitUrl}
                alt={`${portrait.characterName}（${portrait.expression || "表情未設定"}）`}
                onerror={() =>
                  (portraitDecodeState = failRuntimeImageDecode(
                    portraitDecodeState,
                    portraitDecodeContext,
                  ))}
                onload={() =>
                  (portraitDecodeState = loadRuntimeImageDecode(
                    portraitDecodeState,
                    portraitDecodeContext,
                  ))}
              />
            {:else}
              <div
                class:portrait-left={portrait.position === "left"}
                class:portrait-center={portrait.position === "center"}
                class:portrait-right={portrait.position === "right"}
                class="preview-portrait-fallback"
                role="img"
                aria-label={`${portrait.characterName}の立ち絵を表示できません`}
              >
                <span aria-hidden="true">{portrait.characterName.slice(0, 1)}</span>
              </div>
            {/if}
          {/each}
        </div>
        <div class="scene-label">{frame?.sceneTitle ?? activeScene.title}</div>
        {#if frame?.type === "choice"}
          <div class="choice-box">
            <strong>選択してください</strong>
            {#each frame.choices as choice (choice.id)}
              <button type="button" onclick={() => choose(choice.id)}>{choice.label}<span>›</span></button>
            {:else}
              <p>条件を満たす選択肢がありません。</p>
            {/each}
          </div>
        {:else if frame?.type === "end"}
          <div class="ending-card">
            <span>THE END</span>
            <strong>{frame.endingName ?? (frame.implicit ? "シーン終了" : "物語の終わり")}</strong>
            <button type="button" onclick={restartRuntime}>最初から</button>
          </div>
        {:else if frame?.type === "text"}
          <button class="novel-box" type="button" onclick={advance} aria-label="次のテキストへ">
            {#if speaker}<strong>{speaker}</strong>{/if}
            <p>{frame.text || "（テキスト未入力）"}</p>
            <span class="continue-mark">◆</span>
          </button>
        {:else if frame?.type === "stage"}
          <button class="ready-card stage-skip" type="button" onclick={advance} aria-label="演出を進める">
            <span>♬</span><strong>演出を処理中</strong><p>クリックで待機・フェードを打ち切れます。</p>
          </button>
        {:else}
          <div class="ready-card">
            <span>✦</span><strong>Runtime Preview</strong><p>開始シーンから分岐と変数操作を試せます。</p>
            <button type="button" onclick={startRuntime}>▶ プレビュー開始</button>
          </div>
        {/if}
      {:else}
        <div class="empty-stage-message"><span>✦</span><strong>開始シーンがありません</strong><p>ストーリー編集でシーンを作り、開始地点に設定してください。</p></div>
      {/if}
    </div>

    <div class="preview-controls">
      <div class="runtime-control-group progress-controls" role="group" aria-label="進行">
        <button class="play-button" type="button" onclick={runtimeState ? advance : startRuntime} disabled={!activeScene || frame?.type === "choice" || frame?.type === "end"} aria-label="次へ">
          {runtimeState ? "▶" : "▷"}
        </button>
        <span class="runtime-message">{runtimeMessage}</span>
      </div>
      <div class="runtime-control-group playback-controls" role="group" aria-label="再生">
        <RuntimePlayerControls
          settings={playerSettings}
          fullscreenActive={previewFullscreen}
          autoActive={playbackMode === "auto"}
          skipActive={playbackMode === "skip"}
          panelOpen={playerPanelOpen}
          disabled={frame?.type !== "text"}
          variant="preview"
          ontoggleauto={toggleAuto}
          ontoggleskip={toggleSkip}
          onupdate={updatePlayerSettings}
          ontogglefullscreen={toggleFullscreen}
          onpanelchange={(open) => (playerPanelOpen = open)}
        />
      </div>
      <div class="runtime-control-group save-controls" role="group" aria-label="セーブと履歴">
        <button type="button" onclick={quickSave} disabled={!runtimeState || saveBusy || runtimeOrigin.type === "scene" || stageProcessing || frame?.type === "stage"}>Save</button>
        <button type="button" onclick={quickLoad} disabled={!rootPath || saveBusy || runtimeOrigin.type === "scene" || stageProcessing || frame?.type === "stage"}>Load</button>
        <button type="button" onclick={() => void openRuntimeLibrary("save")} disabled={!rootPath || saveBusy || stageProcessing || frame?.type === "stage"}>Slots</button>
        <button type="button" onclick={() => void openRuntimeLibrary("backlog")}>Backlog</button>
      </div>
      <div class="runtime-control-group reset-controls" role="group" aria-label="初期化">
        <button type="button" onclick={resetRuntime} disabled={!runtimeState}>Reset</button>
      </div>
    </div>
  </div>

  <div class="runtime-inspector">
    <div class="project-summary">
      <div><strong>{project.characters.length}</strong><span>Characters</span></div>
      <div><strong>{project.story.scenes.length}</strong><span>Scenes</span></div>
      <div><strong>{runtimeState?.history.length ?? 0}</strong><span>History</span></div>
      <div><strong>{project.variables.length}</strong><span>Variables</span></div>
    </div>
    <div class="variable-monitor">
      <span>RUNTIME VARIABLES</span>
      {#if runtimeState && Object.keys(runtimeState.variables).length}
        {#each Object.entries(runtimeState.variables) as [id, value]}
          <div><strong>{variableLabel(id)}</strong><code>{String(value)}</code></div>
        {/each}
      {:else}
        <p>{project.variables.length ? "Runtime開始後に現在値を表示します。" : "変数はまだありません。"}</p>
      {/if}
    </div>
  </div>
</section>

{#key `${bgmElementGeneration}\u0000${bgmAsset?.id ?? ""}\u0000${bgmUrl ?? ""}`}
  {#if bgmUrl && bgmAsset}
    <audio
      bind:this={bgmElement}
      src={bgmUrl}
      loop
      oncanplay={(event) =>
        void startBgm(event.currentTarget, bgmAsset.id, bgmUrl)}
      onerror={(event) =>
        handleBgmError(
          event.currentTarget as HTMLAudioElement,
          bgmAsset.id,
          bgmUrl,
        )}
    ></audio>
  {/if}
{/key}

{#if runtimeLibraryTab}
  <RuntimeLibrary
    {project}
    state={runtimeState}
    summaries={saveSummaries}
    initialTab={runtimeLibraryTab}
    busy={saveBusy}
    canSave={runtimeOrigin.type === "project" && !stageProcessing && frame?.type !== "stage"}
    onclose={() => (runtimeLibraryTab = null)}
    onsave={saveRuntimeSlot}
    onload={loadRuntimeSlot}
    ondelete={deleteRuntimeSlot}
  />
{/if}

<style>
  .preview-panel { min-width: 0; background: #111219; padding-bottom: 18px; }
  .preview-heading { background: var(--panel); }
  .preview-tools { display: flex; align-items: center; gap: 10px; color: var(--text-subtle); font-size: 11px; }
  .runtime-pill { padding: 4px 7px; border: 1px solid var(--line); border-radius: 99px; color: var(--text-subtle); font-size: 10px; letter-spacing: .12em; }
  .runtime-pill.running { color: #a9e1c4; border-color: rgba(105,210,157,.28); background: rgba(76,163,119,.08); }
  audio { display: none; }
  .preview-frame { margin: 22px 26px 0; border: 1px solid rgba(255,255,255,.11); border-radius: 11px; overflow: hidden; background: #0b0c11; box-shadow: 0 18px 50px rgba(0,0,0,.3); }
  .preview-frame:fullscreen { width: 100vw; height: 100vh; margin: 0; border: 0; border-radius: 0; background: #0b0c11; }
  .preview-frame:fullscreen .stage { min-height: calc(100vh - 45px); }
  .stage { position: relative; min-height: 365px; overflow: hidden; background: linear-gradient(160deg, #794f61 0%, #ba766d 35%, #d49b78 58%, #634958 100%); background-size: cover; background-position: center; }
  .stage::before { content: ""; position: absolute; inset: 0; background: linear-gradient(90deg, rgba(30,28,44,.5), transparent 42%, rgba(66,37,46,.16)), repeating-linear-gradient(0deg, transparent 0 58px, rgba(255,255,255,.035) 59px 60px); }
  .stage.has-background .sun-glow, .stage.has-background .window-grid, .stage.has-background .desk-lines { display: none; }
  .stage.empty::after { content: ""; position: absolute; inset: 0; background: rgba(17,18,25,.56); backdrop-filter: blur(3px); }
  .sun-glow { position: absolute; width: 280px; height: 280px; border-radius: 50%; top: -80px; right: 3%; background: radial-gradient(circle, rgba(255,226,160,.85), rgba(255,175,112,.35) 38%, transparent 70%); filter: blur(3px); }
  .window-grid { position: absolute; inset: 28px 4% 80px 34%; display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; transform: perspective(500px) rotateY(-4deg); }
  .window-grid i { border: 7px solid rgba(69,53,64,.62); background: linear-gradient(150deg, rgba(255,211,160,.72), rgba(194,107,99,.2)); }
  .desk-lines { position: absolute; left: -2%; right: -2%; bottom: 12%; display: flex; justify-content: space-around; }
  .desk-lines i { width: 27%; height: 75px; background: linear-gradient(#6c4950, #3c303b); clip-path: polygon(8% 0, 94% 0, 100% 100%, 0 100%); }
  .preview-portraits { position: absolute; z-index: 1; inset: 0; pointer-events: none; }
  .screen-fade {
    position: absolute;
    z-index: 2;
    inset: 0;
    background: #000;
    opacity: 0;
    pointer-events: none;
    transition-property: opacity;
    transition-timing-function: linear;
  }
  .screen-fade.instant { transition-duration: 0ms !important; }
  .preview-portrait { position: absolute; bottom: 55px; width: min(40%, 245px); height: 78%; object-fit: contain; object-position: bottom; filter: drop-shadow(0 10px 18px rgba(29,20,34,.32)); }
  .preview-portrait-fallback { position: absolute; bottom: 75px; width: min(25%, 145px); aspect-ratio: .62; display: grid; place-items: center; border-radius: 50% 50% 13% 13%; color: rgba(255,255,255,.24); background: linear-gradient(145deg, rgba(45,35,58,.72), rgba(92,62,80,.58)); font-size: 42px; }
  .portrait-left { left: 1%; }
  .portrait-center { left: 50%; transform: translateX(-50%); }
  .portrait-right { right: 1%; }
  .scene-label { position: absolute; z-index: 3; top: 16px; left: 17px; padding: 5px 8px; border-radius: 4px; color: rgba(255,255,255,.8); background: rgba(20,18,27,.38); backdrop-filter: blur(7px); font-size: 10px; letter-spacing: .08em; }
  .novel-box { position: absolute; z-index: 3; left: 4%; right: 4%; bottom: 16px; width: 92%; min-height: 89px; padding: 15px 47px 14px 18px; border: 1px solid rgba(255,255,255,.2); border-radius: 7px; text-align: left; color: inherit; background: rgba(24,21,31,.86); backdrop-filter: blur(12px); box-shadow: 0 8px 22px rgba(18,11,25,.25); cursor: pointer; }
  .novel-box strong { display: block; color: #d8ccff; font-size: 12px; margin-bottom: 5px; }
  .novel-box p { margin: 0; color: #f1edf2; font-size: 12px; line-height: 1.8; }
  .continue-mark { position: absolute; right: 16px; bottom: 13px; color: #c1b5ff; font-size: 10px; }
  .choice-box { position: absolute; z-index: 3; left: 12%; right: 12%; bottom: 24px; display: grid; gap: 7px; padding: 14px; border: 1px solid rgba(255,255,255,.18); border-radius: 10px; background: rgba(20,18,29,.89); backdrop-filter: blur(13px); }
  .choice-box > strong { margin-bottom: 2px; color: #d7d1ed; font-size: 10px; }
  .choice-box button { min-height: 36px; display: flex; justify-content: space-between; padding: 9px 11px; border: 1px solid var(--line); border-radius: 7px; color: #eceaf3; background: rgba(255,255,255,.05); cursor: pointer; font-size: 11px; }
  .choice-box button:hover { border-color: rgba(141,124,255,.55); background: rgba(124,106,226,.16); }
  .choice-box p { margin: 3px 0; color: #d39b9b; font-size: 11px; }
  .ending-card, .ready-card, .empty-stage-message { position: absolute; z-index: 3; inset: 0; display: grid; place-items: center; align-content: center; text-align: center; background: rgba(17,14,25,.34); }
  .ending-card > span { color: #bab1e8; font-size: 10px; letter-spacing: .35em; }
  .ending-card strong { margin: 7px 0 15px; font-size: 18px; }
  .ending-card button, .ready-card button { min-height: 36px; padding: 0 14px; border: 1px solid rgba(255,255,255,.2); border-radius: 8px; color: white; background: rgba(124,106,226,.78); cursor: pointer; font-size: 12px; }
  .ready-card > span, .empty-stage-message > span { width: 43px; height: 43px; display: grid; place-items: center; margin-bottom: 10px; border-radius: 13px; color: #b8adff; background: rgba(123,104,226,.18); }
  .ready-card strong, .empty-stage-message strong { font-size: 13px; }
  .ready-card p, .empty-stage-message p { margin: 6px 0 13px; color: #aaa5b1; font-size: 11px; }
  .preview-controls { min-height: 52px; display: flex; align-items: center; flex-wrap: wrap; gap: 6px 9px; padding: 7px 12px; color: var(--text-muted); font-size: 10px; }
  .runtime-control-group { min-width: 0; display: flex; align-items: center; gap: 4px; }
  .runtime-control-group > button { min-height: 36px; padding: 0 9px; border: 1px solid var(--line); border-radius: 7px; color: #b8b0e1; background: #171820; cursor: pointer; font-size: 10px; }
  .runtime-control-group > button:disabled { opacity: .42; cursor: not-allowed; }
  .progress-controls { flex: 1 1 160px; }
  .runtime-message { min-width: 0; line-height: 1.4; }
  .playback-controls,
  .save-controls,
  .reset-controls { flex: 0 0 auto; }
  .reset-controls { padding-left: 8px; border-left: 1px solid var(--line); }
  .preview-controls .play-button { width: 36px; padding: 0; border: 0; color: #e4dfff; background: rgba(129,111,229,.24); }
  .runtime-inspector { display: grid; grid-template-columns: 1fr 190px; gap: 10px; margin: 13px 26px 0; }
  .project-summary { display: grid; grid-template-columns: repeat(4, 1fr); border: 1px solid var(--line); border-radius: 9px; overflow: hidden; }
  .project-summary div { display: flex; align-items: baseline; gap: 5px; padding: 9px; background: #16171f; border-right: 1px solid var(--line); }
  .project-summary div:last-child { border-right: 0; }
  .project-summary strong { font-size: 13px; }
  .project-summary span { color: var(--text-subtle); font-size: 10px; text-transform: uppercase; }
  .variable-monitor { max-height: 75px; overflow: auto; padding: 8px 10px; border: 1px solid var(--line); border-radius: 9px; background: #16171f; }
  .variable-monitor > span { display: block; margin-bottom: 5px; color: var(--text-subtle); font-size: 10px; letter-spacing: .12em; }
  .variable-monitor div { display: flex; justify-content: space-between; gap: 8px; margin-top: 3px; font-size: 10px; }
  .variable-monitor code { color: #ada3e7; }
  .variable-monitor p { margin: 3px 0 0; color: var(--text-subtle); font-size: 10px; }
  @media (max-width: 620px) {
    .preview-frame, .runtime-inspector { margin-left: 14px; margin-right: 14px; }
    .stage { min-height: 300px; }
    .runtime-inspector { grid-template-columns: 1fr; }
    .preview-portrait { width: 48%; height: 72%; }
    .preview-portrait-fallback { width: 29%; bottom: 82px; font-size: 32px; }
    .portrait-left { left: -8%; }
    .portrait-right { right: -8%; }
  }
</style>
