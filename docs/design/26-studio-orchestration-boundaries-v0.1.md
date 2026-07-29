# Studio orchestration境界設計 v0.1

## 1. 目的

`StudioApp.svelte`を、Project session、Editor、AI、Runtime、Asset Libraryの全詳細を一つで抱えるComponentから、画面構成とProject変更のオーケストレーションを担うrootへ段階的に整理する。

分割中も次を不変とする。

- Project変更は既存`handleProjectCommand(s)`または明示的なProject transitionを経由する。
- UI ComponentはProject domain modelを直接変更しない。
- Editor draft guard、Undo／Redo、autosave、Runtime continuityを維持する。
- Project Schema、永続化形式、Gateway interfaceを変更しない。

## 2. 現状の責務

2026-07-29時点の`StudioApp`は約2,300行で、次を担当する。

1. Project session作成、読込、保存、autosave、復旧
2. Story Bible、AI会話、AI提案
3. 共通Undo／Redoとdraft transition
4. 制作mode、検索、modal状態
5. Build
6. Asset Import、参照表示、表示名draft、登録解除
7. 全Editor、Runtime、Asset Libraryの画面構成

一度に移動せず、利用者から独立して確認できる小Issueへ分ける。

## 3. 分割順

### M14D-1A Asset Library

最初にAsset Libraryの表示責務を分離する。

理由:

- Project／Runtime／AIの中心状態から独立した一時UI状態がまとまっている。
- Project変更callbackを少数に限定できる。
- M14C-2で追加したAsset折り畳み時のdraft保持を単独で回帰確認できる。

### 後続候補

1. Project sessionと保存・復旧
2. 共通Undo／Redoとdraft transition
3. AI会話、提案、fallback
4. 制作modeとmodal orchestration

後続候補はM14D-1A完了後に行数、依存、回帰リスクを再監査してIssue化する。

### M14D-1B Draft transition coordinator

M14D-1A後の再監査では、Project session分割がautosave、Story Bible、Chat履歴、Buildへ連鎖する一方、Draft Guardは次だけで自己完結していた。

- active guard
- pending transition
- resolution busy
- request
- Apply and continue
- Discard and continue
- Stay

これを`lib/editor/draft-transition-coordinator.ts`へSvelte readable storeとして分離する。

### M14D-1C Studio Toolbar

M14D-1B後の`StudioApp`には、Project titleと保存状態、検索、Undo／Redo、Project作成／読込／保存、Buildを表示する上部ツールバーが残っている。この領域は多数の操作を入口として持つが、Projectや履歴を変更する必要はなく、親のcallbackを呼ぶ表示境界として分離できる。

Project sessionと保存・復旧の状態機械はautosave、Story Bible、Chat履歴、Buildへまたがるため、M14D-1Cでは移動しない。上部ツールバーの分離に限定し、保存とRuntime Previewの継続性を維持する。

### M14D-1D Studio Mode Tabs

M14D-1C後も`StudioApp`は制作モード7種の定義とtab markupを持つ。モード変更そのものはDraft Guard、Project検索、完成ナビゲーターからも呼ばれるため親のオーケストレーション責務として残し、tabの定義と表示だけをComponentへ分離する。

### M14D-1E AI制作アシスト

次の大きな責務分離は固定制作ガイド、AI相談、変更案、フォールバック、会話履歴、入力UIを対象とする。一括移動せず、状態、表示、履歴永続化、AI要求／提案lifecycleへ分ける。

詳細設計、段階的セーブポイント、停止条件は`docs/design/30-ai-assistant-orchestration-boundary-v0.1.md`を正本とする。Project sessionと保存・復旧はM14D-1Fとして別に扱い、M14D-1Eでは保存時のRuntime continuity実装を変更しない。

## 4. Asset Library Component境界

`AssetLibrary.svelte`は次を受け取る。

