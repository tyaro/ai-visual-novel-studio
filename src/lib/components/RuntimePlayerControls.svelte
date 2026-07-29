<script lang="ts">
  import { onDestroy } from "svelte";
  import type { PlayerSettings } from "../runtime/player-settings";

  export let settings: PlayerSettings;
  export let fullscreenActive: boolean;
  export let autoActive: boolean;
  export let skipActive: boolean;
  export let panelOpen: boolean;
  export let disabled: boolean;
  export let variant: "game" | "preview" = "game";
  export let ontoggleauto: () => void;
  export let ontoggleskip: () => void;
  export let onupdate: (settings: PlayerSettings) => void;
  export let ontogglefullscreen: () => void | Promise<void>;
  export let onpanelchange: (open: boolean) => void;

  onDestroy(() => {
    if (panelOpen) onpanelchange(false);
  });

  function toggleSettings(): void {
    onpanelchange(!panelOpen);
  }

  function handleKeydown(event: KeyboardEvent): void {
    if (!panelOpen) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopImmediatePropagation();
      toggleSettings();
      return;
    }
    if (event.ctrlKey || event.metaKey) {
      event.stopImmediatePropagation();
    }
  }

  function updateVolume(
    key: "bgmVolume" | "voiceVolume" | "seVolume",
    event: Event,
  ): void {
    const value = Number((event.currentTarget as HTMLInputElement).value);
    onupdate({ ...settings, [key]: value });
  }

  function updateAutoDelay(event: Event): void {
    const autoDelayMs = Number(
      (event.currentTarget as HTMLInputElement).value,
    );
    onupdate({ ...settings, autoDelayMs });
  }

  function updateSkipUnread(event: Event): void {
    const skipUnread = (event.currentTarget as HTMLInputElement).checked;
    onupdate({ ...settings, skipUnread });
  }

  function percent(value: number): string {
    return `${Math.round(value * 100)}%`;
  }
</script>

<svelte:window onkeydowncapture={handleKeydown} />

