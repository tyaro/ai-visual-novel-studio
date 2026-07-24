<script lang="ts">
  import type { BuildReceipt } from "../project/types";

  export let visible: boolean;
  export let title: string;
  export let outputParent: string;
  export let busy: boolean;
  export let error: string;
  export let result: BuildReceipt | null;
  export let onclose: () => void;
  export let onchoose: () => void;
  export let onbuild: () => void;

  function formatBytes(value: number): string {
    if (value < 1024 * 1024) return `${Math.max(1, Math.round(value / 1024))} KB`;
    return `${(value / 1024 / 1024).toFixed(1)} MB`;
  }
</script>

{#if visible}
  <div class="modal-backdrop" role="presentation">
    <div class="project-modal build-modal" role="dialog" aria-modal="true" aria-labelledby="build-title">
      <div class:complete={Boolean(result)} class="modal-icon">{result ? "✓" : "▶"}</div>
      <p class="build-kicker">WINDOWS DISTRIBUTION</p>
      <h2 id="build-title">{result ? "作品フォルダを生成しました" : "Windows向けにBuild"}</h2>
      {#if result}
        <p class="modal-description">
          `Game.exe`と作品データをひとつのポータブルフォルダへまとめました。
        </p>
        <div class="build-result">
          <span>OUTPUT</span>
          <strong>{result.outputPath}</strong>
          <div>
            <p><b>{result.sceneCount}</b> Scenes</p>
            <p><b>{result.assetCount}</b> Assets</p>
            <p><b>{formatBytes(result.executableBytes)}</b> Runtime</p>
          </div>
        </div>
      {:else}
        <p class="modal-description">
          保存済みの「{title}」を検証し、`Game.exe`、Project、登録アセットを配布用フォルダへ収集します。
        </p>
        <label class="field-label" for="build-output">出力先親フォルダ</label>
        <div class="path-field">
          <input
            id="build-output"
            class="text-field"
            value={outputParent}
            readonly
            placeholder="フォルダを選択してください"
          />
          <button type="button" onclick={onchoose} disabled={busy}>選択</button>
        </div>
        <p class="folder-preview">
          同名の成果物は上書きせず、<span>{title}-Windows</span>の連番フォルダを作成します。
        </p>

        <ul class="build-checks">
          <li><span>✓</span>Project JSONの整合性を検証</li>
          <li><span>✓</span>登録済みアセットの存在とパスを検証</li>
          <li><span>✓</span>不完全な成果物を残さず確定</li>
        </ul>
      {/if}

      {#if busy}
        <div class="build-progress"><i></i><span>保存・検証・パッケージ生成中…</span></div>
      {/if}
      {#if error}<p class="form-error">{error}</p>{/if}

      <div class="modal-actions">
        <button class="button ghost" type="button" onclick={onclose} disabled={busy}>
          {result ? "閉じる" : "キャンセル"}
        </button>
        {#if !result}
          <button class="button primary" type="button" onclick={onbuild} disabled={busy || !outputParent}>
            {busy ? "Building…" : "Build Game.exe"}
          </button>
        {/if}
      </div>
    </div>
  </div>
{/if}

<style>
  .build-modal { width: min(560px, 100%); }
  .modal-icon.complete { color: #b9eccf; background: rgba(78, 185, 129, .14); }
  .build-kicker { margin: 0 0 6px; color: #8176c3; font-size: 7px; font-weight: 700; letter-spacing: .18em; }
  .build-checks { display: grid; gap: 8px; margin: 21px 0 0; padding: 0; list-style: none; }
  .build-checks li { display: flex; gap: 9px; color: #9699a7; font-size: 9px; }
  .build-checks span { color: #80d3a7; }
  .build-progress { display: flex; align-items: center; gap: 10px; margin-top: 18px; padding: 11px 13px; border-radius: 8px; color: #b7b1db; background: rgba(125, 105, 225, .1); font-size: 9px; }
  .build-progress i { width: 9px; height: 9px; border: 1px solid rgba(184, 172, 255, .3); border-top-color: #b8acff; border-radius: 50%; animation: spin .8s linear infinite; }
  .build-result { padding: 15px; border: 1px solid rgba(94, 199, 145, .18); border-radius: 10px; background: rgba(37, 76, 58, .13); }
  .build-result > span { color: #6f9a83; font-size: 7px; font-weight: 700; letter-spacing: .16em; }
  .build-result > strong { display: block; margin: 6px 0 14px; color: #c8ddd2; font-size: 10px; font-weight: 500; overflow-wrap: anywhere; }
  .build-result > div { display: grid; grid-template-columns: repeat(3, 1fr); gap: 7px; }
  .build-result p { display: grid; gap: 2px; margin: 0; color: #727f78; font-size: 7px; }
  .build-result b { color: #d4dfd9; font-size: 12px; }
  @keyframes spin { to { transform: rotate(360deg); } }
</style>
