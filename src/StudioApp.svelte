<script lang="ts">
  import { onMount } from "svelte";
  import AiFallbackCard from "./lib/components/AiFallbackCard.svelte";
  import AiProposalCard from "./lib/components/AiProposalCard.svelte";
  import AiSettingsModal from "./lib/components/AiSettingsModal.svelte";
  import BuildModal from "./lib/components/BuildModal.svelte";
  import CharacterEditor from "./lib/components/CharacterEditor.svelte";
  import NewProjectModal from "./lib/components/NewProjectModal.svelte";
  import ProjectInspector from "./lib/components/ProjectInspector.svelte";
  import RecoveryBanner from "./lib/components/RecoveryBanner.svelte";
  import RuntimePreview from "./lib/components/RuntimePreview.svelte";
  import StoryEditor from "./lib/components/StoryEditor.svelte";
  import StoryBibleEditor from "./lib/components/StoryBibleEditor.svelte";
  import VariableEditor from "./lib/components/VariableEditor.svelte";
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
  import { previewAiProposal, type AiProposalPreview } from "./lib/ai/proposal";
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
  import { applyProjectCommand, type ProjectCommand } from "./lib/domain/commands";
  import { inspectProject } from "./lib/domain/inspector";
  import { sampleProject } from "./lib/domain/sample-project";
  import type { Asset, AssetType, Project } from "./lib/domain/types";
  import {
    GUIDED_WORKFLOWS,
    advanceGuidedWorkflow,
    recommendGuidedWorkflow,
    startGuidedWorkflow,
    type GuidedWorkflowId,
    type GuidedWorkflowSession,
  } from "./lib/guided/workflows";
  import {
    selectAssetFiles,
    selectBuildOutputParent,
    selectProjectFile,
    selectProjectParent,
  } from "./lib/project/dialogs";
  import { createProjectGateway, normalizeProjectError } from "./lib/project/gateway";
  import type { BuildReceipt, ProjectSession } from "./lib/project/types";

  const gateway = createProjectGateway();
  const aiGateway = createAiGateway();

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

  let showNewProject = false;
  let newProjectTitle = "新しい物語";
  let newProjectParent = gateway.native ? "" : "browser://projects";
  let newProjectError = "";
  let showBuild = false;
  let buildOutputParent = "";
  let buildBusy = false;
  let buildError = "";
  let buildResult: BuildReceipt | null = null;

  let draft = "";
  let aiConfig = loadAiConfig();
  let aiBusy = false;
  let aiInlineError = "";
  let aiFailureRecovery: AiFailureRecovery | null = null;
  let pendingProposal: AiProposalPreview | null = null;
  let pendingProposalMessageId: string | null = null;
  let aiUndoHistory: Project[] = [];
  let assistantMode: "guide" | "ai" = "guide";
  let guidedWorkflowSession: GuidedWorkflowSession | null = null;
  let chatHistoryBusy = false;
  let chatSaveChain: Promise<void> = Promise.resolve();
  let showAiSettings = false;
  let aiSettingsBusy = false;
  let aiSettingsError = "";
  let credentialRegistered = false;
  let inspectorVisible = false;
  let inspectionRevision = 0;
  let editorMode: "chat" | "bible" | "characters" | "story" | "variables" = "chat";
  let selectedAssetType: AssetType | "all" = "all";
  let importType: AssetType = "background";
  let messages: ChatMessage[] = [createConversationGreeting()];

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
  $: providerLabel = getProviderLabel(aiConfig, aiGateway.native);
  $: composerPlaceholder =
    assistantMode === "ai"
      ? "自由な相談や創作の依頼を入力してください…"
      : guidedWorkflowSession?.prompt.placeholder ?? "上の固定ガイドを選んでください";
  $: composerLabel =
    assistantMode === "ai"
      ? "AIへのメッセージ"
      : guidedWorkflowSession?.prompt.inputLabel ?? "固定ガイドへの回答";

  onMount(() => {
    if (!aiGateway.native) return;
    void refreshCredentialState();
  });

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
      notify("プロジェクトを保存しました。", "success");
    } catch (error) {
      notify(normalizeProjectError(error).message, "error");
    } finally {
      busyAction = null;
    }
  }

  function openBuildModal(): void {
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

  async function recoverAutosave(): Promise<void> {
    if (!session) return;
    busyAction = "recover";
    try {
      const recovered = await gateway.recoverProject(session.rootPath);
      project = recovered;
      await restoreStoryBible({ ...session, project: recovered });
      if (pendingProposalMessageId) {
        settlePendingProposal("変更案 · Project復旧により破棄");
      }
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
      markProjectDirty(nextProject);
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
    aiUndoHistory = [...aiUndoHistory.slice(-9), structuredClone(project)];
    const appliedCount = pendingProposal.proposal.commands.length;
    const nextProject = pendingProposal.nextProject;
    pendingProposal = null;
    markProjectDirty(nextProject, true);
    settlePendingProposal(`${appliedCount}件の変更 · 適用済み`);
    notify(guided ? "固定ガイドの変更案を適用しました。" : "AIの変更案を適用しました。", "success");
  }

  function discardPendingProposal(): void {
    pendingProposal = null;
    settlePendingProposal("変更案 · 破棄済み");
  }

  function undoAiChange(): void {
    const previous = aiUndoHistory.at(-1);
    if (!previous) return;
    aiUndoHistory = aiUndoHistory.slice(0, -1);
    pendingProposal = null;
    markProjectDirty(structuredClone(previous), true);
    setMessages([
      ...messages,
      createChatMessage(
        "assistant",
        "直前に適用した変更を元に戻しました。",
        "Undoを適用",
      ),
    ]);
    notify("直前の変更を元に戻しました。", "success");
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
    const previousAiUndoHistory = aiUndoHistory;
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
      aiUndoHistory = previousAiUndoHistory;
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

  function handleProjectCommand(command: ProjectCommand): void {
    const result = applyProjectCommand(project, command);
    if (!result.ok) {
      notify(result.error.message, "error");
      return;
    }
    markProjectDirty(result.project);
  }

  function handleStoryBibleCommand(command: StoryBibleCommand): void {
    const result = applyStoryBibleCommand(storyBible, command, project);
    if (!result.ok) {
      notify(result.error.message, "error");
      return;
    }
    storyBible = result.bible;
    if (session) queueStoryBibleSave(session, project, storyBible);
  }

  function markProjectDirty(nextProject: Project, preserveAiHistory = false): void {
    if (!preserveAiHistory) {
      if (pendingProposalMessageId) settlePendingProposal("変更案 · Project編集により破棄");
      clearAiTransientState();
    }
    project = nextProject;
    const reconciledBible = reconcileStoryBible(storyBible, nextProject);
    if (JSON.stringify(reconciledBible) !== JSON.stringify(storyBible)) {
      storyBible = reconciledBible;
      if (session) queueStoryBibleSave(session, nextProject, storyBible);
    }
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
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
      event.preventDefault();
      void saveCurrentProject();
    }
  }

  function clearAiTransientState(resetAssistantMode = false): void {
    const hadGuidedWorkflow = guidedWorkflowSession !== null;
    pendingProposal = null;
    pendingProposalMessageId = null;
    aiUndoHistory = [];
    aiFailureRecovery = null;
    guidedWorkflowSession = null;
    if (resetAssistantMode) assistantMode = "guide";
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
    return native ? "未保存のサンプル" : "ブラウザーデモ";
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
      <button
        class="button primary build-button"
        type="button"
        onclick={openBuildModal}
        disabled={busyAction !== null || buildBusy}
      >Build</button>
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
    <section class="panel creation-panel" aria-label="制作エディター">
      <nav class="studio-mode-tabs" aria-label="制作モード">
        <button class:active={editorMode === "chat"} type="button" onclick={() => (editorMode = "chat")}><span>✦</span>制作アシスト</button>
        <button class:active={editorMode === "bible"} type="button" onclick={() => (editorMode = "bible")}><span>▤</span>設定資料</button>
        <button class:active={editorMode === "characters"} type="button" onclick={() => (editorMode = "characters")}><span>人</span>キャラクター</button>
        <button class:active={editorMode === "story"} type="button" onclick={() => (editorMode = "story")}><span>◇</span>ストーリー</button>
        <button class:active={editorMode === "variables"} type="button" onclick={() => (editorMode = "variables")}><span>⌘</span>変数</button>
      </nav>

      <div class="creation-content">
        {#if editorMode === "chat"}
          <div class="chat-view">
            <div class="panel-heading">
              <div>
                <p class="section-kicker">HYBRID CREATION</p>
                <h2>物語をつくる</h2>
              </div>
              <div class="ai-heading-actions">
                {#if aiUndoHistory.length > 0}
                  <button class="undo-ai-button" type="button" onclick={undoAiChange}>↶ Undo変更</button>
                {/if}
                {#if session && messages.length > 1}
                  <button class="reset-chat-button" type="button" onclick={resetConversation} disabled={chatHistoryBusy || aiBusy}>会話をリセット</button>
                {/if}
                <button class="round-button" type="button" onclick={openAiSettings} aria-label="AI Provider設定">⚙</button>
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
          <StoryBibleEditor
            {project}
            bible={storyBible}
            busy={storyBibleBusy}
            oncommand={handleStoryBibleCommand}
          />
        {:else if editorMode === "characters"}
          <CharacterEditor {project} oncommand={handleProjectCommand} />
        {:else if editorMode === "story"}
          <StoryEditor {project} oncommand={handleProjectCommand} />
        {:else}
          <VariableEditor {project} oncommand={handleProjectCommand} />
        {/if}
      </div>
    </section>

    <RuntimePreview
      {project}
      rootPath={session?.rootPath ?? null}
      {gateway}
      {thumbnails}
      onnotify={notify}
    />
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
  onclose={() => (showBuild = false)}
  onchoose={chooseBuildOutput}
  onbuild={buildWindowsGame}
/>

{#if notification}
  <div class:error={notificationKind === "error"} class="toast" role="status">{notificationKind === "error" ? "!" : "✓"} {notification}</div>
{/if}
