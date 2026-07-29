# 長編向け選択的Projectコンテキスト設計 v0.1

## 1. 対象

M13B-2では、既定の全文Project JSON送信を維持しつつ、利用者がSceneを選んだときだけProvider向けに剪定したProjectを載せる。

- Sceneを主単位とした明示フォーカス選択
- 任意の追加Character選択
- 境界Sceneスタブによる参照整合の維持
- 選択Scene / Characterから参照されるAssetメタのクロージャ同梱
- VariableとSettingsは常に全文同梱

次はM13B-2に含めない。

- Node単位のAI差分表示
- 固定制作ガイドの追加
- 常時選択必須、既定を空Projectにする変更
- Scene内フィールドの部分送信、要約、埋め込み検索
- Assetバイナリ、絶対パス、Runtime Save、資格情報
- 選択状態の永続化（会話履歴・未適用提案へ載せない）
- IPC上の全文Project削減（Provider入力だけを縮小する）

Node差分は`docs/design/20-node-level-ai-diff-v0.1.md`、固定ガイド追加は
`docs/design/21-fixed-guide-expansion-v0.1.md`で定義する。

## 2. 選択契約

```ts
interface ProjectFocusSelection {
  sceneIds: string[];
  characterIds: string[];
}
```

- `sceneIds`が1件以上のときだけフォーカス有効。空なら全文Projectを送る。
- `characterIds`はフォーカス有効時のみ意味を持ち、選択Sceneに現れない人物を追加する。
- 欠損IDは無視する。解決後に選択Sceneが0件なら全文送信と同じ扱いとする。
- 選択単位はレコード単位。フィールド単位の部分送信は行わない。
- 選択状態はメモリ内のみ。

### 2.1 上限

- フォーカスScene: 最大20件
- 追加Character: 最大20件
- フォーカス時のProvider Project JSON: 最大1 MiB
- 全文時のProvider Project JSON: 最大8 MiB（現行維持）

超過はProvider呼び出し前にTypeScriptとRustの両方で拒否する。

## 3. 剪定アルゴリズム

`buildFocusedProject(full, selection)`は次を満たす`Project`を返す。

1. `schemaVersion`、`id`、`title`、`description`、日時、`settings`、`variables`（全件）をコピーする。
2. 選択Sceneを`nodes`ごとフルコピーする。
3. 選択Scene内のChoice / Jump / Branchが指す範囲外`targetSceneId`、および未選択の`startSceneId`は`{ id, title, nodes: [] }`の境界スタブにする。スタブへ全文展開しない。
4. Characterは選択Scene内のDialogue / Stage参照と`characterIds`の和集合。
5. Assetは上記Scene / Characterが参照するメタだけを元配列順で同梱する。
6. 配列順は元Project順を維持し、決定的とする。
7. 剪定結果も`validate_project`を通す。

## 4. AIリクエスト契約

```ts
interface GenerateAiProposalRequest {
  provider: AiProviderConfig;
  prompt: string;
  conversation: AiConversationTurn[];
  project: Project; // 常に現行全文
  storyBibleContext?: SelectedStoryBibleContext;
  projectFocus?: ProjectFocusSelection;
}
```

- リクエストの`project`は常に全文。Rustは全文を`validate_project`する。
- フォーカス空: 全文をシリアライズし、8 MiB上限でProviderへ載せる。
- フォーカス有効: Rust/TSで剪定し、剪定結果を再検証して1 MiB上限でProviderへ載せる。
- `compose_user_input`の`CURRENT_PROJECT_JSON`はProviderへ載せるJSONだけを含む。
- SYSTEM_PROMPTへ「フォーカス時はサブセットであり、未掲載Entityも実Projectに存在しうる。ID推測禁止」を追記する。
- 再試行は失敗時スナップショットの`projectFocus`を再利用する。

## 5. UI構成

AI相談モードのcomposer付近に「送信するシーンを絞る」選択UIを置く。

```text
AI相談
├─ 送信するシーンを絞る
│  ├─ Scene（チェックリスト）
│  └─ 追加Character（チェックリスト）
├─ 設定資料を添える（M13B-1）
└─ 送信
```

- 空選択の要約は「全文を送る」。
- 制作ガイドモードでは表示しない。
- M13B-1の設定資料選択と併存する。

## 6. テスト方針

- TypeScript: 空選択=identity、欠損ID無視、境界スタブ、Character/Assetクロージャ、件数・サイズ上限。
- Rust: 空フォーカスで全文、フォーカス時に剪定JSON、上限拒否、`validate_project`成功。
- Browser Gateway: `projectFocus`付きでも従来どおり提案し、Projectを変更しない。
- UI: 選択 → 送信、解除で全文に戻る、制作ガイド非表示。

## 7. 受け入れ条件

- 空フォーカスでは現行どおり全文がProviderに載る。
- Scene選択時は剪定JSONのみが`CURRENT_PROJECT_JSON`になり、境界スタブで検証が通る。
- 件数・サイズ超過はTS/Rust両方で送信前拒否する。
- 再試行で`projectFocus`を保持する。
- `pnpm check` / `pnpm test` / `pnpm build`が成功する。
- Rust変更では`cargo check --manifest-path src-tauri/Cargo.toml`が成功する。
- `docs/roadmap.md`のM13B-2を完了へ更新する。
