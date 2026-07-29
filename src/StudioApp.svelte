<script lang="ts">
  import { getCurrentWindow } from "@tauri-apps/api/window";
  import { onMount } from "svelte";
  import AiFallbackCard from "./lib/components/AiFallbackCard.svelte";
  import AiProposalCard from "./lib/components/AiProposalCard.svelte";
  import AiProjectFocusPicker from "./lib/components/AiProjectFocusPicker.svelte";
  import AiSettingsModal from "./lib/components/AiSettingsModal.svelte";
  import AiStoryBibleContextPicker from "./lib/components/AiStoryBibleContextPicker.svelte";
  import AssetLibrary from "./lib/components/AssetLibrary.svelte";
  import BranchExplorer from "./lib/components/BranchExplorer.svelte";
  import BuildModal from "./lib/components/BuildModal.svelte";
  import CharacterEditor from "./lib/components/CharacterEditor.svelte";
  import DraftGuardModal from "./lib/components/DraftGuardModal.svelte";
  import NewProjectModal from "./lib/components/NewProjectModal.svelte";
  import ProjectCompletionNavigator from "./lib/components/ProjectCompletionNavigator.svelte";
  import ProjectInspector from "./lib/components/ProjectInspector.svelte";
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
  import {
    buildAiConversationContext,
    CHAT_MESSAGE_MAX_CHARS,
    createChatMessage,
    createConversationGreeting,
    trimChatHistory,
  } from "./lib/ai/conversation";
  import {
    createAiFailureRecovery,
    createAiRetryRequest,
  } from "./lib/ai/fallback";
  import { createAiGateway } from "./lib/ai/gateway";
  import {
    commandLabel,
    previewAiProposal,
  } from "./lib/ai/proposal";
  import {
    buildSelectedStoryBibleContext,
    isSelectedStoryBibleContextEmpty,
    selectedStoryBibleContextHasSensitiveFields,
  } from "./lib/ai/story-bible-context";
  import {
    buildFocusedProject,
    isProjectFocusSelectionEmpty,
  } from "./lib/ai/project-focus";
  import {
    DEFAULT_AI_PROVIDER,
    type AiProposal,
    type AiProviderConfig,
    type ChatMessage,
    type GenerateAiProposalRequest,
  } from "./lib/ai/types";
  import { createAssistantSessionCoordinator } from "./lib/assistant/assistant-session";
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
  import {
    GUIDED_WORKFLOWS,
    advanceGuidedWorkflow,
    recommendGuidedWorkflow,
    startGuidedWorkflow,
    type GuidedWorkflowId,
  } from "./lib/guided/workflows";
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
  let chatSaveChain: Promise<void> = Promise.resolve();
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
  $: composerPlaceholder =
    $assistantSession.mode === "ai"
      ? "自由な相談や創作の依頼を入力してください…"
      : $assistantSession.guidedWorkflow?.prompt.placeholder ??
        "上の固定ガイドを選んでください";
  $: composerLabel =
    $assistantSession.mode === "ai"
      ? "AIへのメッセージ"
      : $assistantSession.guidedWorkflow?.prompt.inputLabel ??
        "固定ガイドへの回答";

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
    const current = $assistantSession;
    if (current.mode === nextMode) return;
    assistantSession.setMode(nextMode);
    assistantSession.setDraft("");
    assistantSession.setInlineError("");
    if (nextMode === "ai" && current.guidedWorkflow) {
      assistantSession.setGuidedWorkflow(null);
      setMessages([
        ...$assistantSession.messages,
        createChatMessage(
          "assistant",
          "固定ガイドを中断しました。必要なら制作ガイドから最初から再開できます。",
          "固定ガイド · 中断",
        ),
      ]);
    }
  }

  function beginGuidedWorkflow(
    workflowId: GuidedWorkflowId,
    recommendation?: string,
  ): void {
    if ($assistantSession.aiBusy || $assistantSession.chatHistoryBusy) return;
    assistantSession.setFailureRecovery(null);
    if ($assistantSession.pendingProposal) {
      settlePendingProposal("変更案 · 新しいガイドにより破棄");
    }
    const definition = GUIDED_WORKFLOWS.find((workflow) => workflow.id === workflowId);
    if (!definition) return;
    const guidedWorkflow = startGuidedWorkflow(workflowId, project);
    assistantSession.setMode("guide");
    assistantSession.setGuidedWorkflow(guidedWorkflow);
    assistantSession.setDraft("");
    assistantSession.setInlineError("");
    const prompt = recommendation
      ? `${recommendation}\n\n${guidedWorkflow.prompt.message}`
      : guidedWorkflow.prompt.message;
    setMessages([
      ...$assistantSession.messages,
      createChatMessage("user", `固定ガイド「${definition.label}」を開始`),
      createChatMessage(
        "assistant",
        prompt,
        guidedWorkflow.prompt.progressLabel,
      ),
    ]);
  }

  function beginRecommendedWorkflow(): void {
    if ($assistantSession.aiBusy || $assistantSession.chatHistoryBusy) return;
    assistantSession.setFailureRecovery(null);
    if ($assistantSession.pendingProposal) {
      settlePendingProposal("変更案 · 次作業確認により破棄");
    }
    const recommendation = recommendGuidedWorkflow(project);
    if (recommendation.workflowId) {
      beginGuidedWorkflow(recommendation.workflowId, recommendation.message);
      return;
    }
    assistantSession.setGuidedWorkflow(null);
    assistantSession.setDraft("");
    assistantSession.setInlineError("");
    setMessages([
      ...$assistantSession.messages,
      createChatMessage("user", "おすすめの次作業を確認"),
      createChatMessage(
        "assistant",
        recommendation.message,
        "固定ガイド · Project診断",
      ),
    ]);
  }

  function sendGuidedAnswer(): void {
    const current = $assistantSession;
    const answer = current.draft.trim();
    if (!answer || !current.guidedWorkflow || current.chatHistoryBusy) return;
    const result = advanceGuidedWorkflow(
      current.guidedWorkflow.state,
      answer,
      project,
    );
    if (!result.ok) {
      assistantSession.setInlineError(result.error);
      return;
    }

    setMessages([...current.messages, createChatMessage("user", answer)]);
    assistantSession.setDraft("");
    assistantSession.setInlineError("");
    if (result.kind === "prompt") {
      assistantSession.setGuidedWorkflow(result.session);
      setMessages([
        ...$assistantSession.messages,
        createChatMessage(
          "assistant",
          result.session.prompt.message,
          result.session.prompt.progressLabel,
        ),
      ]);
      return;
    }

    try {
      presentProposal(
        result.proposal,
        `${result.proposal.commands.length}件の変更案 · 固定ガイド`,
        "固定ガイド · Projectへの差分なし",
      );
      assistantSession.setGuidedWorkflow(null);
    } catch (error) {
      const normalized = normalizeProjectError(error);
      assistantSession.setInlineError(
        `固定ガイドの変更案を検証できませんでした。${normalized.message}`,
      );
      notify(normalized.message, "error");
    }
  }

  async function sendMessage(): Promise<void> {
    const current = $assistantSession;
    if (current.mode === "guide") {
      sendGuidedAnswer();
      return;
    }
    const prompt = current.draft.trim();
    if (!prompt || current.aiBusy || current.chatHistoryBusy) return;

    const contextResult = buildSelectedStoryBibleContext(
      storyBible,
      current.storyBibleContextSelection,
    );
    if (!contextResult.ok) {
      assistantSession.setInlineError(contextResult.error.message);
      notify(contextResult.error.message, "error");
      return;
    }
    const focusResult = buildFocusedProject(
      project,
      current.projectFocusSelection,
    );
    if (!focusResult.ok) {
      assistantSession.setInlineError(focusResult.error.message);
      notify(focusResult.error.message, "error");
      return;
    }
    const storyBibleContext = isSelectedStoryBibleContextEmpty(contextResult.context)
      ? undefined
      : contextResult.context;
    if (
      storyBibleContext &&
      selectedStoryBibleContextHasSensitiveFields(storyBibleContext) &&
      !window.confirm(
        "選択した設定資料に秘密または伏線が含まれています。外部AI Providerへ送信してよいですか？",
      )
    ) {
      return;
    }

    const conversation = buildAiConversationContext(current.messages);
    if (current.pendingProposal) {
      settlePendingProposal("変更案 · 新しい依頼により破棄");
    }
    assistantSession.setFailureRecovery(null);
    setMessages([
      ...$assistantSession.messages,
      createChatMessage("user", prompt),
    ]);
    assistantSession.setDraft("");
    await executeAiRequest({
      provider: structuredClone(aiConfig),
      prompt,
      conversation,
      project: structuredClone(project),
      storyBibleContext: storyBibleContext
        ? structuredClone(storyBibleContext)
        : undefined,
      projectFocus: isProjectFocusSelectionEmpty(
        current.projectFocusSelection,
      )
        ? undefined
        : structuredClone(current.projectFocusSelection),
    });
  }

  async function executeAiRequest(
    request: GenerateAiProposalRequest,
    keepRecoveryVisible = false,
  ): Promise<void> {
    assistantSession.setInlineError("");
    if (!keepRecoveryVisible) assistantSession.setFailureRecovery(null);
    assistantSession.setAiBusy(true);
    try {
      const proposal = await aiGateway.generateProposal(request);
      assistantSession.setFailureRecovery(null);
      presentProposal(
        proposal,
        `${proposal.commands.length}件の変更案 · AI相談`,
        "AI相談 · Projectへの差分なし",
      );
    } catch (error) {
      const normalized = normalizeProjectError(error);
      assistantSession.setFailureRecovery(
        createAiFailureRecovery(request, normalized),
      );
      notify(normalized.message, "error");
    } finally {
      assistantSession.setAiBusy(false);
    }
  }

  async function retryFailedAiRequest(): Promise<void> {
    const current = $assistantSession;
    const recovery = current.failureRecovery;
    if (!recovery || current.aiBusy || current.chatHistoryBusy) return;
    await executeAiRequest(createAiRetryRequest(recovery, aiConfig), true);
  }

  function continueWithOfflineFallback(): void {
    const current = $assistantSession;
    const recovery = current.failureRecovery;
    if (!recovery || current.aiBusy || current.chatHistoryBusy) return;
    assistantSession.setFailureRecovery(null);
    if (recovery.plan.workflowId) {
      beginGuidedWorkflow(
        recovery.plan.workflowId,
        `AI相談の依頼は履歴に保持されています。${recovery.plan.workflowReason}`,
      );
      return;
    }
    assistantSession.setMode("guide");
    assistantSession.setGuidedWorkflow(null);
    assistantSession.setDraft("");
    assistantSession.setInlineError("");
    setMessages([
      ...$assistantSession.messages,
      createChatMessage(
        "assistant",
        `AI相談の依頼は履歴に保持されています。${recovery.plan.workflowReason} 外部AIが利用できるようになったら、AI相談から同じ内容を再度依頼できます。`,
        "AI障害 · 制作ガイドへ切替",
      ),
    ]);
  }

  function dismissAiFailure(): void {
    if ($assistantSession.aiBusy) return;
    assistantSession.setFailureRecovery(null);
  }

  function presentProposal(
    proposal: AiProposal,
    pendingLabel: string,
    emptyLabel: string,
  ): void {
    const result = previewAiProposal(project, proposal);
    if (!result.ok) {
      throw {
        code: result.error.code,
        message: `${result.commandIndex + 1}件目の変更を検証できません: ${result.error.message}`,
      };
    }
    const assistantMessage = createChatMessage(
      "assistant",
      proposal.summary,
      result.preview.changes.length > 0 ? pendingLabel : emptyLabel,
    );
    if (result.preview.changes.length > 0) {
      assistantSession.stageProposal(result.preview, assistantMessage);
    } else {
      setMessages([...$assistantSession.messages, assistantMessage]);
    }
  }

  function applyPendingProposal(): void {
    const pending = $assistantSession.pendingProposal;
    if (!pending) return;
    const guided = pending.preview.proposal.provider === "guided-workflow";
    const appliedCount = pending.preview.proposal.commands.length;
    const nextProject = pending.preview.nextProject;
    applyProjectTransition(
      guided
        ? `固定ガイド変更（${appliedCount}件）`
        : `AI変更（${appliedCount}件）`,
      nextProject,
      true,
    );
    settlePendingProposal(`${appliedCount}件の変更 · 適用済み`);
    notify(guided ? "固定ガイドの変更案を適用しました。" : "AIの変更案を適用しました。", "success");
  }

  function discardPendingProposal(): void {
    settlePendingProposal("変更案 · 破棄済み");
  }

  function settlePendingProposal(commandLabel: string): void {
    const messages = assistantSession.settlePendingProposal(commandLabel);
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
    const resetMessages = assistantSession.resetForProject(project.title);
    if (!activeSession) return;

    assistantSession.setChatHistoryBusy(true);
    try {
      await chatSaveChain.catch(() => undefined);
      await gateway.clearChatHistory({
        rootPath: activeSession.rootPath,
        projectId: activeSession.project.id,
      });
      await gateway.saveChatHistory({
        rootPath: activeSession.rootPath,
        projectId: activeSession.project.id,
        messages: resetMessages,
      });
      notify("AI会話履歴をリセットしました。", "success");
    } catch (error) {
      assistantSession.restore(previousState);
      notify(normalizeProjectError(error).message, "error");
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
    try {
      const restored = await gateway.loadChatHistory({
        rootPath: nextSession.rootPath,
        projectId: nextSession.project.id,
      });
      if (restored.length > 0) {
        assistantSession.setMessages(restored);
        return;
      }
      const greeting = createConversationGreeting(nextSession.project.title);
      assistantSession.setMessages([greeting]);
      queueChatHistorySave(nextSession, [greeting]);
      await chatSaveChain;
    } catch (error) {
      assistantSession.setMessages([
        createConversationGreeting(nextSession.project.title),
      ]);
      notify(`AI会話履歴を復元できませんでした。${normalizeProjectError(error).message}`, "error");
    }
  }

  function setMessages(nextMessages: ChatMessage[], persist = true): void {
    const messages = assistantSession.setMessages(nextMessages);
    if (persist && session) queueChatHistorySave(session, messages);
  }

  function queueChatHistorySave(
    targetSession: ProjectSession,
    nextMessages: ChatMessage[],
  ): void {
    const snapshot = trimChatHistory(nextMessages);
    chatSaveChain = chatSaveChain
      .catch(() => undefined)
      .then(() =>
        gateway.saveChatHistory({
          rootPath: targetSession.rootPath,
          projectId: targetSession.project.id,
          messages: snapshot,
        }),
      )
      .catch((error) => {
        notify(`AI会話履歴を保存できませんでした。${normalizeProjectError(error).message}`, "error");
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

  function handleComposerKeydown(event: KeyboardEvent): void {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void sendMessage();
    }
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
    assistantSession.clearTransient(resetAssistantMode);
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
          <div class="chat-view">
            <div class="panel-heading">
              <div>
                <p class="section-kicker">HYBRID CREATION</p>
                <h2>物語をつくる</h2>
              </div>
              <div class="ai-heading-actions">
                {#if session && $assistantSession.messages.length > 1}
                  <button class="reset-chat-button" type="button" onclick={resetConversation} disabled={$assistantSession.chatHistoryBusy || $assistantSession.aiBusy}>会話をリセット</button>
                {/if}
                <button
                  class="round-button"
                  type="button"
                  onclick={openAiSettings}
                  aria-label="AI Provider設定"
                  title={aiGateway.native
                    ? "AI Provider設定"
                    : "ブラウザーデモは外部AIへ接続せずDemo Providerを使用します"}
                >⚙</button>
              </div>
            </div>

            <div class="assistant-mode-switch" role="tablist" aria-label="制作アシスト種別">
              <button
                class:active={$assistantSession.mode === "guide"}
                type="button"
                role="tab"
                aria-selected={$assistantSession.mode === "guide"}
                onclick={() => setAssistantMode("guide")}
              >
                <strong>制作ガイド</strong>
                <span>固定フロー · API不要</span>
              </button>
              <button
                class:active={$assistantSession.mode === "ai"}
                type="button"
                role="tab"
                aria-selected={$assistantSession.mode === "ai"}
                onclick={() => setAssistantMode("ai")}
              >
                <strong>AI相談</strong>
                <span>自由な相談・創作</span>
              </button>
            </div>

            <div class="chat-scroll" aria-live="polite">
              <div class="day-separator"><span>今日</span></div>
              {#each $assistantSession.messages as message (message.id)}
                <article class:assistant-message={message.role === "assistant"} class:user-message={message.role === "user"} class="message">
                  {#if message.role === "assistant"}<div class="ai-avatar" aria-hidden="true">✦</div>{/if}
                  <div class="message-body">
                    <p>{message.content}</p>
                    {#if message.commandLabel}<span class="command-chip">{message.commandLabel}</span>{/if}
                  </div>
                </article>
              {/each}
              {#if $assistantSession.failureRecovery}
                <AiFallbackCard
                  recovery={$assistantSession.failureRecovery}
                  busy={$assistantSession.aiBusy}
                  onretry={() => void retryFailedAiRequest()}
                  onguide={continueWithOfflineFallback}
                  onsettings={openAiSettings}
                  onclose={dismissAiFailure}
                />
              {/if}
              {#if $assistantSession.inlineError}
                <article class="message assistant-message ai-error-message">
                  <div class="ai-avatar" aria-hidden="true">!</div>
                  <div class="message-body"><p>{$assistantSession.inlineError}</p><span class="command-chip">履歴には保存されません</span></div>
                </article>
              {/if}
              {#if $assistantSession.aiBusy}
                <article class="message assistant-message ai-thinking">
                  <div class="ai-avatar" aria-hidden="true">✦</div>
                  <div class="message-body"><p><span></span>変更案を生成しています…</p></div>
                </article>
              {/if}
              {#if $assistantSession.pendingProposal}
                <AiProposalCard
                  preview={$assistantSession.pendingProposal.preview}
                  onapply={applyPendingProposal}
                  oncancel={discardPendingProposal}
                />
              {/if}
              {#if inspectorVisible}
                <ProjectInspector
                  findings={inspectionFindings}
                  onclose={() => (inspectorVisible = false)}
                  onrefresh={refreshInspector}
                />
              {/if}
            </div>

            <div class="composer-wrap">
              {#if $assistantSession.mode === "guide"}
                <div class="suggestions guided-suggestions" aria-label="固定制作ガイド">
                  <button type="button" onclick={beginRecommendedWorkflow}>おすすめの次作業</button>
                  {#each GUIDED_WORKFLOWS as workflow (workflow.id)}
                    <button
                      type="button"
                      title={workflow.description}
                      onclick={() => beginGuidedWorkflow(workflow.id)}
                    >{workflow.label}</button>
                  {/each}
                  <button type="button" onclick={openInspector}>矛盾・不足を検査</button>
                </div>
                <div class="guided-composer-status">
                  {#if $assistantSession.guidedWorkflow}
                    <span>{$assistantSession.guidedWorkflow.prompt.progressLabel}</span>
                    <strong>{$assistantSession.guidedWorkflow.prompt.inputLabel}</strong>
                  {:else}
                    <span>固定ガイド · 待機中</span>
                    <strong>上のガイドを選ぶと質問が始まります</strong>
                  {/if}
                </div>
              {:else}
                <div class="suggestions" aria-label="AI入力候補">
                  <button type="button" onclick={() => assistantSession.setDraft("主人公を『一樹』で追加")}>主人公を提案</button>
                  <button type="button" onclick={() => assistantSession.setDraft("次のシーンを考えて")}>次のシーンを相談</button>
                  <button type="button" onclick={openInspector}>矛盾・不足を検査</button>
                </div>
                <AiProjectFocusPicker
                  {project}
                  selection={$assistantSession.projectFocusSelection}
                  onchange={assistantSession.setProjectFocusSelection}
                />
                <AiStoryBibleContextPicker
                  {project}
                  bible={storyBible}
                  selection={$assistantSession.storyBibleContextSelection}
                  onchange={assistantSession.setStoryBibleContextSelection}
                />
              {/if}
              <div class="composer">
                <textarea
                  value={$assistantSession.draft}
                  oninput={(event) =>
                    assistantSession.setDraft(event.currentTarget.value)}
                  onkeydown={handleComposerKeydown}
                  rows="2"
                  maxlength={$assistantSession.mode === "ai" ? CHAT_MESSAGE_MAX_CHARS : 1_000}
                  aria-label={composerLabel}
                  placeholder={composerPlaceholder}
                  disabled={$assistantSession.mode === "guide" && !$assistantSession.guidedWorkflow}
                ></textarea>
                <div class="composer-footer">
                  {#if $assistantSession.mode === "ai"}
                    <button class="provider-indicator" type="button" onclick={openAiSettings}>
                      <i></i>{providerLabel}
                    </button>
                  {:else}
                    <span class="guide-indicator"><i></i>固定ガイド · オフライン</span>
                  {/if}
                  <span>Enterで送信 · Shift+Enterで改行</span>
                  <button
                    class="send-button"
                    type="button"
                    onclick={sendMessage}
                    disabled={!$assistantSession.draft.trim() || $assistantSession.aiBusy || $assistantSession.chatHistoryBusy || ($assistantSession.mode === "guide" && !$assistantSession.guidedWorkflow)}
                    aria-label="送信"
                  >↑</button>
                </div>
              </div>
            </div>
          </div>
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