```ts
project: Project;
thumbnails: Record<string, string>;
capabilities: StudioCapabilities;
busy: boolean;
collapsed: boolean;
onimport(type: AssetType): Promise<boolean>;
onrename(asset: Asset, name: string): boolean;
onunregister(asset: Asset): void;
```

Componentが所有する一時UI状態:

- `selectedAssetType`
- `importType`
- `assetNameDrafts`

Componentが担当する表示:

- headingと登録件数
- Asset type filter
- Import種別とDesktop能力表示
- Asset card、参照数、thumbnail
- 表示名draftと反映button
- 登録解除button
- empty stateとAsset追加button

## 5. Project変更境界

`AssetLibrary`は禁止:

- `applyProjectCommand`のimport
- Project、Asset objectの直接変更
- Gatewayのimport
- notificationの直接管理

親`StudioApp`は既存経路を維持する。

### Import

1. Componentが選択中typeを`onimport(type)`へ渡す。
2. 親がsession、desktop能力を検証する。
3. 親がfile選択とGateway Importを実行する。
4. 親が各Assetへ`asset.upsert`を適用したProjectを共通transitionへ渡す。
5. 成功時だけ`true`を返し、Componentはfilterをimport typeへ切り替える。

### Rename

1. Componentはinputをlocal draftとして保持する。
2. `反映`でtrim済み候補を`onrename`へ渡す。
3. 親は空文字を拒否し、既存`handleProjectCommand`へ`asset.upsert`を渡す。
4. 成功時だけ`true`を返し、Componentはdraftを破棄する。

### Unregister

1. Componentは参照数を表示し、参照中buttonをdisabledにする。
2. 親も参照状態を再検証する。
3. 確認後に既存`handleProjectCommand`へ`entity.delete`を渡す。

UI側と親側の二重検証は、callbackの別経路利用やProject更新との競合に備えて維持する。

## 6. Pure presentation logic

次を`lib/assets/asset-library.ts`へ移す。

- filter option定義
- Import type option定義
- Asset typeによるfilter
- Asset icon
- metadata label

Projectを変更しない純粋関数とし、unit testで全type、寸法、media type、filterを確認する。

## 7. Session切替

Componentは`project.id`変更時に`assetNameDrafts`だけを破棄する。

既存挙動と同じく、Asset type filterとImport typeは同一アプリsession内で維持する。M14C-2の折り畳みはComponentをunmountしないため、同一Project内のdraftも維持する。

## 8. CSS

M14D-1Aではvisual regressionを避けるため、Asset Libraryの既存global CSS selectorを維持する。Component scoped CSSへの移動は見た目とbundleへの影響を別Issueで判断する。

## 9. 受け入れ条件

- Asset Library markupと一時UI状態が`StudioApp`から除かれる。
- `StudioApp`に残るAsset責務がImport、Project Command、notificationのオーケストレーションに限定される。
- RenameとUnregisterが既存`handleProjectCommand`を経由する。
- Importが既存Project transitionとUndo／Redo履歴を維持する。
- Asset type、Import type、表示名draftの利用者挙動が変わらない。
- 折り畳みと再表示で表示名draftが維持される。
- Project切替時に古い表示名draftが残らない。
- pure presentation logicへunit testがある。
- `pnpm check`、`pnpm test`、`pnpm build`が成功する。

## 10. Draft transition coordinator境界

Coordinator state:

```ts
interface DraftTransitionCoordinatorState {
  activeGuard: EditorDraftGuard | null;
  pending: {
    guard: EditorDraftGuard;
    proceed: DraftTransition;
  } | null;
  busy: boolean;
}
```

公開操作:

- `setGuard(guard)`
- `request(proceed)`
- `applyAndContinue()`
- `discardAndContinue()`
- `stay()`
- `clear()`

契約:

