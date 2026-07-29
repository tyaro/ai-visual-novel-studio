# Workspace集中表示設計 v0.1

## 1. 目的

制作Editor、Runtime Preview、Asset Libraryを、現在の作業へ合わせて見やすい比率へ切り替えられるようにする。

M14C-1で確保した文字サイズと操作領域を維持し、狭いPanelへ情報を押し込まない。表示切替は一時UI状態とし、Project、下書き、Runtime State、選択中Assetを変更しない。

## 2. 表示mode

Workspaceは次の3 modeを持つ。

```ts
type WorkspaceViewMode = "split" | "editor" | "runtime";
```

| mode | 用途 | 1280px時の比率 |
|---|---|---:|
| `split` | 制作と試遊を並行して確認 | 現行比率、約38:62 |
| `editor` | Story、Character、設定資料などを編集 | 約64:36 |
| `runtime` | 演出、分岐、文章表示を確認 | 約27:73 |

上部に常時表示する表示toolbarから1操作で切り替える。選択中modeは背景と`aria-pressed`で示す。

同じbuttonを再度押しても状態は変えない。「分割」を選べば常に標準表示へ戻れる。

## 3. 状態契約

次は`StudioApp`の一時UI状態として保持する。

- `workspaceViewMode`
- `assetsCollapsed`

Project JSON、Story Bible、Runtime Save、Player Settingsへ保存しない。Project切替後も同じ画面の見方を維持してよいが、アプリ再起動後は`split`かつAsset展開へ戻る。

表示mode変更では次を実行しない。

- Editor Componentのkey変更
- Draft Guardの開始
- 未適用下書きのApplyまたはDiscard
- Project Command
- Runtime reset
- Asset表示名draftの破棄

## 4. Asset Library

Asset Libraryは「表示」「折り畳む」を1操作で切り替える。

- 展開時は現行のtype tab、Import、Asset cardを表示する。
- 折り畳み時はheading、登録件数、再表示buttonだけを残す。
- 折り畳みはCSS表示だけを変更し、Asset cardと入力欄をunmountしない。
- 選択type、表示名draft、Import typeは維持する。
- 表示名入力はdraftだけを更新し、「反映」でProjectへ確定する。折り畳みbuttonへfocusを移しても自動確定しない。

折り畳み後の高さはheading相当とし、制作・試遊の縦方向領域を増やす。

## 5. Runtime操作group

Preview下部の操作を次の意味単位へ分ける。

1. 進行: 次へ、現在message
2. 再生: Auto、Skip、Settings
3. 記録: Save、Load、Slots、Backlog
4. 初期化: Reset

各groupへ`role="group"`とaccessible nameを付ける。既存のbutton、disabled条件、handler、Runtime Stateは変更しない。

幅が不足する場合はgroup単位で折り返す。button単位で意味不明な順序へ分断しない。

## 6. 狭い画面

940px以下ではWorkspaceを一列にする。

- `split`: 制作Editor、Runtimeの順
- `editor`: 制作Editor、Runtimeの順
- `runtime`: Runtime、制作Editorの順

RuntimeをCSS orderで先頭にするだけでComponentをunmountしない。横スクロールは作らず、Runtime操作groupは折り返す。

Asset headingは狭い画面で複数行を許容し、折り畳みbuttonを常に表示する。

## 7. Component境界

表示toolbarは`WorkspaceViewControls.svelte`へ分ける。`StudioApp`はmodeとAsset状態を保持し、次を渡す。

```ts
mode: WorkspaceViewMode;
assetsCollapsed: boolean;
onmodechange(mode: WorkspaceViewMode): void;
onassetschange(collapsed: boolean): void;
```

Runtime操作groupは`RuntimePreview`内の表示構造だけを変更する。Runtime engineやGatewayへ新しい状態を追加しない。

## 8. 実画面確認

1. Story Editorで入力途中のdraftを作る。
2. `split`、`editor`、`runtime`を切り替える。
3. 入力値とApply可否が維持される。
4. Runtimeを開始し、各modeを切り替える。
5. Frame、History、Auto / Skip状態が維持される。
6. Asset名を入力途中にして折り畳み、再表示する。
7. 入力値と選択typeが維持される。
8. 1280 × 720で横スクロールとlabel重なりがない。

## 9. 受け入れ条件

- `split`、`editor`、`runtime`へ1操作で切り替えられる。
- Runtime集中表示から1操作で標準表示へ戻れる。
- 表示切替で未適用下書きとRuntime Stateが失われない。
- Asset折り畳みで表示名draftと選択typeが失われない。
- Runtime操作が進行、再生、記録、初期化の順にまとまっている。
- 1280 × 720で主要編集とRuntime開始に横スクロールがない。
- `pnpm check`、`pnpm test`、`pnpm build`が成功する。
