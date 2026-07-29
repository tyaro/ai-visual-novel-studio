<script lang="ts">
  import {
    ASSET_FILTER_OPTIONS,
    ASSET_IMPORT_OPTIONS,
    assetIcon,
    assetMetadata,
    filterAssets,
    type AssetFilterType,
  } from "../assets/asset-library";
  import { findAssetReferences } from "../domain/asset-references";
  import type { Asset, AssetType, Project } from "../domain/types";
  import type { StudioCapabilities } from "../project/capabilities";

  export let project: Project;
  export let thumbnails: Record<string, string>;
  export let capabilities: StudioCapabilities;
  export let busy: boolean;
  export let collapsed: boolean;
  export let onimport: (type: AssetType) => Promise<boolean>;
  export let onrename: (asset: Asset, name: string) => boolean;
  export let onunregister: (asset: Asset) => void;

  let selectedAssetType: AssetFilterType = "all";
  let importType: AssetType = "background";
  let assetNameDrafts: Record<string, string> = {};
  let draftProjectId = project.id;

  $: filteredAssets = filterAssets(project.assets, selectedAssetType);
  $: if (project.id !== draftProjectId) {
    draftProjectId = project.id;
    assetNameDrafts = {};
  }

  function setAssetNameDraft(assetId: string, name: string): void {
    assetNameDrafts = { ...assetNameDrafts, [assetId]: name };
  }

  function clearAssetNameDraft(assetId: string): void {
    if (!(assetId in assetNameDrafts)) return;
    const nextDrafts = { ...assetNameDrafts };
    delete nextDrafts[assetId];
    assetNameDrafts = nextDrafts;
  }

  function applyAssetName(asset: Asset): void {
    const name = assetNameDrafts[asset.id] ?? asset.name;
    if (onrename(asset, name)) clearAssetNameDraft(asset.id);
  }

  async function importSelectedAssets(): Promise<void> {
    if (await onimport(importType)) selectedAssetType = importType;
  }
</script>

<section
  id="assets-library"
  class="assets-panel"
  class:collapsed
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
      {#each ASSET_FILTER_OPTIONS as type}
        <button
          class:active={selectedAssetType === type.id}
          type="button"
          aria-pressed={selectedAssetType === type.id}
          onclick={() => (selectedAssetType = type.id)}
        >{type.label}</button>
      {/each}
    </nav>
    <div class="import-controls">
      {#if !capabilities.assetImportAvailable}
        <span
          class="desktop-only-note"
          title="OSファイルからのAsset Importはデスクトップ版で利用できます"
        >Desktop</span>
      {/if}
      <select bind:value={importType} aria-label="取り込むアセット種別" disabled={busy}>
        {#each ASSET_IMPORT_OPTIONS as type}
          <option value={type.id}>{type.label}</option>
        {/each}
      </select>
      <button
        class="button import-button"
        type="button"
        onclick={() => void importSelectedAssets()}
        disabled={busy}
        title={capabilities.assetImportAvailable
          ? "OSファイルからAssetを取り込む"
          : "Asset Importはデスクトップ版で利用できます"}
      >
        {busy ? "取込中…" : "＋ Import"}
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
            <span>{assetIcon(asset.type)}</span>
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
                onclick={() => applyAssetName(asset)}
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
              onclick={() => onunregister(asset)}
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
      onclick={() => void importSelectedAssets()}
      title={capabilities.assetImportAvailable
        ? "Assetを追加"
        : "Asset Importはデスクトップ版で利用できます"}
    ><span>＋</span>アセットを追加{#if !capabilities.assetImportAvailable}<small>Desktop</small>{/if}</button>
  </div>
</section>
