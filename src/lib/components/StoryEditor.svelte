<script lang="ts">
  import {
    applyProjectCommand,
    type DuplicateNodeCommand,
    type DuplicateSceneCommand,
    type ProjectCommand,
  } from "../domain/commands";
  import type {
    Choice,
    PortraitPosition,
    Project,
    Scene,
    StageAction,
    StoryNode,
    VariableCondition,
    VariableEffect,
    VariableValue,
  } from "../domain/types";
  import {
    DEFAULT_FADE_DURATION_MS,
    DEFAULT_WAIT_DURATION_MS,
    FADE_DURATION_MS_MAX,
    FADE_DURATION_MS_MIN,
    WAIT_DURATION_MS_MAX,
    WAIT_DURATION_MS_MIN,
  } from "../domain/types";
  import {
    normalizedDraftsEqual,
    type DraftGuardReporter,
    type DraftTransitionRequester,
  } from "../editor/draft-guard";
  import ConditionEditor from "./ConditionEditor.svelte";

  export let project: Project;
  export let oncommand: (command: ProjectCommand) => boolean;
  export let onduplicatescene: (
    command: DuplicateSceneCommand,
    copySceneNote: boolean,
  ) => boolean;
  export let onduplicatenode: (command: DuplicateNodeCommand) => boolean;
  export let onpreviewscene: (sceneId: string) => void = () => undefined;
  export let sceneNoteIds: string[] = [];
  export let focusSceneId = "";
  export let focusNodeId = "";
  export let onguardchange: DraftGuardReporter = () => undefined;
  export let onrequesttransition: DraftTransitionRequester = (proceed) => {
    void proceed();
  };

  const nodeLabels: Record<StoryNode["type"], string> = {
    narration: "ナレーション",
    dialogue: "台詞",
    choice: "選択肢",
    command: "変数操作",
    jump: "シーン移動",
    branch: "条件分岐",
    stage: "演出",
    end: "終了",
  };

  let selectedSceneId = focusSceneId;
  let loadedSceneId = "";
  let draft: Scene | null = null;
  let baseline: Scene | null = null;
  let isNew = false;
  let selectedNodeId = focusNodeId;
  let newNodeType: StoryNode["type"] = "narration";

  $: if (
    !isNew &&
    !project.story.scenes.some((scene) => scene.id === selectedSceneId)
  ) {
    selectedSceneId = project.story.scenes[0]?.id ?? "";
  }
  $: sourceScene = project.story.scenes.find((scene) => scene.id === selectedSceneId);
  $: if (!isNew && sourceScene && sourceScene.id !== loadedSceneId) {
    loadScene(sourceScene);
  }
  $: selectedNode = draft?.nodes.find((node) => node.id === selectedNodeId);
  $: backgroundAssets = project.assets.filter((asset) => asset.type === "background");
  $: bgmAssets = project.assets.filter((asset) => asset.type === "bgm");
  $: voiceAssets = project.assets.filter((asset) => asset.type === "voice");
  $: seAssets = project.assets.filter((asset) => asset.type === "se");
  $: portraitCharacters = project.characters.filter(
    (character) => character.portraits.length > 0,
  );
  $: draftDirty = !normalizedDraftsEqual(baseline, draft, normalizeScene);
  $: draftCanApply = canApplyScene(draft, project);
  $: onguardchange(
    draft
      ? {
          id: `scene:${draft.id}`,
          label: `シーン「${draft.title.trim() || "タイトル未設定"}」`,
          dirty: draftDirty,
          canApply: draftCanApply,
          apply: saveScene,
          discard: discardDraft,
        }
      : null,
  );

  function addScene(): void {
    onrequesttransition(() => {
      const scene: Scene = {
        id: makeId("scene"),
        title: `シーン ${project.story.scenes.length + 1}`,
        nodes: [],
      };
      selectedSceneId = scene.id;
      loadedSceneId = scene.id;
      selectedNodeId = "";
      baseline = null;
      draft = scene;
      isNew = true;
    });
  }

  function selectScene(scene: Scene): void {
    if (!isNew && scene.id === selectedSceneId) return;
    onrequesttransition(() => loadScene(scene));
  }

  function loadScene(scene: Scene): void {
    selectedSceneId = scene.id;
    loadedSceneId = scene.id;
    baseline = normalizeScene(scene);
    draft = structuredClone(scene);
    selectedNodeId = draft.nodes.some((node) => node.id === selectedNodeId)
      ? selectedNodeId
      : (draft.nodes[0]?.id ?? "");
    isNew = false;
  }

  function saveScene(): boolean {
    if (!draftCanApply || !draft) return false;
    const normalized = normalizeScene(draft);
    const shouldSetStart = isNew && project.story.startSceneId === null;
    const applied = oncommand({
      type: "story.scene.upsert",
      payload: normalized,
    });
    if (!applied) return false;
    baseline = structuredClone(normalized);
    draft = structuredClone(normalized);
    isNew = false;
    loadedSceneId = normalized.id;
    if (shouldSetStart) {
      oncommand({ type: "story.start.set", payload: { sceneId: normalized.id } });
    }
    return true;
  }

  function deleteScene(): void {
    onrequesttransition(performDeleteScene);
  }

  function performDeleteScene(): void {
    if (!draft || !window.confirm(`「${draft.title}」を削除しますか？`)) return;
    oncommand({
      type: "entity.delete",
      payload: { entityType: "scene", id: draft.id },
    });
  }

  function setStartScene(): void {
    if (!draft || isNew) return;
    oncommand({ type: "story.start.set", payload: { sceneId: draft.id } });
  }

  function previewScene(): void {
    if (!draft || isNew) return;
    const sceneId = draft.id;
    onrequesttransition(() => onpreviewscene(sceneId));
  }

  function duplicateScene(): void {
    if (!draft || isNew) return;
    const sourceSceneId = draft.id;
    onrequesttransition(() => {
      const source = draft?.id === sourceSceneId ? draft : null;
      if (!source) return;
      const duplicateSceneId = makeId("scene");
      const command: DuplicateSceneCommand = {
        type: "story.scene.duplicate",
        payload: {
          sourceSceneId,
          duplicateSceneId,
          nodeIds: source.nodes.map((node) => ({
            sourceId: node.id,
            duplicateId: makeId("node"),
          })),
          choiceIds: source.nodes.flatMap((node) =>
            node.type === "choice"
              ? node.choices.map((choice) => ({
                  sourceNodeId: node.id,
                  sourceId: choice.id,
                  duplicateId: makeId("choice"),
                }))
              : [],
          ),
        },
      };
      const copySceneNote =
        sceneNoteIds.includes(sourceSceneId) &&
        window.confirm(
          "このシーンの設定資料（シーン補足）も複製しますか？\nOK: 補足も複製 / キャンセル: シーンだけ複製",
        );
      onduplicatescene(command, copySceneNote);
    });
  }

  function selectNode(nodeId: string): void {
    if (nodeId === selectedNodeId) return;
    onrequesttransition(() => {
      selectedNodeId = nodeId;
    });
  }

  function addNode(): void {
    if (!draft) return;
    const node = createNode(newNodeType);
    if (!node) return;
    draft = { ...draft, nodes: [...draft.nodes, node] };
    selectedNodeId = node.id;
  }

  function duplicateNode(): void {
    if (!draft || !selectedNode || isNew) return;
    const sceneId = draft.id;
    const sourceNodeId = selectedNode.id;
    onrequesttransition(() => {
      const source =
        draft?.id === sceneId
          ? draft.nodes.find((node) => node.id === sourceNodeId)
          : undefined;
      if (!source) return;
      const command: DuplicateNodeCommand = {
        type: "story.node.duplicate",
        payload: {
          sceneId,
          sourceNodeId,
          duplicateNodeId: makeId("node"),
          choiceIds:
            source.type === "choice"
              ? source.choices.map((choice) => ({
                  sourceId: choice.id,
                  duplicateId: makeId("choice"),
                }))
              : [],
        },
      };
      onduplicatenode(command);
    });
  }

  function createNode(type: StoryNode["type"]): StoryNode | null {
    const id = makeId("node");
    if (type === "narration") return { id, type, text: "" };
    if (type === "dialogue") {
      const character = project.characters[0];
      if (!character) {
        window.alert("先にキャラクターを作成してください。");
        return null;
      }
      return { id, type, characterId: character.id, text: "" };
    }
    if (type === "choice") {
      if (!draft) return null;
      return {
        id,
        type,
        choices: [
          { id: makeId("choice"), label: "選択肢", targetSceneId: draft.id },
        ],
      };
    }
    if (type === "command") return { id, type, effects: [] };
    if (type === "jump") {
      if (!draft) return null;
      return { id, type, targetSceneId: draft.id };
    }
    if (type === "branch") {
      if (!draft) return null;
      const condition = defaultCondition();
      if (!condition) {
        window.alert("条件分岐を作る前に変数を作成してください。");
        return null;
      }
      return {
        id,
        type,
        condition,
        trueSceneId: draft.id,
        falseSceneId: draft.id,
      };
    }
    if (type === "stage") {
      return {
        id,
        type,
        action: { type: "background.set", assetId: null },
      };
    }
    return { id, type: "end", endingName: "" };
  }

  function updateSelectedNode(node: StoryNode): void {
    if (!draft) return;
    draft = {
      ...draft,
      nodes: draft.nodes.map((candidate) => (candidate.id === node.id ? node : candidate)),
    };
  }

  function updateDialogueCharacter(
    node: Extract<StoryNode, { type: "dialogue" }>,
    characterId: string,
  ): void {
    const character = project.characters.find(
      (candidate) => candidate.id === characterId,
    );
    const expression =
      node.expression &&
      character?.portraits.some(
        (portrait) => portrait.expression === node.expression,
      )
        ? node.expression
        : undefined;
    updateSelectedNode({
      ...node,
      characterId,
      expression,
    });
  }

  function dialogueExpressions(characterId: string): string[] {
    return (
      project.characters
        .find((character) => character.id === characterId)
        ?.portraits.map((portrait) => portrait.expression) ?? []
    );
  }

  function deleteNode(): void {
    if (!draft || !selectedNode) return;
    const index = draft.nodes.findIndex((node) => node.id === selectedNode.id);
    const nodes = draft.nodes.filter((node) => node.id !== selectedNode.id);
    draft = { ...draft, nodes };
    selectedNodeId = nodes[Math.min(index, nodes.length - 1)]?.id ?? "";
  }

  function moveNode(offset: -1 | 1): void {
    if (!draft || !selectedNode) return;
    const index = draft.nodes.findIndex((node) => node.id === selectedNode.id);
    const target = index + offset;
    if (index < 0 || target < 0 || target >= draft.nodes.length) return;
    const nodes = [...draft.nodes];
    [nodes[index], nodes[target]] = [nodes[target], nodes[index]];
    draft = { ...draft, nodes };
  }

  function addChoice(node: Extract<StoryNode, { type: "choice" }>): void {
    if (!draft) return;
    updateSelectedNode({
      ...node,
      choices: [
        ...node.choices,
        { id: makeId("choice"), label: "新しい選択肢", targetSceneId: draft.id },
      ],
    });
  }

  function updateChoice(
    node: Extract<StoryNode, { type: "choice" }>,
    index: number,
    choice: Choice,
  ): void {
    updateSelectedNode({
      ...node,
      choices: node.choices.map((candidate, candidateIndex) =>
        candidateIndex === index ? choice : candidate,
      ),
    });
  }

  function deleteChoice(node: Extract<StoryNode, { type: "choice" }>, index: number): void {
    updateSelectedNode({
      ...node,
      choices: node.choices.filter((_, candidateIndex) => candidateIndex !== index),
    });
  }

  function toggleCondition(
    node: Extract<StoryNode, { type: "choice" }>,
    index: number,
    enabled: boolean,
  ): void {
    const choice = node.choices[index];
    if (!choice) return;
    const condition = enabled ? defaultCondition() ?? undefined : undefined;
    updateChoice(node, index, { ...choice, condition });
  }

  function defaultCondition(): VariableCondition | null {
    const variable = project.variables[0];
    return variable
      ? {
          variableId: variable.id,
          operator: "eq",
          value: variable.initialValue,
        }
      : null;
  }

  function addChoiceEffect(node: Extract<StoryNode, { type: "choice" }>, index: number): void {
    const choice = node.choices[index];
    const variable = project.variables[0];
    if (!choice || !variable) return;
    updateChoice(node, index, {
      ...choice,
      effects: [
        ...(choice.effects ?? []),
        { variableId: variable.id, operation: "set", value: variable.initialValue },
      ],
    });
  }

  function updateChoiceEffect(
    node: Extract<StoryNode, { type: "choice" }>,
    choiceIndex: number,
    effectIndex: number,
    effect: VariableEffect,
  ): void {
    const choice = node.choices[choiceIndex];
    if (!choice) return;
    updateChoice(node, choiceIndex, {
      ...choice,
      effects: (choice.effects ?? []).map((candidate, index) =>
        index === effectIndex ? effect : candidate,
      ),
    });
  }

  function deleteChoiceEffect(
    node: Extract<StoryNode, { type: "choice" }>,
    choiceIndex: number,
    effectIndex: number,
  ): void {
    const choice = node.choices[choiceIndex];
    if (!choice) return;
    const effects = (choice.effects ?? []).filter((_, index) => index !== effectIndex);
    updateChoice(node, choiceIndex, { ...choice, effects: effects.length ? effects : undefined });
  }

  function addCommandEffect(node: Extract<StoryNode, { type: "command" }>): void {
    const variable = project.variables[0];
    if (!variable) return;
    updateSelectedNode({
      ...node,
      effects: [
        ...node.effects,
        { variableId: variable.id, operation: "set", value: variable.initialValue },
      ],
    });
  }

  function updateCommandEffect(
    node: Extract<StoryNode, { type: "command" }>,
    index: number,
    effect: VariableEffect,
  ): void {
    updateSelectedNode({
      ...node,
      effects: node.effects.map((candidate, candidateIndex) =>
        candidateIndex === index ? effect : candidate,
      ),
    });
  }

  function deleteCommandEffect(
    node: Extract<StoryNode, { type: "command" }>,
    index: number,
  ): void {
    updateSelectedNode({
      ...node,
      effects: node.effects.filter((_, candidateIndex) => candidateIndex !== index),
    });
  }

  function changeEffectVariable(effect: VariableEffect, variableId: string): VariableEffect {
    const variable = project.variables.find((candidate) => candidate.id === variableId);
    return {
      variableId,
      operation: "set",
      value: variable?.initialValue ?? false,
    };
  }

  function parseValue(variableId: string, raw: string): VariableValue {
    const variable = project.variables.find((candidate) => candidate.id === variableId);
    if (variable?.type === "number") return Number(raw);
    if (variable?.type === "boolean") return raw === "true";
    return raw;
  }

  function variableType(variableId: string): "string" | "number" | "boolean" {
    return project.variables.find((variable) => variable.id === variableId)?.type ?? "string";
  }

  function changeStageAction(
    node: Extract<StoryNode, { type: "stage" }>,
    type: StageAction["type"],
  ): void {
    const action: StageAction =
      type === "background.set"
        ? { type, assetId: null }
        : type === "bgm.play"
          ? { type, assetId: bgmAssets[0]?.id ?? "" }
          : type === "se.play"
            ? { type, assetId: seAssets[0]?.id ?? "" }
            : type === "portrait.show"
              ? {
                  type,
                  characterId: portraitCharacters[0]?.id ?? "",
                  expression:
                    portraitCharacters[0]?.portraits[0]?.expression ?? "",
                  position: "center",
                }
              : type === "portrait.hide"
                ? {
                    type,
                    characterId: project.characters[0]?.id ?? "",
                  }
                : type === "portrait.move"
                  ? {
                      type,
                      characterId: project.characters[0]?.id ?? "",
                      position: "center",
                    }
                  : type === "portrait.expression"
                    ? {
                        type,
                        characterId: portraitCharacters[0]?.id ?? "",
                        expression:
                          portraitCharacters[0]?.portraits[0]?.expression ??
                          "",
                      }
                    : type === "fade.out" || type === "fade.in"
                      ? { type, durationMs: DEFAULT_FADE_DURATION_MS }
                      : type === "wait"
                        ? { type, durationMs: DEFAULT_WAIT_DURATION_MS }
                        : { type: "bgm.stop" };
    updateSelectedNode({ ...node, action });
  }

  function updateStageDuration(
    node: Extract<StoryNode, { type: "stage" }>,
    raw: string,
  ): void {
    if (
      node.action.type !== "fade.out" &&
      node.action.type !== "fade.in" &&
      node.action.type !== "wait"
    ) {
      return;
    }
    const durationMs = Number(raw);
    updateSelectedNode({
      ...node,
      action: {
        ...node.action,
        durationMs: Number.isFinite(durationMs) ? durationMs : node.action.durationMs,
      },
    });
  }

  function updatePortraitStageCharacter(
    node: Extract<StoryNode, { type: "stage" }>,
    characterId: string,
  ): void {
    const action = node.action;
    if (
      action.type === "portrait.show" ||
      action.type === "portrait.expression"
    ) {
      const expression =
        project.characters.find(
          (character) => character.id === characterId,
        )?.portraits[0]?.expression ?? "";
      updateSelectedNode({
        ...node,
        action: { ...action, characterId, expression },
      });
    } else if (
      action.type === "portrait.hide" ||
      action.type === "portrait.move"
    ) {
      updateSelectedNode({
        ...node,
        action: { ...action, characterId },
      });
    }
  }

  function portraitExpressions(characterId: string): string[] {
    return (
      project.characters
        .find((character) => character.id === characterId)
        ?.portraits.map((portrait) => portrait.expression) ?? []
    );
  }

  function updatePortraitStageExpression(
    node: Extract<StoryNode, { type: "stage" }>,
    expression: string,
  ): void {
    if (
      node.action.type !== "portrait.show" &&
      node.action.type !== "portrait.expression"
    ) {
      return;
    }
    updateSelectedNode({
      ...node,
      action: { ...node.action, expression },
    });
  }

  function updatePortraitStagePosition(
    node: Extract<StoryNode, { type: "stage" }>,
    position: PortraitPosition,
  ): void {
    if (
      node.action.type !== "portrait.show" &&
      node.action.type !== "portrait.move"
    ) {
      return;
    }
    updateSelectedNode({
      ...node,
      action: { ...node.action, position },
    });
  }

  function portraitPositionLabel(position: PortraitPosition): string {
    return position === "left"
      ? "左"
      : position === "center"
        ? "中央"
        : "右";
  }

  function nodeSummary(node: StoryNode): string {
    if (node.type === "dialogue" || node.type === "narration") return node.text || "テキスト未入力";
    if (node.type === "choice") return `${node.choices.length}個の選択肢`;
    if (node.type === "command") return `${node.effects.length}個の変数操作`;
    if (node.type === "jump") {
      return (
        project.story.scenes.find((scene) => scene.id === node.targetSceneId)?.title ??
        "遷移先未設定"
      );
    }
    if (node.type === "branch") {
      const trueTitle =
        project.story.scenes.find((scene) => scene.id === node.trueSceneId)
          ?.title ?? "未設定";
      const falseTitle =
        project.story.scenes.find((scene) => scene.id === node.falseSceneId)
          ?.title ?? "未設定";
      return `成立: ${trueTitle} / 不成立: ${falseTitle}`;
    }
    if (node.type === "stage") {
      const action = node.action;
      if (action.type === "background.set") {
        const assetId = action.assetId;
        return assetId
          ? `背景: ${project.assets.find((asset) => asset.id === assetId)?.name ?? "未登録"}`
          : "背景を解除";
      }
      if (action.type === "bgm.play") {
        const assetId = action.assetId;
        return `BGM: ${project.assets.find((asset) => asset.id === assetId)?.name ?? "未登録"}`;
      }
      if (action.type === "bgm.stop") return "BGMを停止";
      if (action.type === "se.play") {
        const assetId = action.assetId;
        return `SE: ${project.assets.find((asset) => asset.id === assetId)?.name ?? "未登録"}`;
      }
      if (action.type === "fade.out") {
        return `フェードアウト: ${action.durationMs}ms`;
      }
      if (action.type === "fade.in") {
        return `フェードイン: ${action.durationMs}ms`;
      }
      if (action.type === "wait") {
        return `待機: ${action.durationMs}ms`;
      }
      const character =
        project.characters.find(
          (candidate) => candidate.id === action.characterId,
        )?.name ?? "未登録";
      if (action.type === "portrait.show") {
        return `立ち絵表示: ${character} / ${action.expression} / ${portraitPositionLabel(action.position)}`;
      }
      if (action.type === "portrait.hide") {
        return `立ち絵退場: ${character}`;
      }
      if (action.type === "portrait.move") {
        return `立ち絵移動: ${character} / ${portraitPositionLabel(action.position)}`;
      }
      return `立ち絵表情: ${character} / ${action.expression}`;
    }
    return node.endingName || "エンディング";
  }

  function discardDraft(): void {
    if (baseline) {
      draft = structuredClone(baseline);
      selectedNodeId = draft.nodes.some((node) => node.id === selectedNodeId)
        ? selectedNodeId
        : (draft.nodes[0]?.id ?? "");
      isNew = false;
      return;
    }
    draft = null;
    isNew = false;
    selectedSceneId = project.story.scenes[0]?.id ?? "";
    selectedNodeId = "";
    loadedSceneId = "";
  }

  function normalizeScene(scene: Scene): Scene {
    return {
      ...structuredClone(scene),
      title: scene.title.trim(),
    };
  }

  function canApplyScene(
    scene: Scene | null,
    currentProject: Project,
  ): boolean {
    if (!scene?.title.trim()) return false;
    return applyProjectCommand(
      currentProject,
      {
        type: "story.scene.upsert",
        payload: normalizeScene(scene),
      },
      currentProject.updatedAt,
    ).ok;
  }

  function makeId(prefix: string): string {
    const id =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    return `${prefix}-${id}`;
  }
