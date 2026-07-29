<script lang="ts">
  import { analyzeBranching } from "../domain/branch-analysis";
  import type { SceneTransitionKind } from "../domain/story-graph";
  import type { Project } from "../domain/types";

  export let project: Project;
  export let onopenscene: (sceneId: string) => void;

  let activeTab: "map" | "endings" = "map";

  $: analysis = analyzeBranching(project);
  $: cycleSceneIds = new Set(
    analysis.cycles.flatMap((cycle) => cycle.sceneIds),
  );
  $: reachableEndings = analysis.endings.filter(
    (ending) => ending.reachable,
  ).length;

  function sceneTitle(sceneId: string): string {
    return (
      project.story.scenes.find((scene) => scene.id === sceneId)?.title ??
      `不明なScene (${sceneId})`
    );
  }

  function edgeKindLabel(kind: SceneTransitionKind): string {
    return {
      choice: "CHOICE",
      jump: "JUMP",
      "branch-true": "TRUE",
      "branch-false": "FALSE",
    }[kind];
  }
</script>

<section class="branch-explorer" aria-label="分岐分析">
  <header>
    <div>
      <p>BRANCH QUALITY</p>
      <h2>分岐マップ</h2>
      <span>Runtimeと同じ遷移規則でSceneとEndingを確認します。</span>
    </div>
    <div class="branch-stats" aria-label="分岐概要">
      <strong>{analysis.scenes.length}<small>SCENES</small></strong>
      <strong>{analysis.transitions.length}<small>ROUTES</small></strong>
      <strong>{reachableEndings}<small>ENDINGS</small></strong>
      <strong class:attention={analysis.cycles.length > 0}
        >{analysis.cycles.length}<small>CYCLES</small></strong
      >
    </div>
  </header>

  <div class="branch-tabs" role="tablist" aria-label="分岐分析の表示">
    <button
      class:active={activeTab === "map"}
      type="button"
      role="tab"
      aria-selected={activeTab === "map"}
      onclick={() => (activeTab = "map")}
    >Sceneマップ</button>
    <button
      class:active={activeTab === "endings"}
      type="button"
      role="tab"
      aria-selected={activeTab === "endings"}
      onclick={() => (activeTab = "endings")}
    >Ending一覧 ({analysis.endings.length})</button>
  </div>

  {#if analysis.pathLimitReached}
    <div class="analysis-alert error">
      <strong>探索上限に到達しました</strong>
      <span>
        開始Sceneからの経路探索を{analysis.exploredSceneCount}
        Sceneで打ち切りました。未探索Sceneの到達可否は確定していません。
      </span>
    </div>
  {/if}

  {#if analysis.cycles.length > 0}
    <div class="analysis-alert">
      <strong>循環経路 {analysis.cycles.length}件</strong>
      <span>
        {analysis.cycles
          .map((cycle) =>
            cycle.sceneIds.map((sceneId) => sceneTitle(sceneId)).join(" → "),
          )
          .join(" ／ ")}
      </span>
    </div>
  {/if}

  <div class="branch-content">
    {#if activeTab === "map"}
      <div class="scene-map">
        {#each analysis.scenes as scene, index (scene.sceneId)}
          <article
            class:unreachable={!scene.reachable}
            class:cycle={cycleSceneIds.has(scene.sceneId)}
            class:ending={scene.ending !== null}
          >
            <div class="scene-card-heading">
              <span class="scene-index">{String(index + 1).padStart(2, "0")}</span>
              <button type="button" onclick={() => onopenscene(scene.sceneId)}>
                <strong>{scene.title}</strong>
                <small>{scene.sceneId}</small>
              </button>
            </div>
            <div class="scene-badges">
              {#if scene.isStart}<span class="start">START</span>{/if}
              {#if !scene.reachable}
                <span>{analysis.pathLimitReached ? "NOT EXPLORED" : "UNREACHABLE"}</span>
              {/if}
              {#if scene.ending}
                <span class="end">{scene.ending.implicit ? "IMPLICIT END" : "ENDING"}</span>
              {/if}
              {#if cycleSceneIds.has(scene.sceneId)}<span class="loop">CYCLE</span>{/if}
            </div>

            {#if scene.ending}
              <div class="ending-node">
                <span>◆</span>
                <strong>
                  {scene.ending.implicit
                    ? "暗黙の終了"
                    : scene.ending.endingName || "名称未設定"}
                </strong>
              </div>
            {:else if scene.transitions.length > 0}
              <div class="route-list">
                {#each scene.transitions as transition}
                  <button
                    class={`route ${transition.kind}`}
                    type="button"
                    onclick={() => onopenscene(transition.targetSceneId)}
                  >
                    <span>{edgeKindLabel(transition.kind)}</span>
                    <strong>{transition.label}</strong>
                    <i>→</i>
                    <em>{sceneTitle(transition.targetSceneId)}</em>
                  </button>
                {/each}
              </div>
            {:else}
              <p class="stalled">遷移先も終了地点もありません。</p>
            {/if}
          </article>
        {:else}
          <div class="empty-analysis">
            <span>◇</span>
            <strong>Sceneがありません</strong>
            <p>Story EditorからSceneを追加してください。</p>
          </div>
        {/each}
      </div>
    {:else}
      <div class="ending-list">
        {#each analysis.endings as ending, index (ending.sceneId + ":" + (ending.nodeId ?? "implicit"))}
          <article class:unreachable={!ending.reachable}>
            <div class="ending-rank">{String(index + 1).padStart(2, "0")}</div>
            <div class="ending-details">
              <div>
                <span>{ending.implicit ? "IMPLICIT ENDING" : "ENDING"}</span>
                <strong>{ending.implicit ? "暗黙の終了" : ending.endingName || "名称未設定"}</strong>
              </div>
              <button type="button" onclick={() => onopenscene(ending.sceneId)}>
                {ending.sceneTitle}
              </button>
              {#if ending.reachable}
                <div class="path" aria-label="代表経路">
                  {#each ending.representativePath as sceneId, pathIndex}
                    {#if pathIndex > 0}<span>→</span>{/if}
                    <button type="button" onclick={() => onopenscene(sceneId)}>
                      {sceneTitle(sceneId)}
                    </button>
                  {/each}
                </div>
              {:else}
                <p>
                  {analysis.pathLimitReached
                    ? "探索上限のため到達可否を確認できません。"
                    : "開始Sceneから到達できません。"}
                </p>
              {/if}
            </div>
            <span class:reachable={ending.reachable} class="reachability">
              {ending.reachable
                ? "到達可能"
                : analysis.pathLimitReached
                  ? "未確認"
                  : "未到達"}
            </span>
          </article>
        {:else}
          <div class="empty-analysis">
            <span>◆</span>
            <strong>Endingがありません</strong>
            <p>End Nodeを追加するか、終端まで進めるSceneを作成してください。</p>
          </div>
        {/each}
      </div>
    {/if}
  </div>
</section>

<style>
  .branch-explorer { height: 100%; min-height: 0; display: grid; grid-template-rows: auto auto auto auto 1fr; background: #12131b; }
  header { min-height: 86px; display: flex; align-items: center; justify-content: space-between; gap: 14px; padding: 16px 18px; border-bottom: 1px solid var(--line); background: #171821; }
  header p { margin: 0 0 4px; color: #8175ca; font-size: 10px; font-weight: 700; letter-spacing: .17em; }
  header h2 { margin: 0; font-size: 15px; }
  header > div:first-child > span { display: block; margin-top: 5px; color: var(--text-subtle); font-size: 10px; }
  .branch-stats { display: grid; grid-template-columns: repeat(4, minmax(42px, 1fr)); gap: 4px; }
  .branch-stats strong { min-width: 42px; display: grid; gap: 2px; padding: 8px 5px; border: 1px solid var(--line); border-radius: 8px; color: #d8d6e7; text-align: center; font-size: 12px; background: rgba(255,255,255,.025); }
  .branch-stats strong.attention { color: #e2b887; border-color: rgba(215,148,69,.25); background: rgba(215,148,69,.07); }
  .branch-stats small { color: var(--text-subtle); font-size: 10px; font-weight: 700; letter-spacing: .08em; }
  .branch-tabs { display: grid; grid-template-columns: 1fr 1fr; gap: 5px; padding: 8px 12px; border-bottom: 1px solid var(--line); }
  .branch-tabs button { min-height: 36px; border: 1px solid transparent; border-radius: 7px; color: var(--text-subtle); background: transparent; cursor: pointer; font-size: 11px; }
  .branch-tabs button.active { color: #d8d2fa; border-color: rgba(124,106,226,.22); background: rgba(124,106,226,.12); }
  .analysis-alert { display: grid; gap: 3px; margin: 8px 12px 0; padding: 9px 10px; border: 1px solid rgba(215,148,69,.18); border-radius: 8px; color: #d8b27f; background: rgba(215,148,69,.07); }
  .analysis-alert.error { color: #df9c9c; border-color: rgba(205,75,81,.2); background: rgba(205,75,81,.07); }
  .analysis-alert strong { font-size: 10px; }
  .analysis-alert span { color: #8d8279; font-size: 10px; line-height: 1.5; }
  .branch-content { min-height: 0; overflow: auto; padding: 12px; }
  .scene-map, .ending-list { display: grid; gap: 8px; }
  .scene-map > article { padding: 11px; border: 1px solid var(--line); border-left: 3px solid #7468bd; border-radius: 9px; background: #181922; }
  .scene-map > article.unreachable { opacity: .62; border-left-color: #555866; }
  .scene-map > article.cycle { border-left-color: #cf945d; }
  .scene-map > article.ending { border-left-color: #62b78a; }
  .scene-card-heading { min-width: 0; display: grid; grid-template-columns: 24px 1fr; align-items: center; gap: 8px; }
  .scene-index { width: 24px; height: 24px; display: grid; place-items: center; border-radius: 7px; color: #8a80ca; background: rgba(124,106,226,.12); font-size: 10px; }
  .scene-card-heading button { min-width: 0; padding: 0; border: 0; text-align: left; background: transparent; cursor: pointer; }
  .scene-card-heading strong, .scene-card-heading small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .scene-card-heading strong { color: #d5d5df; font-size: 10px; }
  .scene-card-heading small { margin-top: 2px; color: var(--text-subtle); font-size: 10px; }
  .scene-badges { display: flex; flex-wrap: wrap; gap: 4px; margin: 8px 0; }
  .scene-badges span { padding: 3px 5px; border-radius: 4px; color: var(--text-subtle); background: rgba(255,255,255,.045); font-size: 10px; font-weight: 700; }
  .scene-badges .start { color: #b6adf0; background: rgba(124,106,226,.14); }
  .scene-badges .end { color: #91d2ae; background: rgba(75,171,119,.12); }
  .scene-badges .loop { color: #dfad79; background: rgba(205,132,61,.12); }
  .route-list { display: grid; gap: 5px; }
  .route { min-width: 0; display: grid; grid-template-columns: 40px minmax(40px,.7fr) 12px minmax(70px,1fr); align-items: center; gap: 5px; padding: 7px; border: 1px solid rgba(255,255,255,.05); border-radius: 7px; text-align: left; background: #12131a; cursor: pointer; }
  .route span { color: #8d81d0; font-size: 10px; font-weight: 700; }
  .route strong, .route em { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 10px; font-style: normal; }
  .route strong { color: #a8a9b5; }
  .route i { color: var(--text-subtle); text-align: center; font-style: normal; }
  .route em { color: #d3d1df; }
  .route.branch-true span { color: #75c49a; }
  .route.branch-false span { color: #d29696; }
  .route.jump span { color: #d1aa73; }
  .ending-node { display: flex; align-items: center; gap: 7px; padding: 8px; border-radius: 7px; color: #8ed1aa; background: rgba(66,153,105,.08); }
  .ending-node span { font-size: 10px; }
  .ending-node strong { font-size: 10px; }
  .stalled { margin: 8px 0 0; color: #8e7474; font-size: 10px; }
  .ending-list > article { display: grid; grid-template-columns: 28px 1fr auto; gap: 9px; padding: 11px; border: 1px solid var(--line); border-radius: 9px; background: #181922; }
  .ending-list > article.unreachable { opacity: .68; }
  .ending-rank { width: 28px; height: 28px; display: grid; place-items: center; border-radius: 8px; color: #86cda6; background: rgba(70,165,113,.1); font-size: 10px; }
  .ending-details { min-width: 0; }
  .ending-details > div:first-child span { display: block; color: #619a79; font-size: 10px; font-weight: 700; letter-spacing: .1em; }
  .ending-details > div:first-child strong { display: block; margin-top: 3px; color: #d8dedb; font-size: 10px; }
  .ending-details > button { margin-top: 5px; padding: 0; border: 0; color: #8d8f9d; background: transparent; cursor: pointer; font-size: 10px; }
  .path { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; margin-top: 8px; }
  .path button { padding: 3px 5px; border: 1px solid rgba(124,106,226,.14); border-radius: 5px; color: #aaa3d4; background: rgba(124,106,226,.06); cursor: pointer; font-size: 10px; }
  .path span { color: var(--text-subtle); font-size: 10px; }
  .ending-details p { margin: 7px 0 0; color: #a17777; font-size: 10px; }
  .reachability { align-self: start; padding: 4px 6px; border-radius: 99px; color: #a47b7b; background: rgba(180,75,75,.08); font-size: 10px; }
  .reachability.reachable { color: #83c9a3; background: rgba(65,162,108,.1); }
  .empty-analysis { min-height: 180px; display: grid; place-items: center; align-content: center; color: var(--text-subtle); text-align: center; }
  .empty-analysis > span { font-size: 20px; color: #6e668f; }
  .empty-analysis strong { margin-top: 8px; color: #aaacb6; font-size: 10px; }
  .empty-analysis p { margin: 5px 0 0; font-size: 10px; }
  @media (max-width: 520px) {
    header { align-items: flex-start; flex-direction: column; }
    .branch-stats { width: 100%; }
  }
</style>
