<script lang="ts">
  import { modalFocus } from "../accessibility/modal-focus";
  import type { AiProviderConfig } from "../ai/types";

  export let visible: boolean;
  export let native: boolean;
  export let config: AiProviderConfig;
  export let credentialRegistered: boolean;
  export let busy: boolean;
  export let error: string;
  export let onclose: () => void;
  export let onconfigchange: (config: AiProviderConfig) => void;
  export let onsavecredential: (apiKey: string) => void;
  export let ondeletecredential: () => void;

  let apiKey = "";

  function changeProvider(type: "openai" | "ollama"): void {
    onconfigchange(
      type === "openai"
        ? { type: "openai", model: "gpt-5.6-sol" }
        : { type: "ollama", model: "gpt-oss", endpoint: "http://localhost:11434" },
    );
  }

  function updateModel(model: string): void {
    onconfigchange({ ...config, model });
  }

  function updateEndpoint(endpoint: string): void {
    if (config.type === "ollama") onconfigchange({ ...config, endpoint });
  }

  function saveCredential(): void {
    const value = apiKey.trim();
    if (!value) return;
    onsavecredential(value);
    apiKey = "";
  }

  function handleBackdrop(event: MouseEvent): void {
    if (event.target === event.currentTarget && !busy) onclose();
  }
</script>

{#if visible}
  <div class="modal-backdrop" role="presentation" onclick={handleBackdrop}>
    <div
      class="project-modal ai-settings-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-settings-title"
      use:modalFocus={{ onEscape: () => !busy && onclose() }}
    >
      <div class="modal-icon" aria-hidden="true">✦</div>
      <h2 id="ai-settings-title">AI Provider設定</h2>
      <p class="modal-description">
        Projectの変更案を生成するProviderを選びます。変更は確認するまでProjectへ適用されません。
      </p>

      {#if !native}
        <div class="browser-demo-note">
          <strong>ブラウザーデモ</strong>
          <span>APIへ接続せず、決定的なデモ提案で確認フローを試します。</span>
        </div>
      {/if}

      <label class="field-label" for="ai-provider">Provider</label>
      <select
        id="ai-provider"
        class="text-field"
        data-modal-initial-focus
        value={config.type}
        onchange={(event) => changeProvider(event.currentTarget.value as "openai" | "ollama")}
      >
        <option value="openai">OpenAI</option>
        <option value="ollama">Ollama (local)</option>
      </select>

      <label class="field-label" for="ai-model">モデル</label>
      <input
        id="ai-model"
        class="text-field"
        value={config.model}
        maxlength="128"
        oninput={(event) => updateModel(event.currentTarget.value)}
      />

      {#if config.type === "ollama"}
        <label class="field-label" for="ollama-endpoint">Ollama endpoint</label>
        <input
          id="ollama-endpoint"
          class="text-field"
          value={config.endpoint}
          oninput={(event) => updateEndpoint(event.currentTarget.value)}
          placeholder="http://localhost:11434"
        />
        <p class="settings-help">セキュリティのためlocalhostまたはloopback IPだけを利用できます。</p>
      {:else}
        <div class="credential-section">
          <div class="credential-status">
            <span class:registered={credentialRegistered}></span>
            <strong>{credentialRegistered ? "APIキー登録済み" : "APIキー未登録"}</strong>
            <small>Windows資格情報マネージャーへ保存</small>
          </div>
          {#if native}
            <label class="field-label" for="openai-key">OpenAI APIキー</label>
            <div class="credential-input">
              <input
                id="openai-key"
                class="text-field"
                type="password"
                bind:value={apiKey}
                autocomplete="off"
                placeholder={credentialRegistered ? "新しいキーで置き換える" : "sk-…"}
                disabled={busy}
              />
              <button class="button" type="button" onclick={saveCredential} disabled={busy || !apiKey.trim()}>
                保存
              </button>
            </div>
            {#if credentialRegistered}
              <button class="delete-credential" type="button" onclick={ondeletecredential} disabled={busy}>
                登録済みキーを削除
              </button>
            {/if}
          {/if}
        </div>
      {/if}

      {#if error}<p class="form-error" role="alert">{error}</p>{/if}

      <div class="modal-actions">
        <button class="button primary" type="button" onclick={onclose} disabled={busy}>完了</button>
      </div>
    </div>
  </div>
{/if}