</script>

<div class="story-editor">
  <aside class="scene-list">
    <div class="scene-heading">
      <div><span>SCENES</span><strong>{project.story.scenes.length} scenes</strong></div>
      <button type="button" onclick={addScene} aria-label="シーンを追加">＋</button>
    </div>
    {#each project.story.scenes as scene, index (scene.id)}
      <button
        class:active={scene.id === selectedSceneId}
        type="button"
        aria-current={scene.id === selectedSceneId ? "true" : undefined}
        onclick={() => selectScene(scene)}
      >
        <span class="scene-number">{String(index + 1).padStart(2, "0")}</span>
        <span><strong>{scene.title}</strong><small>{scene.nodes.length} nodes {project.story.startSceneId === scene.id ? "· START" : ""}</small></span>
      </button>
    {:else}
      <p>シーンを追加してください。</p>
    {/each}
  </aside>

  <section class="scene-workspace">
    {#if draft}
      <div class="scene-form">
        <div class="scene-form-heading">
          <div><span>SCENE SETTINGS</span><h3>{draft.title}</h3></div>
          <div class="heading-actions">
            <button type="button" onclick={previewScene} disabled={isNew}>▶ このSceneをプレビュー</button>
            {#if !isNew && project.story.startSceneId !== draft.id}<button type="button" onclick={setStartScene}>開始地点にする</button>{/if}
            <button type="button" onclick={duplicateScene} disabled={isNew}>複製</button>
            <button class="danger" type="button" onclick={deleteScene}>削除</button>
            <button class="save" type="button" onclick={saveScene} disabled={!draftCanApply}>変更を適用</button>
          </div>
        </div>
        <div class="scene-fields">
          <label>タイトル<input bind:value={draft.title} /></label>
          <label>背景
            <select bind:value={draft.backgroundAssetId}>
              <option value={undefined}>指定なし</option>
              {#each backgroundAssets as asset}<option value={asset.id}>{asset.name}</option>{/each}
            </select>
          </label>
          <label>BGM
            <select bind:value={draft.bgmAssetId}>
              <option value={undefined}>指定なし</option>
              {#each bgmAssets as asset}<option value={asset.id}>{asset.name}</option>{/each}
            </select>
          </label>
        </div>
      </div>

      <div class="node-workspace">
        <aside class="node-list">
          <div class="node-add">
            <select bind:value={newNodeType} aria-label="追加するノード種別">
              {#each Object.entries(nodeLabels) as [value, label]}<option {value}>{label}</option>{/each}
            </select>
            <button type="button" onclick={addNode} aria-label="ノードを追加">＋</button>
          </div>
          {#each draft.nodes as node, index (node.id)}
            <button
              class:active={node.id === selectedNodeId}
              type="button"
              aria-current={node.id === selectedNodeId ? "true" : undefined}
              onclick={() => selectNode(node.id)}
            >
              <span>{index + 1}</span>
              <span><strong>{nodeLabels[node.type]}</strong><small>{nodeSummary(node)}</small></span>
            </button>
          {:else}
            <p>Nodeを追加して物語を組み立てます。</p>
          {/each}
        </aside>

        <div class="node-editor">
          {#if selectedNode}
            <div class="node-toolbar">
              <div><span>{nodeLabels[selectedNode.type].toUpperCase()} NODE</span><code>{selectedNode.id}</code></div>
              <div><button type="button" onclick={() => moveNode(-1)} aria-label="ノードを上へ移動">↑</button><button type="button" onclick={() => moveNode(1)} aria-label="ノードを下へ移動">↓</button><button type="button" onclick={duplicateNode} disabled={isNew}>複製</button><button class="danger" type="button" onclick={deleteNode}>削除</button></div>
            </div>

            {#if selectedNode.type === "narration"}
              <label>本文<textarea value={selectedNode.text} oninput={(event) => updateSelectedNode({ ...selectedNode, text: event.currentTarget.value })} rows="6"></textarea></label>
            {:else if selectedNode.type === "dialogue"}
              <label>話者
                <select value={selectedNode.characterId} onchange={(event) => updateDialogueCharacter(selectedNode, event.currentTarget.value)}>
                  {#each project.characters as character}<option value={character.id}>{character.name}</option>{/each}
                </select>
              </label>
              <label>表情
                <select
                  value={selectedNode.expression ?? ""}
                  onchange={(event) =>
                    updateSelectedNode({
                      ...selectedNode,
                      expression: event.currentTarget.value || undefined,
                    })}
                >
                  <option value="">指定なし</option>
                  {#if selectedNode.expression && !dialogueExpressions(selectedNode.characterId).includes(selectedNode.expression)}
                    <option value={selectedNode.expression} disabled>未登録: {selectedNode.expression}</option>
                  {/if}
                  {#each dialogueExpressions(selectedNode.characterId) as expression}
                    <option value={expression}>{expression}</option>
                  {/each}
                </select>
                {#if !dialogueExpressions(selectedNode.characterId).length}
                  <small>Character Editorで立ち絵と表情を登録できます。</small>
                {/if}
              </label>
              <label>Voice
                <select
                  value={selectedNode.voiceAssetId ?? ""}
                  onchange={(event) =>
                    updateSelectedNode({
                      ...selectedNode,
                      voiceAssetId: event.currentTarget.value || undefined,
                    })}
                >
                  <option value="">指定なし</option>
                  {#if selectedNode.voiceAssetId && !voiceAssets.some((asset) => asset.id === selectedNode.voiceAssetId)}
                    <option value={selectedNode.voiceAssetId} disabled>未登録: {selectedNode.voiceAssetId}</option>
                  {/if}
                  {#each voiceAssets as asset}
                    <option value={asset.id}>{asset.name}</option>
                  {/each}
                </select>
                {#if !voiceAssets.length}
                  <small>Voice Assetを取り込むと選択できます。</small>
                {/if}
              </label>
              <label>台詞<textarea value={selectedNode.text} oninput={(event) => updateSelectedNode({ ...selectedNode, text: event.currentTarget.value })} rows="5"></textarea></label>
            {:else if selectedNode.type === "choice"}
              <div class="subheading"><strong>選択肢</strong><button type="button" onclick={() => addChoice(selectedNode)}>＋ 選択肢</button></div>
              {#each selectedNode.choices as choice, choiceIndex (choice.id)}
                <article class="choice-card">
                  <div class="choice-title"><span>CHOICE {choiceIndex + 1}</span><button type="button" aria-label={`選択肢${choiceIndex + 1}を削除`} onclick={() => deleteChoice(selectedNode, choiceIndex)}>×</button></div>
                  <label>表示文<input value={choice.label} oninput={(event) => updateChoice(selectedNode, choiceIndex, { ...choice, label: event.currentTarget.value })} /></label>
                  <label>遷移先
                    <select value={choice.targetSceneId} onchange={(event) => updateChoice(selectedNode, choiceIndex, { ...choice, targetSceneId: event.currentTarget.value })}>
                      {#each project.story.scenes as scene}<option value={scene.id}>{scene.title}</option>{/each}
                    </select>
                  </label>
                  <label class="check"><input type="checkbox" checked={Boolean(choice.condition)} onchange={(event) => toggleCondition(selectedNode, choiceIndex, event.currentTarget.checked)} /> 条件を設定</label>
                  {#if choice.condition}
                    <ConditionEditor
                      {project}
                      condition={choice.condition}
                      onchange={(condition) =>
                        updateChoice(selectedNode, choiceIndex, {
                          ...choice,
                          condition,
                        })}
                    />
                  {/if}
                  <div class="subheading effects"><strong>選択後の変数操作</strong><button type="button" onclick={() => addChoiceEffect(selectedNode, choiceIndex)} disabled={!project.variables.length}>＋ 操作</button></div>
                  {#each choice.effects ?? [] as effect, effectIndex}
                    <div class="effect-row">
                      <select value={effect.variableId} onchange={(event) => updateChoiceEffect(selectedNode, choiceIndex, effectIndex, changeEffectVariable(effect, event.currentTarget.value))}>
                        {#each project.variables as variable}<option value={variable.id}>{variable.name}</option>{/each}
                      </select>
                      <select value={effect.operation} onchange={(event) => updateChoiceEffect(selectedNode, choiceIndex, effectIndex, { ...effect, operation: event.currentTarget.value as VariableEffect["operation"] })}>
                        <option value="set">set</option>{#if variableType(effect.variableId) === "number"}<option value="add">add</option><option value="subtract">subtract</option>{/if}
                      </select>
                      {#if variableType(effect.variableId) === "boolean"}
                        <select value={String(effect.value)} onchange={(event) => updateChoiceEffect(selectedNode, choiceIndex, effectIndex, { ...effect, value: event.currentTarget.value === "true" })}><option value="true">true</option><option value="false">false</option></select>
                      {:else}
                        <input type={variableType(effect.variableId) === "number" ? "number" : "text"} value={String(effect.value)} oninput={(event) => updateChoiceEffect(selectedNode, choiceIndex, effectIndex, { ...effect, value: parseValue(effect.variableId, event.currentTarget.value) })} />
                      {/if}
                      <button type="button" aria-label={`選択肢${choiceIndex + 1}の変数操作${effectIndex + 1}を削除`} onclick={() => deleteChoiceEffect(selectedNode, choiceIndex, effectIndex)}>×</button>
                    </div>
                  {/each}
                </article>
              {/each}
            {:else if selectedNode.type === "command"}
              <div class="subheading"><strong>自動で実行する変数操作</strong><button type="button" onclick={() => addCommandEffect(selectedNode)} disabled={!project.variables.length}>＋ 操作</button></div>
              {#each selectedNode.effects as effect, effectIndex}
                <div class="effect-row">
                  <select value={effect.variableId} onchange={(event) => updateCommandEffect(selectedNode, effectIndex, changeEffectVariable(effect, event.currentTarget.value))}>
                    {#each project.variables as variable}<option value={variable.id}>{variable.name}</option>{/each}
                  </select>
                  <select value={effect.operation} onchange={(event) => updateCommandEffect(selectedNode, effectIndex, { ...effect, operation: event.currentTarget.value as VariableEffect["operation"] })}>
                    <option value="set">set</option>{#if variableType(effect.variableId) === "number"}<option value="add">add</option><option value="subtract">subtract</option>{/if}
                  </select>
                  {#if variableType(effect.variableId) === "boolean"}
                    <select value={String(effect.value)} onchange={(event) => updateCommandEffect(selectedNode, effectIndex, { ...effect, value: event.currentTarget.value === "true" })}><option value="true">true</option><option value="false">false</option></select>
                  {:else}
                    <input type={variableType(effect.variableId) === "number" ? "number" : "text"} value={String(effect.value)} oninput={(event) => updateCommandEffect(selectedNode, effectIndex, { ...effect, value: parseValue(effect.variableId, event.currentTarget.value) })} />
                  {/if}
                  <button type="button" aria-label={`変数操作${effectIndex + 1}を削除`} onclick={() => deleteCommandEffect(selectedNode, effectIndex)}>×</button>
                </div>
              {/each}
              {#if !project.variables.length}<p class="hint">先に変数を作成してください。</p>{/if}
            {:else if selectedNode.type === "jump"}
              <label>遷移先シーン
                <select
                  value={selectedNode.targetSceneId}
                  onchange={(event) =>
                    updateSelectedNode({
                      ...selectedNode,
                      targetSceneId: event.currentTarget.value,
                    })}
                >
                  {#each project.story.scenes as scene}
                    <option value={scene.id}>{scene.title}</option>
                  {/each}
                </select>
                <small>到達すると、このシーンの後続Nodeを実行せず遷移先の先頭へ移動します。</small>
              </label>
            {:else if selectedNode.type === "branch"}
              <div class="subheading">
                <strong>分岐条件</strong>
                <span>条件を評価して、どちらかのScene先頭へ自動遷移します。</span>
              </div>
              <ConditionEditor
                {project}
                condition={selectedNode.condition}
                onchange={(condition) =>
                  updateSelectedNode({ ...selectedNode, condition })}
              />
              <div class="branch-targets">
                <label>条件成立時
                  <select
                    value={selectedNode.trueSceneId}
                    onchange={(event) =>
                      updateSelectedNode({
                        ...selectedNode,
                        trueSceneId: event.currentTarget.value,
                      })}
                  >
                    {#each project.story.scenes as scene}
                      <option value={scene.id}>{scene.title}</option>
                    {/each}
                  </select>
                </label>
                <label>条件不成立時
                  <select
                    value={selectedNode.falseSceneId}
                    onchange={(event) =>
                      updateSelectedNode({
                        ...selectedNode,
                        falseSceneId: event.currentTarget.value,
                      })}
                  >
                    {#each project.story.scenes as scene}
                      <option value={scene.id}>{scene.title}</option>
                    {/each}
                  </select>
                </label>
              </div>
              <p class="hint">Branch以降の同一Scene内Nodeには到達しません。</p>
            {:else if selectedNode.type === "stage"}
              <label>演出
                <select
                  value={selectedNode.action.type}
                  onchange={(event) =>
                    changeStageAction(
                      selectedNode,
                      event.currentTarget.value as StageAction["type"],
                    )}
                >
                  <option value="background.set">背景を設定・解除</option>
                  <option value="bgm.play" disabled={!bgmAssets.length}>BGMを開始・変更</option>
                  <option value="bgm.stop">BGMを停止</option>
                  <option value="se.play" disabled={!seAssets.length}>SEを再生</option>
                  <option value="portrait.show" disabled={!portraitCharacters.length}>立ち絵を表示</option>
                  <option value="portrait.hide" disabled={!project.characters.length}>立ち絵を退場</option>
                  <option value="portrait.move" disabled={!project.characters.length}>立ち絵を移動</option>
                  <option value="portrait.expression" disabled={!portraitCharacters.length}>立ち絵の表情を変更</option>
                  <option value="fade.out">フェードアウト</option>
                  <option value="fade.in">フェードイン</option>
                  <option value="wait">待機</option>
                </select>
              </label>
              {#if selectedNode.action.type === "background.set"}
                <label>背景
                  <select
                    value={selectedNode.action.assetId ?? ""}
                    onchange={(event) =>
                      updateSelectedNode({
                        ...selectedNode,
                        action: {
                          type: "background.set",
                          assetId: event.currentTarget.value || null,
                        },
                      })}
                  >
                    <option value="">背景を解除</option>
                    {#each backgroundAssets as asset}
                      <option value={asset.id}>{asset.name}</option>
                    {/each}
                  </select>
                </label>
              {:else if selectedNode.action.type === "bgm.play"}
                <label>BGM
                  <select
                    value={selectedNode.action.assetId}
                    onchange={(event) =>
                      updateSelectedNode({
                        ...selectedNode,
                        action: {
                          type: "bgm.play",
                          assetId: event.currentTarget.value,
                        },
                      })}
                  >
                    {#each bgmAssets as asset}
                      <option value={asset.id}>{asset.name}</option>
                    {/each}
                  </select>
                  {#if !bgmAssets.length}<small>BGM Assetを取り込んでください。</small>{/if}
                </label>
              {:else if selectedNode.action.type === "se.play"}
                <label>SE
                  <select
                    value={selectedNode.action.assetId}
                    onchange={(event) =>
                      updateSelectedNode({
                        ...selectedNode,
                        action: {
                          type: "se.play",
                          assetId: event.currentTarget.value,
                        },
                      })}
                  >
                    {#each seAssets as asset}
                      <option value={asset.id}>{asset.name}</option>
                    {/each}
                  </select>
                  {#if !seAssets.length}<small>SE Assetを取り込んでください。</small>{/if}
                </label>
              {:else if selectedNode.action.type === "portrait.show" || selectedNode.action.type === "portrait.expression" || selectedNode.action.type === "portrait.hide" || selectedNode.action.type === "portrait.move"}
                <label>キャラクター
                  <select
                    value={selectedNode.action.characterId}
                    onchange={(event) =>
                      updatePortraitStageCharacter(
                        selectedNode,
                        event.currentTarget.value,
                      )}
                    disabled={!project.characters.length}
                  >
                    {#each (selectedNode.action.type === "portrait.show" || selectedNode.action.type === "portrait.expression" ? portraitCharacters : project.characters) as character}
                      <option value={character.id}>{character.name}</option>
                    {/each}
                  </select>
                  {#if !project.characters.length}
                    <small>先にキャラクターを作成してください。</small>
                  {:else if (selectedNode.action.type === "portrait.show" || selectedNode.action.type === "portrait.expression") && !portraitCharacters.length}
                    <small>表情と立ち絵Assetを登録したキャラクターが必要です。</small>
                  {/if}
                </label>
                {#if selectedNode.action.type === "portrait.show" || selectedNode.action.type === "portrait.expression"}
                  <label>表情
                    <select
                      value={selectedNode.action.expression}
                      onchange={(event) =>
                        updatePortraitStageExpression(
                          selectedNode,
                          event.currentTarget.value,
                        )}
                      disabled={!portraitExpressions(selectedNode.action.characterId).length}
                    >
                      {#each portraitExpressions(selectedNode.action.characterId) as expression}
                        <option value={expression}>{expression}</option>
                      {/each}
                    </select>
                    {#if !portraitExpressions(selectedNode.action.characterId).length}
                      <small>このキャラクターには表情が登録されていません。</small>
                    {/if}
                  </label>
                {/if}
                {#if selectedNode.action.type === "portrait.show" || selectedNode.action.type === "portrait.move"}
                  <label>表示位置
                    <select
                      value={selectedNode.action.position}
                      onchange={(event) =>
                        updatePortraitStagePosition(
                          selectedNode,
                          event.currentTarget.value as PortraitPosition,
                        )}
                    >
                      <option value="left">左</option>
                      <option value="center">中央</option>
                      <option value="right">右</option>
                    </select>
                  </label>
                {/if}
                <p class="hint">最初の立ち絵演出から明示管理へ切り替わります。対象が未表示の退場・移動・表情変更も安全に次へ進みます。</p>
              {:else if selectedNode.action.type === "fade.out" || selectedNode.action.type === "fade.in" || selectedNode.action.type === "wait"}
                <label>{selectedNode.action.type === "wait" ? "待機時間 (ms)" : "フェード時間 (ms)"}
                  <input
                    type="number"
                    min={selectedNode.action.type === "wait" ? WAIT_DURATION_MS_MIN : FADE_DURATION_MS_MIN}
                    max={selectedNode.action.type === "wait" ? WAIT_DURATION_MS_MAX : FADE_DURATION_MS_MAX}
                    step="1"
                    value={selectedNode.action.durationMs}
                    oninput={(event) =>
                      updateStageDuration(selectedNode, event.currentTarget.value)}
                  />
                </label>
                <p class="hint">
                  {selectedNode.action.type === "wait"
                    ? `${WAIT_DURATION_MS_MIN}〜${WAIT_DURATION_MS_MAX} ms。Skip中は即時完了します。`
                    : `${FADE_DURATION_MS_MIN}〜${FADE_DURATION_MS_MAX} ms。Skip中は即時完了します。`}
                </p>
              {/if}
              <p class="hint">Runtimeはこの演出を一度処理してから次のNodeへ進みます。</p>
            {:else if selectedNode.type === "end"}
              <label>エンディング名<input value={selectedNode.endingName ?? ""} oninput={(event) => updateSelectedNode({ ...selectedNode, endingName: event.currentTarget.value || undefined })} placeholder="例：また会う日まで" /></label>
            {/if}
          {:else}
            <div class="blank"><span>◇</span><strong>Nodeを選択</strong><p>左の一覧からNodeを選ぶか、新しく追加してください。</p></div>
          {/if}
        </div>
      </div>
    {:else}
      <div class="blank"><span>物</span><strong>最初のシーンを作りましょう</strong><p>シーンには台詞、選択肢、シーン移動、変数操作、終了を順番に配置できます。</p><button type="button" onclick={addScene}>＋ シーンを追加</button></div>
    {/if}
  </section>
</div>

<style>
  .story-editor { min-height: 0; height: 100%; display: grid; grid-template-columns: 160px 1fr; }
  .scene-list { min-width: 0; overflow: auto; border-right: 1px solid var(--line); background: #12131b; }
  .scene-heading { min-height: 62px; padding: 12px; display: flex; align-items: center; justify-content: space-between; border-bottom: 1px solid var(--line); }
  .scene-heading span, .scene-form-heading span, .node-toolbar span { display: block; color: var(--text-subtle); font-size: 10px; font-weight: 700; letter-spacing: .15em; }
  .scene-heading strong { display: block; margin-top: 3px; font-size: 10px; }
  .scene-heading button { width: 36px; height: 36px; border: 1px solid var(--line); border-radius: 8px; color: #c9c2ff; background: #1d1e28; cursor: pointer; }
  .scene-list > button { width: 100%; display: flex; align-items: center; gap: 8px; padding: 10px; border: 0; border-bottom: 1px solid rgba(255,255,255,.04); text-align: left; background: transparent; cursor: pointer; }
  .scene-list > button.active { background: rgba(124,106,226,.13); }
  .scene-number { flex: 0 0 26px; height: 26px; display: grid; place-items: center; border: 1px solid var(--line); border-radius: 7px; color: #9a8ee5; font-size: 10px; }
  .scene-list > button > span:last-child { min-width: 0; }
  .scene-list strong, .scene-list small { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .scene-list strong { font-size: 11px; }
  .scene-list small { margin-top: 3px; color: var(--text-subtle); font-size: 10px; }
  .scene-list > p { padding: 15px 12px; color: var(--text-subtle); font-size: 11px; }
  .scene-workspace { min-width: 0; min-height: 0; overflow: hidden; display: grid; grid-template-rows: auto 1fr; }
  .scene-form { padding: 13px 15px 10px; border-bottom: 1px solid var(--line); background: #161720; }
  .scene-form-heading { display: grid; gap: 10px; margin-bottom: 10px; }
  h3 { margin: 3px 0 0; font-size: 13px; }
  .heading-actions { display: grid; grid-template-columns: repeat(auto-fit, minmax(66px, 1fr)); gap: 5px; }
  .heading-actions button, .node-toolbar button, .subheading button, .blank button { min-height: 36px; padding: 5px 9px; border: 1px solid var(--line); border-radius: 7px; color: #c2bed2; background: #1c1d27; cursor: pointer; font-size: 11px; line-height: 1.35; }
  button.save { border-color: transparent; color: white; background: #7767df; }
  button.danger { color: #d99595; background: rgba(195,81,81,.08); }
  .scene-fields { display: grid; grid-template-columns: 1.4fr 1fr 1fr; gap: 8px; }
  label { display: block; color: #bbc0cd; font-size: 11px; font-weight: 600; }
  input, select, textarea { width: 100%; margin-top: 5px; padding: 7px 9px; border: 1px solid var(--line); border-radius: 7px; outline: 0; color: #ececf2; background: #101118; font: inherit; font-size: 12px; }
  input, select { height: 36px; }
  textarea { resize: vertical; line-height: 1.6; }
  input:focus, select:focus, textarea:focus { border-color: rgba(141,124,255,.6); }
  label small { display: block; margin-top: 5px; color: var(--text-subtle); font-size: 10px; font-weight: 400; }
  .node-workspace { min-height: 0; display: grid; grid-template-columns: 125px 1fr; }
  .node-list { min-width: 0; overflow: auto; border-right: 1px solid var(--line); background: #111219; }
  .node-add { display: grid; grid-template-columns: 1fr 36px; gap: 4px; padding: 8px; border-bottom: 1px solid var(--line); }
  .node-add select { margin: 0; }
  .node-add button { border: 1px solid var(--line); border-radius: 7px; color: #cbc4ff; background: #1e1f29; cursor: pointer; }
  .node-list > button { width: 100%; display: flex; gap: 7px; padding: 9px; border: 0; border-bottom: 1px solid rgba(255,255,255,.04); text-align: left; background: transparent; cursor: pointer; }
  .node-list > button.active { background: rgba(124,106,226,.12); }
  .node-list > button > span:first-child { flex: 0 0 19px; height: 19px; display: grid; place-items: center; border-radius: 5px; color: #8277c5; background: rgba(124,106,226,.1); font-size: 10px; }
  .node-list > button > span:last-child { min-width: 0; }
  .node-list strong, .node-list small { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .node-list strong { font-size: 10px; }
  .node-list small { margin-top: 3px; color: var(--text-subtle); font-size: 10px; }
  .node-list > p { padding: 12px; color: var(--text-subtle); font-size: 10px; line-height: 1.6; }
  .node-editor { min-width: 0; overflow: auto; padding: 12px 14px 20px; }
  .node-toolbar { display: grid; gap: 8px; margin-bottom: 13px; }
  .node-toolbar > div { min-width: 0; }
  .node-toolbar code { display: block; max-width: 100%; margin-top: 3px; overflow: hidden; text-overflow: ellipsis; color: var(--text-subtle); font-size: 10px; }
  .node-toolbar > div:last-child { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 4px; }
  .node-toolbar > div:last-child button { min-width: 0; padding: 0 3px; }
  .subheading { display: flex; align-items: center; justify-content: space-between; margin-bottom: 9px; }
  .subheading strong { font-size: 11px; }
  .subheading > span { color: var(--text-subtle); font-size: 10px; font-weight: 400; }
  .choice-card { margin-bottom: 10px; padding: 10px; border: 1px solid var(--line); border-radius: 9px; background: #15161e; }
  .choice-card label { margin-bottom: 8px; }
  .choice-title { display: flex; align-items: center; justify-content: space-between; margin-bottom: 7px; color: var(--text-subtle); font-size: 10px; letter-spacing: .12em; }
  .choice-title button, .effect-row > button { border: 0; color: #b97f7f; background: transparent; cursor: pointer; }
  label.check { display: flex; align-items: center; gap: 6px; color: #858896; font-weight: 400; }
  label.check input { width: 18px; height: 18px; margin: 0; }
  .effect-row input, .effect-row select { margin: 0; }
  .effects { margin-top: 8px; color: #898c99; }
  .effect-row { display: grid; grid-template-columns: 1.25fr .72fr 1fr 36px; gap: 5px; margin-bottom: 6px; }
  .branch-targets { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; margin-top: 11px; }
  .hint { color: var(--text-subtle); font-size: 10px; }
  .blank { height: 100%; display: grid; place-items: center; align-content: center; text-align: center; }
  .blank > span { width: 42px; height: 42px; display: grid; place-items: center; margin-bottom: 11px; border-radius: 12px; color: #a99cff; background: rgba(124,106,226,.13); }
  .blank strong { font-size: 12px; }
  .blank p { max-width: 260px; margin: 6px 0 12px; color: var(--text-subtle); font-size: 11px; line-height: 1.6; }
</style>