<div class:game={variant === "game"} class:preview={variant === "preview"} class="player-controls">
  <button
    class:active={autoActive}
    type="button"
    onclick={ontoggleauto}
    {disabled}
    aria-pressed={autoActive}
  >
    <strong>Auto</strong>
    <span>{autoActive ? "ON" : "OFF"}</span>
  </button>
  <button
    class:active={skipActive}
    type="button"
    onclick={ontoggleskip}
    {disabled}
    aria-pressed={skipActive}
  >
    <strong>Skip</strong>
    <span>{skipActive ? "ON" : settings.skipUnread ? "ALL" : "READ"}</span>
  </button>
  <button
    class:active={panelOpen}
    type="button"
    onclick={toggleSettings}
    aria-expanded={panelOpen}
  >
    <strong>Settings</strong>
    <span>⚙</span>
  </button>

  {#if panelOpen}
    <div class="player-settings-panel" role="dialog" aria-label="Player Settings">
      <header>
        <div>
          <span>PLAYER SETTINGS</span>
          <strong>再生環境</strong>
        </div>
        <button type="button" onclick={toggleSettings} aria-label="Player Settingsを閉じる">×</button>
      </header>

      <label>
        <span><strong>BGM</strong><output>{percent(settings.bgmVolume)}</output></span>
        <input
          type="range"
          min="0"
          max="1"
          step="0.05"
          value={settings.bgmVolume}
          oninput={(event) => updateVolume("bgmVolume", event)}
        />
      </label>
      <label>
        <span><strong>Voice</strong><output>{percent(settings.voiceVolume)}</output></span>
        <input
          type="range"
          min="0"
          max="1"
          step="0.05"
          value={settings.voiceVolume}
          oninput={(event) => updateVolume("voiceVolume", event)}
        />
      </label>
      <label>
        <span><strong>SE</strong><output>{percent(settings.seVolume)}</output></span>
        <input
          type="range"
          min="0"
          max="1"
          step="0.05"
          value={settings.seVolume}
          oninput={(event) => updateVolume("seVolume", event)}
        />
      </label>
      <label>
        <span><strong>Auto wait</strong><output>{(settings.autoDelayMs / 1_000).toFixed(1)}s</output></span>
        <input
          type="range"
          min="500"
          max="5000"
          step="100"
          value={settings.autoDelayMs}
          oninput={updateAutoDelay}
        />
      </label>

      <label class="check-setting">
        <span>
          <strong>未読Skip</strong>
          <small>ONのときだけ未読本文も進めます。</small>
        </span>
        <input
          type="checkbox"
          checked={settings.skipUnread}
          onchange={updateSkipUnread}
        />
      </label>

      <button class="fullscreen-button" type="button" onclick={() => void ontogglefullscreen()}>
        <span>{fullscreenActive ? "通常表示へ戻す" : "全画面にする"}</span>
        <strong>{fullscreenActive ? "RESTORE" : "FULLSCREEN"}</strong>
      </button>
      <p>この設定はProjectやRuntime Saveへ含めず、端末側へ保存します。</p>
    </div>
  {/if}
</div>

<style>
  .player-controls { position: relative; z-index: 14; display: flex; align-items: center; gap: 5px; }
  .player-controls.game { position: absolute; top: 66px; right: 24px; }
  .player-controls > button { min-width: 62px; min-height: 36px; display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 5px; padding: 0 9px; border: 1px solid var(--line); border-radius: 8px; color: var(--text-secondary); background: rgba(16,14,23,.56); backdrop-filter: blur(8px); cursor: pointer; }
  .player-controls.preview > button { min-width: 58px; min-height: 36px; padding: 0 8px; border-color: var(--line); color: #b5addf; background: #171820; backdrop-filter: none; }
  .player-controls > button strong { font-size: 11px; }
  .player-controls > button span { color: var(--text-subtle); font-size: 10px; letter-spacing: .06em; }
  .player-controls > button.active { color: #e6e0ff; border-color: rgba(132,112,239,.48); background: rgba(107,87,218,.24); }
  .player-controls > button.active span { color: #b9acf5; }
  .player-controls > button:disabled { opacity: .42; cursor: not-allowed; }
  .player-settings-panel { position: absolute; z-index: 2; top: calc(100% + 8px); right: 0; width: 280px; display: grid; gap: 12px; padding: 14px; border: 1px solid rgba(255,255,255,.13); border-radius: 12px; color: #d7d4df; background: rgba(22,21,30,.98); box-shadow: 0 20px 55px rgba(0,0,0,.42); backdrop-filter: blur(15px); }
  .preview .player-settings-panel { top: auto; bottom: calc(100% + 8px); }
  .player-settings-panel header { display: flex; align-items: center; justify-content: space-between; padding-bottom: 8px; border-bottom: 1px solid rgba(255,255,255,.08); }
  .player-settings-panel header div { display: grid; gap: 3px; }
  .player-settings-panel header span { color: #8178b0; font-size: 10px; font-weight: 700; letter-spacing: .18em; }
  .player-settings-panel header strong { font-size: 11px; }
  .player-settings-panel header button { width: 36px; height: 36px; border: 1px solid var(--line); border-radius: 50%; color: var(--text-muted); background: transparent; cursor: pointer; }
  .player-settings-panel > label { display: grid; gap: 5px; }
  .player-settings-panel label > span { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
  .player-settings-panel label strong { font-size: 11px; }
  .player-settings-panel output { color: #9d93d2; font-size: 10px; }
  .player-settings-panel input[type="range"] { width: 100%; accent-color: #7c6ae2; }
  .player-settings-panel .check-setting { grid-template-columns: 1fr auto; align-items: center; padding: 9px 10px; border-radius: 8px; background: rgba(255,255,255,.035); }
  .check-setting > span { display: grid !important; justify-content: initial !important; gap: 3px; }
  .check-setting small { color: var(--text-muted); font-size: 10px; line-height: 1.45; }
  .check-setting input { width: 18px; height: 18px; accent-color: #7c6ae2; }
  .fullscreen-button { min-height: 36px; display: flex; align-items: center; justify-content: space-between; padding: 0 11px; border: 1px solid rgba(124,106,226,.35); border-radius: 8px; color: #d8d3f5; background: rgba(124,106,226,.12); cursor: pointer; }
  .fullscreen-button span { font-size: 11px; }
  .fullscreen-button strong { color: #8177b8; font-size: 10px; letter-spacing: .12em; }
  .player-settings-panel > p { margin: -3px 0 0; color: var(--text-muted); font-size: 10px; line-height: 1.55; }
  @media (max-width: 720px) {
    .player-controls.game { top: 58px; right: 12px; }
  }
</style>
