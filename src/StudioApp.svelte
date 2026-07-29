<script lang="ts">
  import { getCurrentWindow } from "@tauri-apps/api/window";
  import { onMount } from "svelte";
  import AiFallbackCard from "./lib/components/AiFallbackCard.svelte";
  import AiProposalCard from "./lib/components/AiProposalCard.svelte";
  import AiProjectFocusPicker from "./lib/components/AiProjectFocusPicker.svelte";
  import AiSettingsModal from "./lib/components/AiSettingsModal.svelte";
  import AiStoryBibleContextPicker from "./lib/components/AiStoryBibleContextPicker.svelte";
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
    type AiFailureRecovery,
  } from "./lib/ai/fallback";
  import { createAiGateway } from "./lib/ai/gateway";
  import {
    commandLabel,
    previewAiProposal,
    type AiProposalPreview,
  } from "./lib/ai/proposal";
  import {
    buildSelectedStoryBibleContext,
    createEmptyStoryBibleContextSelection,
    isSelectedStoryBibleContextEmpty,
    selectedStoryBibleContextHasSensitiveFields,
    type StoryBibleContextSelection,
  } from "./lib/ai/story-bible-context";
  import {
    buildFocusedProject,
    createEmptyProjectFocusSelection,
    isProjectFocusSelectionEmpty,
    type ProjectFocusSelection,
  } from "./lib/ai/project-focus";
  import {
    DEFAULT_AI_PROVIDER,
    type AiProposal,
    type AiProviderConfig,
    type ChatMessage,
    type GenerateAiProposalRequest,
  } from "./lib/ai/types";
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
    runDraftTransition,
    type DraftTransition,
    type EditorDraftGuard,
  } from "./lib/editor/draft-guard";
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
    type GuidedWorkflowSession,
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
  import type { WorkspaceViewMode } from "./lib/workspace/layout";

  const gateway = createProjectGateway();
  const aiGateway = createAiGateway();
  const studioCapabilities = getStudioCapabilities(gateway.native);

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

  let draft = "";
  let aiConfig = loadAiConfig();
  let aiBusy = false;
  let aiInlineError = "";
  let aiFailureRecovery: AiFailureRecovery | null = null;
  let pendingProposal: AiProposalPreview | null = null;
  let pendingProposalMessageId: string | null = null;
  let assistantMode: "guide" | "ai" = "guide";
  let guidedWorkflowSession: GuidedWorkflowSession | null = null;
  let storyBibleContextSelection: StoryBibleContextSelection =
    createEmptyStoryBibleContextSelection();
  let projectFocusSelection: ProjectFocusSelection =
    createEmptyProjectFocusSelection();
  let chatHistoryBusy = false;
  let chatSaveChain: Promise<void> = Promise.resolve();
  let showAiSettings = false;
  let aiSettingsBusy = false;
  let aiSettingsError = "";
  let credentialRegistered = false;
  let inspectorVisible = false;
  let inspectionRevision = 0;
  let editorRevision = 0;
  let editorMode:
    | "chat"
    | "bible"
    | "characters"
    | "story"
    | "branches"
    | "variables"
    | "settings" = "chat";
  let editorFocus: ProjectSearchTarget | null = null;
  let scenePreviewRequest: {
    requestId: number;
    sceneId: string;
  } | null = null;
  let scenePreviewRequestId = 0;
  let runtimePreviewed = false;
  let projectSearchVisible = false;
  let activeDraftGuard: EditorDraftGuard | null = null;
  let pendingDraftTransition: {
    guard: EditorDraftGuard;
    proceed: DraftTransition;
  } | null = null;
  let draftTransitionBusy = false;
  let allowWindowClose = false;
  let selectedAssetType: AssetType | "all" = "all";
  let importType: AssetType = "background";
  let assetNameDrafts: Record<string, string> = {};
  let workspaceViewMode: WorkspaceViewMode = "split";
  let assetsCollapsed = false;
  let messages: ChatMessage[] = [createConversationGreeting()];

  const assetTypes: Array<{ id: AssetType | "all"; label: string }> = [
    { id: "all", label: "すべて" },
    { id: "background", label: "背景" },
    { id: "character", label: "立ち絵" },
    { id: "bgm", label: "BGM" },
    { id: "voice", label: "Voice" },
    { id: "se", label: "SE" },
  ];

  const importTypes: Array<{ id: AssetType; label: string }> = [
    { id: "background", label: "背景" },
    { id: "character", label: "立ち絵" },
    { id: "bgm", label: "BGM" },
    { id: "voice", label: "Voice" },
    { id: "se", label: "SE" },
  ];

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
    assistantMode === "ai"
      ? "自由な相談や創作の依頼を入力してください…"
      : guidedWorkflowSession?.prompt.placeholder ?? "上の固定ガイドを選んでください";
  $: composerLabel =
    assistantMode === "ai"
      ? "AIへのメッセージ"
      : guidedWorkflowSession?.prompt.inputLabel ?? "固定ガイドへの回答";

  onMount(() => {
    if (aiGateway.native) void refreshCredentialState();
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!activeDraftGuard?.dirty) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);

    let disposed = false;
    let unlistenClose: (() => void) | undefined;
    if (gateway.native) {
      void getCurrentWindow()
        .onCloseRequested((event) => {
          if (allowWindowClose || !activeDraftGuard?.dirty) return;
          event.preventDefault();
          requestDraftTransition(closeWindowAfterDraftResolution);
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
    requestDraftTransition(showNewProjectModal);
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
    requestDraftTransition(openExistingProjectAfterDraft);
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
    requestDraftTransition(showBuildModal);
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
    requestDraftTransition(recoverAutosaveAfterDraft);
  }

  async function recoverAutosaveAfterDraft(): Promise<void> {
    if (!session) return;
    busyAction = "recover";
    try {
      const recovered = await gateway.recoverProject(session.rootPath);
      project = recovered;
      await restoreStoryBible({ ...session, project: recovered });
      editorRevision += 1;
      if (pendingProposalMessageId) {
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
      applyProjectTransition(
        `${importedCount}件のアセットを取り込み`,
        nextProject,
      );
      selectedAssetType = importType;
      notify(`${importedCount}件のアセットを取り込みました。`, "success");
    } catch (error) {
      notify(normalizeProjectError(error).message, "error");
    } finally {
      busyAction = null;
    }
  }

  function setAssistantMode(nextMode: "guide" | "ai"): void {
    if (assistantMode === nextMode) return;
    assistantMode = nextMode;
    draft = "";
    aiInlineError = "";
    if (nextMode === "ai" && guidedWorkflowSession) {
      guidedWorkflowSession = null;
      setMessages([
        ...messages,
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
    if (aiBusy || chatHistoryBusy) return;
    aiFailureRecovery = null;
    if (pendingProposalMessageId) {
      pendingProposal = null;
      settlePendingProposal("変更案 · 新しいガイドにより破棄");
    }
    const definition = GUIDED_WORKFLOWS.find((workflow) => workflow.id === workflowId);
    if (!definition) return;
    assistantMode = "guide";
    guidedWorkflowSession = startGuidedWorkflow(workflowId, project);
    draft = "";
    aiInlineError = "";
    const prompt = recommendation
      ? `${recommendation}\n\n${guidedWorkflowSession.prompt.message}`
      : guidedWorkflowSession.prompt.message;
    setMessages([
      ...messages,
      createChatMessage("user", `固定ガイド「${definition.label}」を開始`),
      createChatMessage(
        "assistant",
        prompt,
        guidedWorkflowSession.prompt.progressLabel,
      ),
    ]);
  }

  function beginRecommendedWorkflow(): void {
    if (aiBusy || chatHistoryBusy) return;
    aiFailureRecovery = null;
    if (pendingProposalMessageId) {
      pendingProposal = null;
      settlePendingProposal("変更案 · 次作業確認により破棄");
    }
    const recommendation = recommendGuidedWorkflow(project);
    if (recommendation.workflowId) {
      beginGuidedWorkflow(recommendation.workflowId, recommendation.message);
      return;
    }
    guidedWorkflowSession = null;
    draft = "";
    aiInlineError = "";
    setMessages([
      ...messages,
      createChatMessage("user", "おすすめの次作業を確認"),
      createChatMessage(
        "assistant",
        recommendation.message,
        "固定ガイド · Project診断",
      ),
    ]);
  }

  function sendGuidedAnswer(): void {
    const answer = draft.trim();
    if (!answer || !guidedWorkflowSession || chatHistoryBusy) return;
    const result = advanceGuidedWorkflow(
      guidedWorkflowSession.state,
      answer,
      project,
    );
    if (!result.ok) {
      aiInlineError = result.error;
      return;
    }

    setMessages([...messages, createChatMessage("user", answer)]);
    draft = "";
    aiInlineError = "";
    if (result.kind === "prompt") {
      guidedWorkflowSession = result.session;
      setMessages([
        ...messages,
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
      guidedWorkflowSession = null;
    } catch (error) {
      const normalized = normalizeProjectError(error);
      aiInlineError = `固定ガイドの変更案を検証できませんでした。${normalized.message}`;
      notify(normalized.message, "error");
    }
  }

  async function sendMessage(): Promise<void> {
    if (assistantMode === "guide") {
      sendGuidedAnswer();
      return;
    }
    const prompt = draft.trim();
    if (!prompt || aiBusy || chatHistoryBusy) return;

    const contextResult = buildSelectedStoryBibleContext(
      storyBible,
      storyBibleContextSelection,
    );
    if (!contextResult.ok) {
      aiInlineError = contextResult.error.message;
      notify(contextResult.error.message, "error");
      return;
    }
    const focusResult = buildFocusedProject(project, projectFocusSelection);
    if (!focusResult.ok) {
      aiInlineError = focusResult.error.message;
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

    const conversation = buildAiConversationContext(messages);
    if (pendingProposalMessageId) {
      settlePendingProposal("変更案 · 新しい依頼により破棄");
    }
    pendingProposal = null;
    pendingProposalMessageId = null;
    aiFailureRecovery = null;
    setMessages([...messages, createChatMessage("user", prompt)]);
    draft = "";
    await executeAiRequest({
      provider: structuredClone(aiConfig),
      prompt,
      conversation,
      project: structuredClone(project),
      storyBibleContext: storyBibleContext
        ? structuredClone(storyBibleContext)
        : undefined,
      projectFocus: isProjectFocusSelectionEmpty(projectFocusSelection)
        ? undefined
        : structuredClone(projectFocusSelection),
    });
  }

  async function executeAiRequest(
    request: GenerateAiProposalRequest,
    keepRecoveryVisible = false,
  ): Promise<void> {
    aiInlineError = "";
    if (!keepRecoveryVisible) aiFailureRecovery = null;
    aiBusy = true;
    try {
      const proposal = await aiGateway.generateProposal(request);
      aiFailureRecovery = null;
      presentProposal(
        proposal,
        `${proposal.commands.length}件の変更案 · AI相談`,
        "AI相談 · Projectへの差分なし",
      );
    } catch (error) {
      const normalized = normalizeProjectError(error);
      aiFailureRecovery = createAiFailureRecovery(request, normalized);
      notify(normalized.message, "error");
    } finally {
      aiBusy = false;
    }
  }

  async function retryFailedAiRequest(): Promise<void> {
    const recovery = aiFailureRecovery;
    if (!recovery || aiBusy || chatHistoryBusy) return;
    await executeAiRequest(createAiRetryRequest(recovery, aiConfig), true);
  }

  function continueWithOfflineFallback(): void {
    const recovery = aiFailureRecovery;
    if (!recovery || aiBusy || chatHistoryBusy) return;
    aiFailureRecovery = null;
    if (recovery.plan.workflowId) {
      beginGuidedWorkflow(
        recovery.plan.workflowId,
        `AI相談の依頼は履歴に保持されています。${recovery.plan.workflowReason}`,
      );
      return;
    }
    assistantMode = "guide";
    guidedWorkflowSession = null;
    draft = "";
    aiInlineError = "";
    setMessages([
      ...messages,
      createChatMessage(
        "assistant",
        `AI相談の依頼は履歴に保持されています。${recovery.plan.workflowReason} 外部AIが利用できるようになったら、AI相談から同じ内容を再度依頼できます。`,
        "AI障害 · 制作ガイドへ切替",
      ),
    ]);
  }

  function dismissAiFailure(): void {
    if (aiBusy) return;
    aiFailureRecovery = null;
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
    const nextMessages = [...messages, assistantMessage];
    if (result.preview.changes.length > 0) {
      messages = trimChatHistory(nextMessages);
      pendingProposal = result.preview;
      pendingProposalMessageId = assistantMessage.id;
    } else {
      setMessages(nextMessages);
    }
  }

  function applyPendingProposal(): void {
    if (!pendingProposal) return;
    const guided = pendingProposal.proposal.provider === "guided-workflow";
    const appliedCount = pendingProposal.proposal.commands.length;
    const nextProject = pendingProposal.nextProject;
    pendingProposal = null;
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
    pendingProposal = null;
    settlePendingProposal("変更案 · 破棄済み");
  }

  function settlePendingProposal(commandLabel: string): void {
    const messageId = pendingProposalMessageId;
    pendingProposalMessageId = null;
    if (!messageId) return;
    setMessages(
      messages.map((message) =>
        message.id === messageId ? { ...message, commandLabel } : message,
      ),
    );
  }

  async function resetConversation(): Promise<void> {
    if (
      chatHistoryBusy ||
      !window.confirm("このProjectの制作アシスト履歴をリセットしますか？ Project本体は変更されません。")
    ) {
      return;
    }
    const activeSession = session;
    const previousMessages = messages;
    const previousPendingProposal = pendingProposal;
    const previousPendingProposalMessageId = pendingProposalMessageId;
    const previousAiFailureRecovery = aiFailureRecovery;
    const previousAssistantMode = assistantMode;
    const previousGuidedWorkflowSession = guidedWorkflowSession;
    const previousDraft = draft;
    clearAiTransientState(true);
    aiInlineError = "";
    const greeting = createConversationGreeting(project.title);
    messages = [greeting];
    if (!activeSession) return;

    chatHistoryBusy = true;
    try {
      await chatSaveChain.catch(() => undefined);
      await gateway.clearChatHistory({
        rootPath: activeSession.rootPath,
        projectId: activeSession.project.id,
      });
      await gateway.saveChatHistory({
        rootPath: activeSession.rootPath,
        projectId: activeSession.project.id,
        messages: [greeting],
      });
      notify("AI会話履歴をリセットしました。", "success");
    } catch (error) {
      messages = previousMessages;
      pendingProposal = previousPendingProposal;
      pendingProposalMessageId = previousPendingProposalMessageId;
      aiFailureRecovery = previousAiFailureRecovery;
      assistantMode = previousAssistantMode;
      guidedWorkflowSession = previousGuidedWorkflowSession;
      draft = previousDraft;
      notify(normalizeProjectError(error).message, "error");
    } finally {
      chatHistoryBusy = false;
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
    activeDraftGuard = guard;
  }

  function requestDraftTransition(proceed: DraftTransition): void {
    if (pendingDraftTransition || draftTransitionBusy) return;
    runDraftTransition(
      activeDraftGuard,
      proceed,
      (guard, guardedProceed) => {
        pendingDraftTransition = {
          guard,
          proceed: guardedProceed,
        };
      },
    );
  }

  function changeEditorMode(nextMode: typeof editorMode): void {
    if (nextMode === editorMode) return;
    requestDraftTransition(() => {
      activeDraftGuard = null;
      editorFocus = null;
      editorMode = nextMode;
    });
  }

  function openCompletionGuide(
    workflowId: Extract<GuidedWorkflowId, "protagonist" | "openingScene">,
  ): void {
    requestDraftTransition(() => {
      activeDraftGuard = null;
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
        requestDraftTransition(() => {
          activeDraftGuard = null;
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
    if (pendingDraftTransition || draftTransitionBusy) return;
    projectSearchVisible = true;
  }

  function selectProjectSearchResult(result: ProjectSearchResult): void {
    projectSearchVisible = false;
    requestDraftTransition(() => {
      activeDraftGuard = null;
      editorFocus = result.target;
      editorMode = result.target.mode;
      editorRevision += 1;
    });
  }

  async function applyAndContinueDraftTransition(): Promise<void> {
    const pending = pendingDraftTransition;
    if (!pending || draftTransitionBusy || !pending.guard.canApply) return;
    draftTransitionBusy = true;
    if (!pending.guard.apply()) {
      draftTransitionBusy = false;
      return;
    }
    await finishDraftTransition(pending);
  }

  async function discardAndContinueDraftTransition(): Promise<void> {
    const pending = pendingDraftTransition;
    if (!pending || draftTransitionBusy) return;
    draftTransitionBusy = true;
    pending.guard.discard();
    await finishDraftTransition(pending);
  }

  function stayWithDraft(): void {
    if (draftTransitionBusy) return;
    pendingDraftTransition = null;
  }

  async function finishDraftTransition(
    pending: NonNullable<typeof pendingDraftTransition>,
  ): Promise<void> {
    pendingDraftTransition = null;
    activeDraftGuard = null;
    try {
      await pending.proceed();
    } finally {
      draftTransitionBusy = false;
    }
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
    activeDraftGuard = null;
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
    activeDraftGuard = null;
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
    requestDraftTransition(performUndoLastEdit);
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
    requestDraftTransition(performRedoLastEdit);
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
      if (pendingProposalMessageId) {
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
    activeDraftGuard = null;
    pendingDraftTransition = null;
    editorFocus = null;
    projectSearchVisible = false;
    assetNameDrafts = {};
    session = nextSession;
    project = nextSession.project;
    editHistory = createStudioEditHistory();
    clearAiTransientState(true);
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
        messages = trimChatHistory(restored);
        return;
      }
      const greeting = createConversationGreeting(nextSession.project.title);
      messages = [greeting];
      queueChatHistorySave(nextSession, messages);
      await chatSaveChain;
    } catch (error) {
      messages = [createConversationGreeting(nextSession.project.title)];
      notify(`AI会話履歴を復元できませんでした。${normalizeProjectError(error).message}`, "error");
    }
  }

  function setMessages(nextMessages: ChatMessage[], persist = true): void {
    messages = trimChatHistory(nextMessages);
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
    const hadGuidedWorkflow = guidedWorkflowSession !== null;
    pendingProposal = null;
    pendingProposalMessageId = null;
    aiFailureRecovery = null;
    guidedWorkflowSession = null;
    if (resetAssistantMode) {
      assistantMode = "guide";
      storyBibleContextSelection = createEmptyStoryBibleContextSelection();
      projectFocusSelection = createEmptyProjectFocusSelection();
    }
    if (resetAssistantMode || hadGuidedWorkflow) draft = "";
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
    return native ? "未保存のサンプル" : "サンプル表示中";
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

  function iconForAsset(type: AssetType): string {
    return {
      background: "景",
      character: "人",
      bgm: "音",
      voice: "声",
      se: "効",
    }[type];
  }

  function assetMetadata(asset: Asset): string {
    if (asset.width && asset.height) return `${asset.type} · ${asset.width} × ${asset.height}`;
    return asset.mediaType ? `${asset.type} · ${asset.mediaType}` : asset.type;
  }

  function setAssetNameDraft(assetId: string, name: string): void {
    assetNameDrafts = { ...assetNameDrafts, [assetId]: name };
  }

  function renameAsset(
    asset: Asset,
    rawName = assetNameDrafts[asset.id] ?? asset.name,
  ): void {
    const name = rawName.trim();
    if (!name) {
      notify("アセットの表示名は空にできません。", "error");
      return;
    }
    if (name === asset.name) {
      clearAssetNameDraft(asset.id);
      return;
    }
    if (
      handleProjectCommand({
        type: "asset.upsert",
        payload: { ...structuredClone(asset), name },
      })
    ) {
      clearAssetNameDraft(asset.id);
      notify(`アセット名を「${name}」へ変更しました。`, "success");
    }
  }

  function clearAssetNameDraft(assetId: string): void {
    if (!(assetId in assetNameDrafts)) return;
    const nextDrafts = { ...assetNameDrafts };
    delete nextDrafts[assetId];
    assetNameDrafts = nextDrafts;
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
  <header class="topbar">
    <div class="brand">
      <div class="brand-mark" aria-hidden="true"><span></span></div>
      <div>
        <p class="eyebrow">AI VISUAL NOVEL STUDIO</p>
        <h1>{project.title}</h1>
        <span
          class:demo={studioCapabilities.surface === "browser-demo"}
          class="surface-badge"
          title={studioCapabilities.surfaceDescription}
        >{studioCapabilities.surfaceLabel}</span>
        {#if session}<span class="project-path" title={session.rootPath}>{session.rootPath}</span>{/if}
      </div>
    </div>

    <div class="project-actions">
      <span class:dirty={isDirty} class:error={autosaveState === "error"} class="save-state"><i></i> {saveStateLabel}</span>
      <button
        class="project-search-button"
        type="button"
        onclick={openProjectSearch}
        title="プロジェクト横断検索 (Ctrl+K)"
      ><span aria-hidden="true">⌕</span> 検索 <kbd>Ctrl K</kbd></button>
      <div class="history-actions" aria-label="編集履歴">
        <button
          type="button"
          onclick={undoLastEdit}
          disabled={!undoHistoryEntry || busyAction !== null || buildBusy}
          title={undoHistoryEntry
            ? `元に戻す: ${undoHistoryEntry.label} (Ctrl+Z)`
            : "元に戻せる編集はありません"}
          aria-label="元に戻す"
        ><span aria-hidden="true">↶</span> Undo</button>
        <button
          type="button"
          onclick={redoLastEdit}
          disabled={!redoHistoryEntry || busyAction !== null || buildBusy}
          title={redoHistoryEntry
            ? `やり直す: ${redoHistoryEntry.label} (Ctrl+Y / Ctrl+Shift+Z)`
            : "やり直せる編集はありません"}
          aria-label="やり直す"
        ><span aria-hidden="true">↷</span> Redo</button>
      </div>
      <div class="file-actions">
        <button class="button ghost" type="button" onclick={openNewProjectModal} disabled={busyAction !== null}>新規</button>
        <button class="button ghost" type="button" onclick={openExistingProject} disabled={busyAction !== null}>開く</button>
        <button class="button save-button" type="button" onclick={saveCurrentProject} disabled={busyAction !== null && busyAction !== "save"}>保存 <span>Ctrl+S</span></button>
      </div>
      <button
        class="button primary build-button"
        type="button"
        onclick={openBuildModal}
        disabled={busyAction !== null || buildBusy}
        aria-label={studioCapabilities.windowsBuildAvailable
          ? "Build"
          : "Build（デスクトップ版）"}
        title={studioCapabilities.windowsBuildAvailable
          ? "Windows向け作品フォルダを生成"
          : "Windows Buildはデスクトップ版で利用できます"}
      >Build{#if !studioCapabilities.windowsBuildAvailable}<span>Desktop</span>{/if}</button>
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
      <nav class="studio-mode-tabs" aria-label="制作モード">
        <button class:active={editorMode === "chat"} type="button" aria-pressed={editorMode === "chat"} onclick={() => changeEditorMode("chat")}><span>✦</span>制作アシスト</button>
        <button class:active={editorMode === "bible"} type="button" aria-pressed={editorMode === "bible"} onclick={() => changeEditorMode("bible")}><span>▤</span>設定資料</button>
        <button class:active={editorMode === "characters"} type="button" aria-pressed={editorMode === "characters"} onclick={() => changeEditorMode("characters")}><span>人</span>キャラクター</button>
        <button class:active={editorMode === "story"} type="button" aria-pressed={editorMode === "story"} onclick={() => changeEditorMode("story")}><span>◇</span>ストーリー</button>
        <button class:active={editorMode === "branches"} type="button" aria-pressed={editorMode === "branches"} onclick={() => changeEditorMode("branches")}><span>⑂</span>分岐</button>
        <button class:active={editorMode === "variables"} type="button" aria-pressed={editorMode === "variables"} onclick={() => changeEditorMode("variables")}><span>⌘</span>変数</button>
        <button class:active={editorMode === "settings"} type="button" aria-pressed={editorMode === "settings"} onclick={() => changeEditorMode("settings")}><span>⚙</span>作品設定</button>
      </nav>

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
                {#if session && messages.length > 1}
                  <button class="reset-chat-button" type="button" onclick={resetConversation} disabled={chatHistoryBusy || aiBusy}>会話をリセット</button>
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
                class:active={assistantMode === "guide"}
                type="button"
                role="tab"
                aria-selected={assistantMode === "guide"}
                onclick={() => setAssistantMode("guide")}
              >
                <strong>制作ガイド</strong>
                <span>固定フロー · API不要</span>
              </button>
              <button
                class:active={assistantMode === "ai"}
                type="button"
                role="tab"
                aria-selected={assistantMode === "ai"}
                onclick={() => setAssistantMode("ai")}
              >
                <strong>AI相談</strong>
                <span>自由な相談・創作</span>
              </button>
            </div>

            <div class="chat-scroll" aria-live="polite">
              <div class="day-separator"><span>今日</span></div>
              {#each messages as message (message.id)}
                <article class:assistant-message={message.role === "assistant"} class:user-message={message.role === "user"} class="message">
                  {#if message.role === "assistant"}<div class="ai-avatar" aria-hidden="true">✦</div>{/if}
                  <div class="message-body">
                    <p>{message.content}</p>
                    {#if message.commandLabel}<span class="command-chip">{message.commandLabel}</span>{/if}
                  </div>
                </article>
              {/each}
              {#if aiFailureRecovery}
                <AiFallbackCard
                  recovery={aiFailureRecovery}
                  busy={aiBusy}
                  onretry={() => void retryFailedAiRequest()}
                  onguide={continueWithOfflineFallback}
                  onsettings={openAiSettings}
                  onclose={dismissAiFailure}
                />
              {/if}
              {#if aiInlineError}
                <article class="message assistant-message ai-error-message">
                  <div class="ai-avatar" aria-hidden="true">!</div>
                  <div class="message-body"><p>{aiInlineError}</p><span class="command-chip">履歴には保存されません</span></div>
                </article>
              {/if}
              {#if aiBusy}
                <article class="message assistant-message ai-thinking">
                  <div class="ai-avatar" aria-hidden="true">✦</div>
                  <div class="message-body"><p><span></span>変更案を生成しています…</p></div>
                </article>
              {/if}
              {#if pendingProposal}
                <AiProposalCard
                  preview={pendingProposal}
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
              {#if assistantMode === "guide"}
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
                  {#if guidedWorkflowSession}
                    <span>{guidedWorkflowSession.prompt.progressLabel}</span>
                    <strong>{guidedWorkflowSession.prompt.inputLabel}</strong>
                  {:else}
                    <span>固定ガイド · 待機中</span>
                    <strong>上のガイドを選ぶと質問が始まります</strong>
                  {/if}
                </div>
              {:else}
                <div class="suggestions" aria-label="AI入力候補">
                  <button type="button" onclick={() => (draft = "主人公を『一樹』で追加")}>主人公を提案</button>
                  <button type="button" onclick={() => (draft = "次のシーンを考えて")}>次のシーンを相談</button>
                  <button type="button" onclick={openInspector}>矛盾・不足を検査</button>
                </div>
                <AiProjectFocusPicker
                  {project}
                  selection={projectFocusSelection}
                  onchange={(next) => (projectFocusSelection = next)}
                />
                <AiStoryBibleContextPicker
                  {project}
                  bible={storyBible}
                  selection={storyBibleContextSelection}
                  onchange={(next) => (storyBibleContextSelection = next)}
                />
              {/if}
              <div class="composer">
                <textarea
                  bind:value={draft}
                  onkeydown={handleComposerKeydown}
                  rows="2"
                  maxlength={assistantMode === "ai" ? CHAT_MESSAGE_MAX_CHARS : 1_000}
                  aria-label={composerLabel}
                  placeholder={composerPlaceholder}
                  disabled={assistantMode === "guide" && !guidedWorkflowSession}
                ></textarea>
                <div class="composer-footer">
                  {#if assistantMode === "ai"}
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
                    disabled={!draft.trim() || aiBusy || chatHistoryBusy || (assistantMode === "guide" && !guidedWorkflowSession)}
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
              onrequesttransition={requestDraftTransition}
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
              onrequesttransition={requestDraftTransition}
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
              onrequesttransition={requestDraftTransition}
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
              onrequesttransition={requestDraftTransition}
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

  <section
    id="assets-library"
    class="assets-panel"
    class:collapsed={assetsCollapsed}
    aria-label="アセット"
  >
    <div class="assets-heading">
      <div>
        <p class="section-kicker">PROJECT LIBRARY</p>
        <div class="assets-title-line">
          <h2>Assets</h2>
          <span>{project.assets.length}件</span>
        </div>
      </div>
      <nav class="asset-tabs" aria-label="アセット種別">
        {#each assetTypes as type}
          <button class:active={selectedAssetType === type.id} type="button" aria-pressed={selectedAssetType === type.id} onclick={() => (selectedAssetType = type.id)}>{type.label}</button>
        {/each}
      </nav>
      <div class="import-controls">
        {#if !studioCapabilities.assetImportAvailable}
          <span
            class="desktop-only-note"
            title="OSファイルからのAsset Importはデスクトップ版で利用できます"
          >Desktop</span>
        {/if}
        <select bind:value={importType} aria-label="取り込むアセット種別" disabled={busyAction === "import"}>
          {#each importTypes as type}<option value={type.id}>{type.label}</option>{/each}
        </select>
        <button
          class="button import-button"
          type="button"
          onclick={importAssets}
          disabled={busyAction === "import"}
          title={studioCapabilities.assetImportAvailable
            ? "OSファイルからAssetを取り込む"
            : "Asset Importはデスクトップ版で利用できます"}
        >
          {busyAction === "import" ? "取込中…" : "＋ Import"}
        </button>
      </div>
    </div>

    <div class="asset-strip">
      {#each filteredAssets as asset (asset.id)}
        {@const references = findAssetReferences(project, asset.id)}
        <article class:in-use={references.length > 0} class="asset-card">
          <div class="asset-thumb">
            {#if thumbnails[asset.id]}
              <img src={thumbnails[asset.id]} alt={`${asset.name}のサムネイル`} />
            {:else}
              <span>{iconForAsset(asset.type)}</span>
            {/if}
          </div>
          <div class="asset-details">
            <label>
              <span>表示名</span>
              <div class="asset-name-row">
                <input
                  value={assetNameDrafts[asset.id] ?? asset.name}
                  oninput={(event) =>
                    setAssetNameDraft(asset.id, event.currentTarget.value)}
                  aria-label={`${asset.name}の表示名`}
                />
                <button
                  class="asset-rename"
                  type="button"
                  onclick={() => renameAsset(asset)}
                  disabled={(assetNameDrafts[asset.id] ?? asset.name).trim() ===
                    asset.name}
                >反映</button>
              </div>
            </label>
            <span class="asset-meta">{assetMetadata(asset)}</span>
            <div class="asset-management">
              <span
                class:used={references.length > 0}
                title={references.map((reference) => reference.label).join("\n")}
              >
                {references.length ? `使用中 ${references.length}` : "未使用"}
              </span>
              <button
                type="button"
                onclick={() => unregisterAsset(asset)}
                disabled={references.length > 0}
                title={references.length
                  ? `参照中: ${references.map((reference) => reference.label).join("、")}`
                  : "Project登録だけを解除し、元ファイルは残します"}
              >登録解除</button>
            </div>
          </div>
        </article>
      {:else}
        <div class="empty-assets">この種類のアセットはまだありません。</div>
      {/each}
      <button
        class="add-asset-card"
        type="button"
        onclick={importAssets}
        title={studioCapabilities.assetImportAvailable
          ? "Assetを追加"
          : "Asset Importはデスクトップ版で利用できます"}
      ><span>＋</span>アセットを追加{#if !studioCapabilities.assetImportAvailable}<small>Desktop</small>{/if}</button>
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
  visible={pendingDraftTransition !== null}
  label={pendingDraftTransition?.guard.label ?? ""}
  canApply={pendingDraftTransition?.guard.canApply ?? false}
  busy={draftTransitionBusy}
  onapply={() => void applyAndContinueDraftTransition()}
  ondiscard={() => void discardAndContinueDraftTransition()}
  onstay={stayWithDraft}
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
