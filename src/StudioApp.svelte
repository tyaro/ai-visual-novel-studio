<script lang="ts">
  import { getCurrentWindow } from "@tauri-apps/api/window";
  import { onMount } from "svelte";
  import AiSettingsModal from "./lib/components/AiSettingsModal.svelte";
  import AssistantWorkspace from "./lib/components/AssistantWorkspace.svelte";
  import AssetLibrary from "./lib/components/AssetLibrary.svelte";
  import BranchExplorer from "./lib/components/BranchExplorer.svelte";
  import BuildModal from "./lib/components/BuildModal.svelte";
  import CharacterEditor from "./lib/components/CharacterEditor.svelte";
  import DraftGuardModal from "./lib/components/DraftGuardModal.svelte";
  import NewProjectModal from "./lib/components/NewProjectModal.svelte";
  import ProjectCompletionNavigator from "./lib/components/ProjectCompletionNavigator.svelte";
  import ProjectSettingsEditor from "./lib/components/ProjectSettingsEditor.svelte";
  import ProjectSearchModal from "./lib/components/ProjectSearchModal.svelte";
  import RecoveryBanner from "./lib/components/RecoveryBanner.svelte";
  import RuntimePreview from "./lib/components/RuntimePreview.svelte";
  import StoryEditor from "./lib/components/StoryEditor.svelte";
  import StoryBibleEditor from "./lib/components/StoryBibleEditor.svelte";
  import StudioModeTabs from "./lib/components/StudioModeTabs.svelte";
  import StudioToolbar from "./lib/components/StudioToolbar.svelte";
  import VariableEditor from "./lib/components/VariableEditor.svelte";
  import WorkspaceViewControls from "./lib/components/WorkspaceViewControls.svelte";
  import { createAiGateway } from "./lib/ai/gateway";
  import { commandLabel } from "./lib/ai/proposal";
  import {
    DEFAULT_AI_PROVIDER,
    type AiProviderConfig,
    type ChatMessage,
  } from "./lib/ai/types";
  import {
    createAssistantLifecycleCoordinator,
    type AssistantLifecycleUpdate,
    type PreparedAssistantRequest,
  } from "./lib/assistant/assistant-lifecycle";
  import { createAssistantSessionCoordinator } from "./lib/assistant/assistant-session";
  import type { AssistantWorkspaceActions } from "./lib/assistant/assistant-workspace";
  import {
    createChatHistoryCoordinator,
    createChatHistoryTarget,
    isChatHistoryTargetActive,
  } from "./lib/assistant/chat-history-coordinator";
  import {
    applyStoryBibleCommand,
    createEmptyStoryBible,
    reconcileStoryBible,
  } from "./lib/bible/story-bible";
  import type {
    StoryBibleCommand,
    StudioStoryBible,
  } from "./lib/bible/types";
  import { findAssetReferences } from "./lib/domain/asset-references";
  import {
    applyProjectCommand,
    applyProjectCommands,
    type DuplicateNodeCommand,
    type DuplicateSceneCommand,
    type ProjectCommand,
  } from "./lib/domain/commands";
  import {
    assessBuildReadiness,
    canStartBuild,
    type BuildReadiness,
  } from "./lib/domain/build-readiness";
  import { inspectProject } from "./lib/domain/inspector";
  import { sampleProject } from "./lib/domain/sample-project";
  import type { Asset, AssetType, Project } from "./lib/domain/types";
  import {
    type EditorDraftGuard,
  } from "./lib/editor/draft-guard";
  import { createDraftTransitionCoordinator } from "./lib/editor/draft-transition-coordinator";
  import {
    createStudioEditHistory,
    createStudioSnapshot,
    recordStudioEdit,
    redoStudioEdit,
    studioProjectsEqual,
    studioStoryBiblesEqual,
    undoStudioEdit,
    type StudioEditHistory,
    type StudioSnapshot,
  } from "./lib/history/studio-history";
  import { applySceneStudioDuplication } from "./lib/history/scene-duplication";
  import type { GuidedWorkflowId } from "./lib/guided/workflows";
  import {
    assessProjectCompletion,
    type ProjectCompletionStepId,
  } from "./lib/guided/project-completion";
  import {
    selectAssetFiles,
    selectBuildOutputParent,
    selectProjectFile,
    selectProjectParent,
  } from "./lib/project/dialogs";
  import { getStudioCapabilities } from "./lib/project/capabilities";
  import { createProjectGateway, normalizeProjectError } from "./lib/project/gateway";
  import type { BuildReceipt, ProjectSession } from "./lib/project/types";
  import type {
    ProjectSearchResult,
    ProjectSearchTarget,
  } from "./lib/search/project-search";
  import type {
    StudioAutosaveState,
    StudioBusyAction,
  } from "./lib/studio/studio-toolbar";
  import type { StudioEditorMode } from "./lib/studio/editor-mode";
  import type { WorkspaceViewMode } from "./lib/workspace/layout";

  const gateway = createProjectGateway();
  const aiGateway = createAiGateway();
  const studioCapabilities = getStudioCapabilities(gateway.native);
  const draftTransition = createDraftTransitionCoordinator();
  const assistantSession = createAssistantSessionCoordinator();
  const chatHistory = createChatHistoryCoordinator(gateway);
  const assistantLifecycle = createAssistantLifecycleCoordinator(
    assistantSession,
    aiGateway,
    normalizeProjectError,
  );

  let project: Project = structuredClone(sampleProject);
  let session: ProjectSession | null = null;
  let isDirty = false;
  let autosaveState: StudioAutosaveState = "idle";
  let lastAutosavedAt = "";
  let autosaveTimer: ReturnType<typeof setTimeout> | undefined;
  let busyAction: StudioBusyAction = null;
  let notification = "";
  let notificationKind: "success" | "error" = "success";
  let notificationTimer: ReturnType<typeof setTimeout> | undefined;
  let thumbnails: Record<string, string> = {};
  let storyBible: StudioStoryBible = createEmptyStoryBible(project.id);
  let storyBibleBusy = false;
  let storyBiblePendingSaves = 0;
  let storyBibleSaveChain: Promise<void> = Promise.resolve();
  let editHistory: StudioEditHistory = createStudioEditHistory();

  let showNewProject = false;
  let newProjectTitle = "新しい物語";
  let newProjectParent = gateway.native ? "" : "browser://projects";
  let newProjectError = "";
  let showBuild = false;
  let buildOutputParent = "";
  let buildBusy = false;
  let buildError = "";
  let buildResult: BuildReceipt | null = null;
  let buildWarningAcknowledgement = "";
  let buildReadiness: BuildReadiness = assessBuildReadiness(project);
  let buildWarningSignature = "";
  let buildWarningsAcknowledged = false;

  let aiConfig = loadAiConfig();
  let showAiSettings = false;
  let aiSettingsBusy = false;
  let aiSettingsError = "";
  let credentialRegistered = false;
  let inspectorVisible = false;
  let inspectionRevision = 0;
  let editorRevision = 0;
  let editorMode: StudioEditorMode = "chat";
  let editorFocus: ProjectSearchTarget | null = null;
  let scenePreviewRequest: {
    requestId: number;
    sceneId: string;
  } | null = null;
  let scenePreviewRequestId = 0;
  let runtimePreviewed = false;
  let projectSearchVisible = false;
  let allowWindowClose = false;
  let workspaceViewMode: WorkspaceViewMode = "split";
  let assetsCollapsed = false;

  const assistantWorkspaceActions: AssistantWorkspaceActions = {
    resetConversation,
    openSettings: openAiSettings,
    setMode: setAssistantMode,
    retryFailedRequest: retryFailedAiRequest,
    continueOffline: continueWithOfflineFallback,
    dismissFailure: dismissAiFailure,
    applyProposal: applyPendingProposal,
    discardProposal: discardPendingProposal,
    beginRecommendedWorkflow,
    beginWorkflow: beginGuidedWorkflow,
    openInspector,
    closeInspector: () => (inspectorVisible = false),
    refreshInspector,
    sendMessage,
  };

  $: inspectionFindings = inspectWithRevision(project, inspectionRevision);
  $: buildReadiness = assessBuildReadiness(project);
  $: buildWarningSignature = makeBuildWarningSignature(
    project,
    buildReadiness,
  );
  $: buildWarningsAcknowledged =
    buildReadiness.warnings.length > 0 &&
    buildWarningAcknowledgement === buildWarningSignature;
  $: undoHistoryEntry = editHistory.undo[editHistory.undo.length - 1] ?? null;
  $: redoHistoryEntry = editHistory.redo[editHistory.redo.length - 1] ?? null;
  $: providerLabel = getProviderLabel(aiConfig, aiGateway.native);
  $: projectCompletion = assessProjectCompletion(project, runtimePreviewed);

  onMount(() => {
    if (aiGateway.native) void refreshCredentialState();
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!$draftTransition.activeGuard?.dirty) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);

    let disposed = false;
    let unlistenClose: (() => void) | undefined;
    if (gateway.native) {
      void getCurrentWindow()
        .onCloseRequested((event) => {
          if (allowWindowClose || !$draftTransition.activeGuard?.dirty) return;
          event.preventDefault();
          draftTransition.request(closeWindowAfterDraftResolution);
        })
        .then((unlisten) => {
          if (disposed) unlisten();
          else unlistenClose = unlisten;
        });
    }

    return () => {
      disposed = true;
      unlistenClose?.();
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  });

  function openNewProjectModal(): void {
    draftTransition.request(showNewProjectModal);
  }

  function showNewProjectModal(): void {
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
      showNewProject = false;
      notify(studioCapabilities.createSuccessMessage, "success");
    } catch (error) {
      newProjectError = normalizeProjectError(error).message;
    } finally {
      busyAction = null;
    }
  }

  function openExistingProject(): void {
    draftTransition.request(openExistingProjectAfterDraft);
  }

  async function openExistingProjectAfterDraft(): Promise<void> {
    if (!confirmReplaceCurrentProject()) return;
    busyAction = "open";
    try {
      const selected = await selectProjectFile();
      if (!selected) return;
      const opened = await gateway.openProject(selected);
      await activateSession(opened);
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
    if (busyAction || buildBusy) return;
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
      notify(studioCapabilities.saveSuccessMessage, "success");
    } catch (error) {
      notify(normalizeProjectError(error).message, "error");
    } finally {
      busyAction = null;
    }
  }

  function openBuildModal(): void {
    draftTransition.request(showBuildModal);
  }

  function showBuildModal(): void {
    if (!gateway.native) {
      notify("Windows向けBuildはデスクトップアプリで利用できます。", "error");
      return;
    }
    if (!session) {
      notify("BuildするProjectを新規作成または開いてください。", "error");
      return;
    }
    buildError = "";
    buildResult = null;
    buildWarningAcknowledgement = "";
    inspectionRevision += 1;
    showBuild = true;
  }

  async function chooseBuildOutput(): Promise<void> {
    try {
      const selected = await selectBuildOutputParent();
      if (selected) buildOutputParent = selected;
    } catch (error) {
      buildError = normalizeProjectError(error).message;
    }
  }

  async function buildWindowsGame(): Promise<void> {
    if (!session || !buildOutputParent || buildBusy) return;
    const readiness = assessBuildReadiness(project);
    const warningsAcknowledged =
      readiness.warnings.length > 0 &&
      buildWarningAcknowledgement ===
        makeBuildWarningSignature(project, readiness);
    if (!canStartBuild(readiness, warningsAcknowledged)) {
      buildError =
        readiness.errors.length > 0
          ? `${readiness.errors.length}件のエラーを解消してからBuildしてください。`
          : "注意事項を確認してからBuildしてください。";
      inspectionRevision += 1;
      return;
    }
    buildBusy = true;
    buildError = "";
    buildResult = null;
    if (autosaveTimer) clearTimeout(autosaveTimer);
    try {
      const saved = await gateway.saveProject({
        rootPath: session.rootPath,
        project: structuredClone(project),
      });
      session = saved;
      project = saved.project;
      isDirty = false;
      autosaveState = "idle";
      buildResult = await gateway.buildWindowsGame({
        rootPath: saved.rootPath,
        outputParent: buildOutputParent,
      });
      notify("Windows向け作品フォルダを生成しました。", "success");
    } catch (error) {
      buildError = normalizeProjectError(error).message;
    } finally {
      buildBusy = false;
    }
  }

  function recoverAutosave(): void {
    draftTransition.request(recoverAutosaveAfterDraft);
  }

  async function recoverAutosaveAfterDraft(): Promise<void> {
    if (!session) return;
    busyAction = "recover";
    try {
      const recovered = await gateway.recoverProject(session.rootPath);
      project = recovered;
      await restoreStoryBible({ ...session, project: recovered });
      editorRevision += 1;
      if ($assistantSession.pendingProposal) {
        settlePendingProposal("変更案 · Project復旧により破棄");
      }
      editHistory = createStudioEditHistory();
      clearAiTransientState(true);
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
      queueStoryBibleSave(session, project, storyBible);
      notify("復旧データを破棄しました。", "success");
    } catch (error) {
      notify(normalizeProjectError(error).message, "error");
    } finally {
      busyAction = null;
    }
  }

  async function importAssets(importType: AssetType): Promise<boolean> {
    if (!session) {
      notify("先にプロジェクトを新規作成または開いてください。", "error");
      return false;
    }
    if (!gateway.native) {
      notify("アセット取込はデスクトップアプリで利用できます。", "error");
      return false;
    }
    busyAction = "import";
    try {
      const selected = await selectAssetFiles(importType);
      if (selected.length === 0) return false;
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
      applyProjectTransition(
        `${importedCount}件のアセットを取り込み`,
        nextProject,
      );
      notify(`${importedCount}件のアセットを取り込みました。`, "success");
      return true;
    } catch (error) {
      notify(normalizeProjectError(error).message, "error");
      return false;
    } finally {
      busyAction = null;
    }
  }

  function setAssistantMode(nextMode: "guide" | "ai"): void {
    handleAssistantLifecycleUpdate(
      assistantLifecycle.setMode(nextMode),
    );
  }

  function beginGuidedWorkflow(
    workflowId: GuidedWorkflowId,
    recommendation?: string,
  ): void {
    handleAssistantLifecycleUpdate(
      assistantLifecycle.beginGuidedWorkflow(
        workflowId,
        project,
        recommendation,
      ),
    );
  }

  function beginRecommendedWorkflow(): void {
    handleAssistantLifecycleUpdate(
      assistantLifecycle.beginRecommendedWorkflow(project),
    );
  }

  function sendGuidedAnswer(): void {
    handleAssistantLifecycleUpdate(
      assistantLifecycle.submitGuidedAnswer(project),
    );
  }

  async function sendMessage(): Promise<void> {
    if ($assistantSession.mode === "guide") {
      sendGuidedAnswer();
      return;
    }

    const result = assistantLifecycle.prepareAiRequest({
      project,
      storyBible,
      provider: aiConfig,
    });
    if (result.status === "ignored") return;
    if (result.status === "invalid") {
      notify(result.error.message, "error");
      return;
    }
    if (
      result.prepared.requiresSensitiveConfirmation &&
      !window.confirm(
        "選択した設定資料に秘密または伏線が含まれています。外部AI Providerへ送信してよいですか？",
      )
    ) {
      return;
    }
    await executePreparedAiRequest(result.prepared);
  }

  async function executePreparedAiRequest(
    prepared: PreparedAssistantRequest,
  ): Promise<void> {
    const begun = assistantLifecycle.beginAiRequest(prepared);
    if (!begun) return;
    persistAssistantMessages(begun.historyMessages);

    const result = await assistantLifecycle.executeAiRequest(begun);
    if (result.status === "completed") {
      persistAssistantMessages(result.historyMessages);
    } else if (result.status === "failure") {
      notify(result.error.message, "error");
    }
  }

  async function retryFailedAiRequest(): Promise<void> {
    const prepared = assistantLifecycle.prepareRetry(aiConfig);
    if (prepared) await executePreparedAiRequest(prepared);
  }

  function continueWithOfflineFallback(): void {
    handleAssistantLifecycleUpdate(
      assistantLifecycle.continueOffline(project),
    );
  }

  function dismissAiFailure(): void {
    assistantLifecycle.dismissFailure();
  }

  function applyPendingProposal(): void {
    const application = assistantLifecycle.prepareProposalApply();
    if (
      !application ||
      !applyProjectTransition(
        application.label,
        application.nextProject,
        true,
      )
    ) {
      return;
    }
    handleAssistantLifecycleUpdate(
      assistantLifecycle.confirmProposalApplied(),
    );
    notify(application.notification, "success");
  }

  function discardPendingProposal(): void {
    handleAssistantLifecycleUpdate(
      assistantLifecycle.discardProposal(),
    );
  }

  function settlePendingProposal(commandLabel: string): void {
    handleAssistantLifecycleUpdate(
      assistantLifecycle.discardProposal(commandLabel),
    );
  }

  function handleAssistantLifecycleUpdate(
    update: AssistantLifecycleUpdate,
  ): void {
    persistAssistantMessages(update.historyMessages);
    if (update.notificationError) {
      notify(update.notificationError.message, "error");
    }
  }

  function persistAssistantMessages(
    messages: ChatMessage[] | undefined,
  ): void {
    if (messages && session) queueChatHistorySave(session, messages);
  }

  async function resetConversation(): Promise<void> {
    if (
      $assistantSession.chatHistoryBusy ||
      !window.confirm("このProjectの制作アシスト履歴をリセットしますか？ Project本体は変更されません。")
    ) {
      return;
    }
    const activeSession = session;
    const previousState = assistantSession.snapshot();
    assistantLifecycle.invalidate();
    const resetMessages = assistantSession.resetForProject(project.title);
    if (!activeSession) return;
    const target = createChatHistoryTarget(activeSession);

    assistantSession.setChatHistoryBusy(true);
    try {
      const result = await chatHistory.reset(target, resetMessages);
      if (!isChatHistoryTargetActive(target, session)) return;
      if (result.ok) {
        notify("AI会話履歴をリセットしました。", "success");
      } else {
        assistantSession.restore(previousState);
        notify(normalizeProjectError(result.error).message, "error");
      }
    } finally {
      assistantSession.setChatHistoryBusy(false);
    }
  }

  function openInspector(): void {
    inspectionRevision += 1;
    inspectorVisible = true;
  }

  function refreshInspector(): void {
    inspectionRevision += 1;
    notify("現在のProjectを再検査しました。", "success");
  }

  function acknowledgeBuildWarnings(acknowledged: boolean): void {
    buildWarningAcknowledgement = acknowledged
      ? buildWarningSignature
      : "";
  }

  function openInspectorFromBuild(): void {
    showBuild = false;
    editorMode = "chat";
    editorFocus = null;
    inspectionRevision += 1;
    inspectorVisible = true;
  }

  function openBranchScene(sceneId: string): void {
    editorFocus = {
      mode: "story",
      sceneId,
    };
    editorMode = "story";
  }

  function handleDraftGuardChange(guard: EditorDraftGuard | null): void {
    draftTransition.setGuard(guard);
  }

  function changeEditorMode(nextMode: StudioEditorMode): void {
    if (nextMode === editorMode) return;
    draftTransition.request(() => {
      draftTransition.setGuard(null);
      editorFocus = null;
      editorMode = nextMode;
    });
  }

  function openCompletionGuide(
    workflowId: Extract<GuidedWorkflowId, "protagonist" | "openingScene">,
  ): void {
    draftTransition.request(() => {
      draftTransition.setGuard(null);
      editorFocus = null;
      editorMode = "chat";
      beginGuidedWorkflow(workflowId);
    });
  }

  function handleCompletionStep(stepId: ProjectCompletionStepId): void {
    if (stepId === "settings") {
      changeEditorMode("settings");
      return;
    }
    if (stepId === "protagonist") {
      if (
        project.characters.some(
          (character) => character.role === "protagonist",
        )
      ) {
        changeEditorMode("characters");
      } else {
        openCompletionGuide("protagonist");
      }
      return;
    }
    if (stepId === "opening") {
      const startSceneId = project.story.startSceneId;
      if (
        startSceneId &&
        project.story.scenes.some((scene) => scene.id === startSceneId)
      ) {
        draftTransition.request(() => {
          draftTransition.setGuard(null);
          editorFocus = { mode: "story", sceneId: startSceneId };
          editorMode = "story";
          editorRevision += 1;
        });
      } else {
        openCompletionGuide("openingScene");
      }
      return;
    }
    if (stepId === "ending") {
      changeEditorMode("branches");
      return;
    }
    if (stepId === "preview") {
      focusRuntimePreview();
      return;
    }
    openBuildModal();
  }

  function focusRuntimePreview(): void {
    const preview = document.querySelector<HTMLElement>(".preview-panel");
    preview?.scrollIntoView({ behavior: "smooth", block: "start" });
    requestAnimationFrame(() => {
      document
        .querySelector<HTMLButtonElement>(
          ".preview-panel .ready-card button, .preview-panel .play-button",
        )
        ?.focus();
    });
  }

  function handleRuntimeActivityChange(active: boolean): void {
    if (runtimePreviewed !== active) runtimePreviewed = active;
  }

  function openProjectSearch(): void {
    if ($draftTransition.pending || $draftTransition.busy) return;
    projectSearchVisible = true;
  }

  function selectProjectSearchResult(result: ProjectSearchResult): void {
    projectSearchVisible = false;
    draftTransition.request(() => {
      draftTransition.setGuard(null);
      editorFocus = result.target;
      editorMode = result.target.mode;
      editorRevision += 1;
    });
  }

  async function closeWindowAfterDraftResolution(): Promise<void> {
    try {
      if (autosaveTimer) clearTimeout(autosaveTimer);
      if (session) {
        const saved = await gateway.saveProject({
          rootPath: session.rootPath,
          project: structuredClone(project),
        });
        session = saved;
        project = saved.project;
        isDirty = false;
        autosaveState = "idle";
        await storyBibleSaveChain;
      }
      allowWindowClose = true;
      await getCurrentWindow().close();
    } catch (error) {
      allowWindowClose = false;
      notify(normalizeProjectError(error).message, "error");
    }
  }

  function handleProjectCommand(command: ProjectCommand): boolean {
    const result = applyProjectCommand(project, command);
    if (!result.ok) {
      notify(result.error.message, "error");
      return false;
    }
    return applyProjectTransition(commandLabel(command), result.project);
  }

  function handleProjectCommands(
    label: string,
    commands: ProjectCommand[],
  ): boolean {
    const result = applyProjectCommands(project, commands);
    if (!result.ok) {
      notify(result.error.message, "error");
      return false;
    }
    return applyProjectTransition(label, result.project);
  }

  function handleStoryBibleCommand(command: StoryBibleCommand): boolean {
    const result = applyStoryBibleCommand(storyBible, command, project);
    if (!result.ok) {
      notify(result.error.message, "error");
      return false;
    }
    return recordAndApplyStudioEdit(
      storyBibleCommandLabel(command),
      project,
      result.bible,
      true,
    );
  }

  function handleDuplicateScene(
    command: DuplicateSceneCommand,
    copySceneNote: boolean,
  ): boolean {
    const sourceTitle =
      project.story.scenes.find(
        (scene) => scene.id === command.payload.sourceSceneId,
      )?.title ?? command.payload.sourceSceneId;
    const result = applySceneStudioDuplication(
      project,
      storyBible,
      command,
      copySceneNote,
    );
    if (!result.ok) {
      notify(result.error.message, "error");
      return false;
    }

    const applied = recordAndApplyStudioEdit(
      `シーン「${sourceTitle}」を複製`,
      result.project,
      result.bible,
    );
    if (!applied) return false;
    draftTransition.setGuard(null);
    editorFocus = {
      mode: "story",
      sceneId: command.payload.duplicateSceneId,
    };
    editorRevision += 1;
    notify(
      result.copiedSceneNote
        ? `シーン「${sourceTitle}」とシーン補足を複製しました。`
        : `シーン「${sourceTitle}」を複製しました。`,
      "success",
    );
    return true;
  }

  function handleDuplicateNode(command: DuplicateNodeCommand): boolean {
    const result = applyProjectCommand(project, command);
    if (!result.ok) {
      notify(result.error.message, "error");
      return false;
    }
    const applied = applyProjectTransition(
      `Node「${command.payload.sourceNodeId}」を複製`,
      result.project,
    );
    if (!applied) return false;
    draftTransition.setGuard(null);
    editorFocus = {
      mode: "story",
      sceneId: command.payload.sceneId,
      nodeId: command.payload.duplicateNodeId,
    };
    editorRevision += 1;
    notify("Nodeを複製しました。", "success");
    return true;
  }

  function handleScenePreview(sceneId: string): void {
    if (!project.story.scenes.some((scene) => scene.id === sceneId)) {
      notify("プレビュー対象のSceneが見つかりません。", "error");
      return;
    }
    scenePreviewRequestId += 1;
    scenePreviewRequest = {
      requestId: scenePreviewRequestId,
      sceneId,
    };
  }

  function applyProjectTransition(
    label: string,
    nextProject: Project,
    preserveAiState = false,
  ): boolean {
    const nextBible = reconcileStoryBible(storyBible, nextProject);
    return recordAndApplyStudioEdit(
      label,
      nextProject,
      nextBible,
      preserveAiState,
    );
  }

  function recordAndApplyStudioEdit(
    label: string,
    nextProject: Project,
    nextBible: StudioStoryBible,
    preserveAiState = false,
  ): boolean {
    const result = recordStudioEdit(
      editHistory,
      label,
      createStudioSnapshot(project, storyBible),
      createStudioSnapshot(nextProject, nextBible),
    );
    if (!result.recorded) return false;
    editHistory = result.history;
    applyStudioSnapshot(result.entry.after, { preserveAiState });
    return true;
  }

  function undoLastEdit(): void {
    draftTransition.request(performUndoLastEdit);
  }

  function performUndoLastEdit(): void {
    if (busyAction || buildBusy) return;
    const result = undoStudioEdit(editHistory);
    if (!result.applied) return;
    editHistory = result.history;
    applyStudioSnapshot(result.snapshot, { refreshTimestamps: true });
    notify(`「${result.entry.label}」を元に戻しました。`, "success");
  }

  function redoLastEdit(): void {
    draftTransition.request(performRedoLastEdit);
  }

  function performRedoLastEdit(): void {
    if (busyAction || buildBusy) return;
    const result = redoStudioEdit(editHistory);
    if (!result.applied) return;
    editHistory = result.history;
    applyStudioSnapshot(result.snapshot, { refreshTimestamps: true });
    notify(`「${result.entry.label}」をやり直しました。`, "success");
  }

  function applyStudioSnapshot(
    source: StudioSnapshot,
    options: {
      preserveAiState?: boolean;
      refreshTimestamps?: boolean;
    } = {},
  ): void {
    const snapshot = createStudioSnapshot(source.project, source.storyBible);
    const projectChanged = !studioProjectsEqual(project, snapshot.project);
    const bibleChanged = !studioStoryBiblesEqual(
      storyBible,
      snapshot.storyBible,
    );
    if (!projectChanged && !bibleChanged) return;

    if (options.refreshTimestamps) {
      const now = new Date().toISOString();
      if (projectChanged) snapshot.project.updatedAt = now;
      if (bibleChanged) snapshot.storyBible.updatedAt = now;
    }
    if (projectChanged && !options.preserveAiState) {
      if ($assistantSession.pendingProposal) {
        settlePendingProposal("変更案 · Project編集により破棄");
      }
      clearAiTransientState();
    }
    if (projectChanged) {
      project = snapshot.project;
      isDirty = true;
      scheduleAutosave();
    }
    if (bibleChanged) {
      storyBible = snapshot.storyBible;
      if (session) queueStoryBibleSave(session, snapshot.project, storyBible);
    }
    if (!projectChanged && bibleChanged && options.refreshTimestamps) {
      isDirty = true;
      autosaveState = "idle";
    }
    if (options.refreshTimestamps) editorRevision += 1;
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
    draftTransition.clear();
    editorFocus = null;
    projectSearchVisible = false;
    session = nextSession;
    project = nextSession.project;
    editHistory = createStudioEditHistory();
    assistantLifecycle.invalidate(true);
    assistantSession.resetForProject(nextSession.project.title);
    isDirty = false;
    autosaveState = "idle";
    lastAutosavedAt = "";
    thumbnails = {};
    storyBible = createEmptyStoryBible(nextSession.project.id);
    await Promise.all([
      refreshThumbnails(nextSession),
      restoreChatHistory(nextSession),
      restoreStoryBible(nextSession),
    ]);
    editorRevision += 1;
  }

  async function restoreStoryBible(nextSession: ProjectSession): Promise<void> {
    try {
      const restored = await gateway.loadStoryBible(
        {
          rootPath: nextSession.rootPath,
          projectId: nextSession.project.id,
        },
        nextSession.project,
      );
      if (
        session?.rootPath === nextSession.rootPath &&
        project.id === nextSession.project.id
      ) {
        storyBible = restored;
      }
    } catch (error) {
      if (session?.rootPath === nextSession.rootPath) {
        storyBible = createEmptyStoryBible(nextSession.project.id);
      }
      notify(`設定資料を復元できませんでした。${normalizeProjectError(error).message}`, "error");
    }
  }

  function queueStoryBibleSave(
    targetSession: ProjectSession,
    targetProject: Project,
    nextBible: StudioStoryBible,
  ): void {
    const snapshot = structuredClone(nextBible);
    const projectSnapshot = structuredClone(targetProject);
    storyBiblePendingSaves += 1;
    storyBibleBusy = true;
    storyBibleSaveChain = storyBibleSaveChain
      .catch(() => undefined)
      .then(async () => {
        await gateway.saveStoryBible(
          {
            rootPath: targetSession.rootPath,
            projectId: targetSession.project.id,
            bible: snapshot,
          },
          projectSnapshot,
        );
      })
      .catch((error) => {
        notify(`設定資料を保存できませんでした。${normalizeProjectError(error).message}`, "error");
      })
      .finally(() => {
        storyBiblePendingSaves = Math.max(0, storyBiblePendingSaves - 1);
        storyBibleBusy = storyBiblePendingSaves > 0;
      });
  }

  async function restoreChatHistory(nextSession: ProjectSession): Promise<void> {
    const target = createChatHistoryTarget(nextSession);
    const result = await chatHistory.load(target);
    if (!isChatHistoryTargetActive(result.target, session)) return;

    assistantSession.setMessages(result.messages);
    if (result.loadError) {
      notify(
        `AI会話履歴を復元できませんでした。${normalizeProjectError(result.loadError).message}`,
        "error",
      );
    } else if (result.seedSaveError) {
      notify(
        `AI会話履歴を保存できませんでした。${normalizeProjectError(result.seedSaveError).message}`,
        "error",
      );
    }
  }

  function queueChatHistorySave(
    targetSession: ProjectSession,
    nextMessages: ChatMessage[],
  ): void {
    void chatHistory
      .queueSave(createChatHistoryTarget(targetSession), nextMessages)
      .then((result) => {
        if (!result.ok) {
          notify(
            `AI会話履歴を保存できませんでした。${normalizeProjectError(result.error).message}`,
            "error",
          );
        }
      });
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

  function handleGlobalKeydown(event: KeyboardEvent): void {
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
    const key = event.key.toLowerCase();
    if (key === "k") {
      event.preventDefault();
      openProjectSearch();
      return;
    }
    if (key === "s") {
      event.preventDefault();
      void saveCurrentProject();
      return;
    }
    if (isTextEditingTarget(event.target)) return;
    if (key === "z") {
      event.preventDefault();
      if (event.shiftKey) redoLastEdit();
      else undoLastEdit();
      return;
    }
    if (key === "y") {
      event.preventDefault();
      redoLastEdit();
    }
  }

  function isTextEditingTarget(target: EventTarget | null): boolean {
    return (
      target instanceof Element &&
      target.closest(
        "input, textarea, [contenteditable]:not([contenteditable='false'])",
      ) !== null
    );
  }

  function storyBibleCommandLabel(command: StoryBibleCommand): string {
    switch (command.type) {
      case "entry.upsert":
        return `設定資料「${command.payload.name}」を追加・更新`;
      case "entry.delete":
        return `設定資料「${
          storyBible.entries.find(
            (entry) => entry.id === command.payload.entryId,
          )?.name ?? command.payload.entryId
        }」を削除`;
      case "character-note.upsert":
        return `人物補足「${
          project.characters.find(
            (character) => character.id === command.payload.characterId,
          )?.name ?? command.payload.characterId
        }」を更新`;
      case "character-note.delete":
        return `人物補足「${
          project.characters.find(
            (character) => character.id === command.payload.characterId,
          )?.name ?? command.payload.characterId
        }」を削除`;
      case "scene-note.upsert":
        return `シーン補足「${
          project.story.scenes.find(
            (scene) => scene.id === command.payload.sceneId,
          )?.title ?? command.payload.sceneId
        }」を更新`;
      case "scene-note.delete":
        return `シーン補足「${
          project.story.scenes.find(
            (scene) => scene.id === command.payload.sceneId,
          )?.title ?? command.payload.sceneId
        }」を削除`;
    }
  }

  function clearAiTransientState(resetAssistantMode = false): void {
    assistantLifecycle.invalidate(resetAssistantMode);
  }

  function openAiSettings(): void {
    aiSettingsError = "";
    showAiSettings = true;
    if (aiGateway.native && aiConfig.type === "openai") {
      void refreshCredentialState();
    }
  }

  function updateAiConfig(config: AiProviderConfig): void {
    aiConfig = structuredClone(config);
    try {
      localStorage.setItem("ai-visual-novel-studio.ai-provider", JSON.stringify(aiConfig));
    } catch {
      // Provider settings remain available for this session if storage is unavailable.
    }
  }

  async function refreshCredentialState(): Promise<void> {
    try {
      credentialRegistered = await aiGateway.hasCredential();
    } catch (error) {
      aiSettingsError = normalizeProjectError(error).message;
    }
  }

  async function saveAiCredential(apiKey: string): Promise<void> {
    aiSettingsBusy = true;
    aiSettingsError = "";
    try {
      await aiGateway.setCredential(apiKey);
      credentialRegistered = true;
      notify("OpenAI APIキーをWindows資格情報へ保存しました。", "success");
    } catch (error) {
      aiSettingsError = normalizeProjectError(error).message;
    } finally {
      aiSettingsBusy = false;
    }
  }

  async function deleteAiCredential(): Promise<void> {
    if (!window.confirm("Windows資格情報からOpenAI APIキーを削除しますか？")) return;
    aiSettingsBusy = true;
    aiSettingsError = "";
    try {
      await aiGateway.deleteCredential();
      credentialRegistered = false;
      notify("OpenAI APIキーを削除しました。", "success");
    } catch (error) {
      aiSettingsError = normalizeProjectError(error).message;
    } finally {
      aiSettingsBusy = false;
    }
  }

  function notify(message: string, kind: "success" | "error"): void {
    notification = message;
    notificationKind = kind;
    if (notificationTimer) clearTimeout(notificationTimer);
    notificationTimer = setTimeout(() => (notification = ""), 4200);
  }

  function loadAiConfig(): AiProviderConfig {
    try {
      const raw = localStorage.getItem("ai-visual-novel-studio.ai-provider");
      if (!raw) return structuredClone(DEFAULT_AI_PROVIDER);
      const parsed = JSON.parse(raw) as Partial<AiProviderConfig>;
      if (
        parsed.type === "openai" &&
        typeof parsed.model === "string" &&
        parsed.model.trim()
      ) {
        return { type: "openai", model: parsed.model };
      }
      if (
        parsed.type === "ollama" &&
        typeof parsed.model === "string" &&
        parsed.model.trim() &&
        typeof parsed.endpoint === "string" &&
        parsed.endpoint.trim()
      ) {
        return {
          type: "ollama",
          model: parsed.model,
          endpoint: parsed.endpoint,
        };
      }
    } catch {
      // Fall back to the documented default for malformed or unavailable storage.
    }
    return structuredClone(DEFAULT_AI_PROVIDER);
  }

  function getProviderLabel(config: AiProviderConfig, native: boolean): string {
    if (!native) return "Demo Provider";
    return config.type === "openai" ? `OpenAI · ${config.model}` : `Ollama · ${config.model}`;
  }

  function inspectWithRevision(currentProject: Project, _revision: number) {
    return inspectProject(currentProject);
  }

  function makeBuildWarningSignature(
    currentProject: Project,
    readiness: BuildReadiness,
  ): string {
    return [
      currentProject.updatedAt,
      ...readiness.warnings.map((finding) => finding.id),
    ].join("|");
  }

  function renameAsset(
    asset: Asset,
    rawName: string,
  ): boolean {
    const name = rawName.trim();
    if (!name) {
      notify("アセットの表示名は空にできません。", "error");
      return false;
    }
    if (name === asset.name) {
      return true;
    }
    if (
      handleProjectCommand({
        type: "asset.upsert",
        payload: { ...structuredClone(asset), name },
      })
    ) {
      notify(`アセット名を「${name}」へ変更しました。`, "success");
      return true;
    }
    return false;
  }

  function unregisterAsset(asset: Asset): void {
    const references = findAssetReferences(project, asset.id);
    if (references.length > 0) {
      notify(`参照中のため登録解除できません: ${references[0].label}`, "error");
      return;
    }
    if (
      !window.confirm(
        `アセット「${asset.name}」のProject登録を解除しますか？\n元ファイルはOS上に残ります。`,
      )
    ) {
      return;
    }
    if (
      handleProjectCommand({
        type: "entity.delete",
        payload: { entityType: "asset", id: asset.id },
      })
    ) {
      notify(`アセット「${asset.name}」の登録を解除しました。`, "success");
    }
  }
</script>

<svelte:window onkeydown={handleGlobalKeydown} />

<svelte:head>
  <title>{project.title} — AI Visual Novel Studio</title>
</svelte:head>

<div class="studio-shell">
  <StudioToolbar
    projectTitle={project.title}
    projectRootPath={session?.rootPath ?? null}
    capabilities={studioCapabilities}
    {busyAction}
    {autosaveState}
    {isDirty}
    {buildBusy}
    undoLabel={undoHistoryEntry?.label ?? null}
    redoLabel={redoHistoryEntry?.label ?? null}
    onsearch={openProjectSearch}
    onundo={undoLastEdit}
    onredo={redoLastEdit}
    onnewproject={openNewProjectModal}
    onopenproject={openExistingProject}
    onsave={() => void saveCurrentProject()}
    onbuild={openBuildModal}
  />

  {#if session?.recovery}
    <RecoveryBanner
      savedAt={session.recovery.savedAt}
      busy={busyAction === "recover"}
      onrecover={recoverAutosave}
      ondiscard={discardAutosave}
    />
  {/if}

  <WorkspaceViewControls
    mode={workspaceViewMode}
    {assetsCollapsed}
    onmodechange={(mode) => (workspaceViewMode = mode)}
    onassetschange={(collapsed) => (assetsCollapsed = collapsed)}
  />

  <main
    class="workspace"
    class:editor-focused={workspaceViewMode === "editor"}
    class:runtime-focused={workspaceViewMode === "runtime"}
  >
    <section class="panel creation-panel" aria-label="制作エディター">
      <StudioModeTabs mode={editorMode} onmodechange={changeEditorMode} />

      <ProjectCompletionNavigator
        state={projectCompletion}
        onstep={handleCompletionStep}
      />

      <div class="creation-content">
        {#if editorMode === "chat"}
          <AssistantWorkspace
            {project}
            bible={storyBible}
            assistant={assistantSession}
            hasProjectSession={session !== null}
            aiNative={aiGateway.native}
            {providerLabel}
            {inspectorVisible}
            {inspectionFindings}
            actions={assistantWorkspaceActions}
          />
        {:else if editorMode === "bible"}
          {#key editorRevision}
            <StoryBibleEditor
              {project}
              bible={storyBible}
              busy={storyBibleBusy}
              focusTab={editorFocus?.mode === "bible"
                ? editorFocus.tab
                : "entries"}
              focusEntityId={editorFocus?.mode === "bible"
                ? editorFocus.entityId
                : ""}
              oncommand={handleStoryBibleCommand}
              onguardchange={handleDraftGuardChange}
              onrequesttransition={draftTransition.request}
            />
          {/key}
        {:else if editorMode === "characters"}
          {#key editorRevision}
            <CharacterEditor
              {project}
              focusCharacterId={editorFocus?.mode === "characters"
                ? editorFocus.characterId
                : ""}
              oncommand={handleProjectCommand}
              onguardchange={handleDraftGuardChange}
              onrequesttransition={draftTransition.request}
            />
          {/key}
        {:else if editorMode === "story"}
          {#key editorRevision}
            <StoryEditor
              {project}
              focusSceneId={editorFocus?.mode === "story"
                ? editorFocus.sceneId
                : ""}
              focusNodeId={editorFocus?.mode === "story"
                ? (editorFocus.nodeId ?? "")
                : ""}
              sceneNoteIds={storyBible.sceneNotes.map((note) => note.sceneId)}
              oncommand={handleProjectCommand}
              onduplicatescene={handleDuplicateScene}
              onduplicatenode={handleDuplicateNode}
              onpreviewscene={handleScenePreview}
              onguardchange={handleDraftGuardChange}
              onrequesttransition={draftTransition.request}
            />
          {/key}
        {:else if editorMode === "branches"}
          <BranchExplorer {project} onopenscene={openBranchScene} />
        {:else if editorMode === "variables"}
          {#key editorRevision}
            <VariableEditor
              {project}
              focusVariableId={editorFocus?.mode === "variables"
                ? editorFocus.variableId
                : ""}
              oncommand={handleProjectCommand}
              onguardchange={handleDraftGuardChange}
              onrequesttransition={draftTransition.request}
            />
          {/key}
        {:else}
          {#key editorRevision}
            <ProjectSettingsEditor
              {project}
              oncommands={handleProjectCommands}
              onguardchange={handleDraftGuardChange}
            />
          {/key}
        {/if}
      </div>
    </section>

    <RuntimePreview
      {project}
      rootPath={session?.rootPath ?? null}
      {gateway}
      {thumbnails}
      {scenePreviewRequest}
      onnotify={notify}
      onactivitychange={handleRuntimeActivityChange}
    />
  </main>

  <AssetLibrary
    {project}
    {thumbnails}
    capabilities={studioCapabilities}
    busy={busyAction === "import"}
    collapsed={assetsCollapsed}
    onimport={importAssets}
    onrename={renameAsset}
    onunregister={unregisterAsset}
  />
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

<AiSettingsModal
  visible={showAiSettings}
  native={aiGateway.native}
  config={aiConfig}
  {credentialRegistered}
  busy={aiSettingsBusy}
  error={aiSettingsError}
  onclose={() => (showAiSettings = false)}
  onconfigchange={updateAiConfig}
  onsavecredential={saveAiCredential}
  ondeletecredential={deleteAiCredential}
/>

<BuildModal
  visible={showBuild}
  title={project.title}
  outputParent={buildOutputParent}
  busy={buildBusy}
  error={buildError}
  result={buildResult}
  readiness={buildReadiness}
  warningsAcknowledged={buildWarningsAcknowledged}
  onclose={() => (showBuild = false)}
  onchoose={chooseBuildOutput}
  onbuild={buildWindowsGame}
  onwarningschange={acknowledgeBuildWarnings}
  oninspect={openInspectorFromBuild}
/>

<DraftGuardModal
  visible={$draftTransition.pending !== null}
  label={$draftTransition.pending?.guard.label ?? ""}
  canApply={$draftTransition.pending?.guard.canApply ?? false}
  busy={$draftTransition.busy}
  onapply={() => void draftTransition.applyAndContinue()}
  ondiscard={() => void draftTransition.discardAndContinue()}
  onstay={draftTransition.stay}
/>

<ProjectSearchModal
  visible={projectSearchVisible}
  {project}
  bible={storyBible}
  onclose={() => (projectSearchVisible = false)}
  onselect={selectProjectSearchResult}
/>

{#if notification}
  <div class:error={notificationKind === "error"} class="toast" role="status">{notificationKind === "error" ? "!" : "✓"} {notification}</div>
{/if}