- dirtyでないguardはmodalを開かず即時に`proceed`する。
- dirty guardはpendingへ保存し、同時に2件目を受け付けない。
- Applyは`canApply`かつ`guard.apply()`成功時だけ続行する。
- Apply失敗時はpendingを維持し、busyだけ解除する。
- Discardは`guard.discard()`後に続行する。
- Stayはdraftへ触れずpendingだけを閉じる。
- proceed完了または失敗後にbusyを必ず解除する。
- Project session切替時の`clear`はactiveとpendingを破棄する。

`StudioApp`はCoordinatorを購読し、window close判定と`DraftGuardModal`表示へ状態を渡す。Editor Componentから受け取るguardの内容、Project Command、autosave処理は変更しない。

M14D-1B受け入れ条件:

- active／pending／busyの個別stateが`StudioApp`から除かれる。
- Apply／Discard／Stayの解決実装がCoordinatorへ移る。
- 既存のmode変更、Project置換、検索結果遷移、window closeが同じ`request`を使う。
- Apply、Apply失敗、Discard、Stay、重複request、proceed失敗へunit testがある。
- 実画面でdraft保持、Apply移動、Discard移動、Escape stayを確認できる。

## 11. Studio Toolbar境界

`StudioToolbar.svelte`は次を受け取る。

```ts
projectTitle: string;
projectRootPath: string | null;
capabilities: StudioCapabilities;
busyAction: StudioBusyAction;
autosaveState: StudioAutosaveState;
isDirty: boolean;
buildBusy: boolean;
undoLabel: string | null;
redoLabel: string | null;
onsearch(): void;
onundo(): void;
onredo(): void;
onnewproject(): void;
onopenproject(): void;
onsave(): void;
onbuild(): void;
```

Componentが担当する表示:

- 製品brand、Project title、Desktop／Browser Demo badge、Project path
- 保存状態labelとdirty／error表示
- Project横断検索button
- Undo／Redoの可否と操作対象label
- 新規、開く、保存、Buildの可否と能力説明

親`StudioApp`に残す責務:

- Draft Guardを通した画面遷移
- Project作成、読込、保存、BuildのGateway呼出し
- Undo／Redoの履歴適用
- Project、Story Bible、Runtime continuityの状態更新

保存状態labelは`lib/studio/studio-toolbar.ts`の純粋関数へ移し、保存中、自動保存中／待ち／完了／失敗、未保存、保存済み、サンプル表示をunit testで固定する。

M14D-1C受け入れ条件:

- 上部ツールバーmarkupと保存状態表示判定が`StudioApp`から除かれる。
- ComponentからProject、履歴、Gatewayを直接変更しない。
- 検索、Undo／Redo、新規、開く、保存、Buildが既存callbackを使う。
- Desktop／Browser Demoの能力差とdisabled条件が変わらない。
- 保存操作でRuntime Previewがリセットされない既存契約を維持する。
- 保存状態labelの全分岐にunit testがある。
- 実画面で検索、Undo／Redo、保存、Browser DemoのBuild案内を確認できる。

## 12. Studio Mode Tabs境界

制作モード型と表示定義を`lib/studio/editor-mode.ts`へ移す。

```ts
type StudioEditorMode =
  | "chat"
  | "bible"
  | "characters"
  | "story"
  | "branches"
  | "variables"
  | "settings";
```

`StudioModeTabs.svelte`は次だけを受け取る。

```ts
mode: StudioEditorMode;
onmodechange(mode: StudioEditorMode): void;
```

Componentが担当する。

- 7モードの順序、icon、label
- navigationとbutton markup
- active class、`aria-pressed`

親`StudioApp`に残す。

- 現在モードstate
- `draftTransition.request`を通したモード変更
- Project検索結果、完成ナビゲーターからのモード選択
- editor focusとScene Preview request

M14D-1D受け入れ条件:

- 制作モード型、表示定義、tab markupが`StudioApp`から除かれる。
- mode変更は既存`changeEditorMode`を経由する。
- ComponentはProjectとDraft Guardへ依存しない。
- 7モードの順序と表示定義にunit testがある。
- keyboard focus、`aria-pressed`、dirty draftのApply／Discard／Stayが変わらない。
