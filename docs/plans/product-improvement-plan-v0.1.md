# AI Visual Novel Studio 製品品質改善計画 v0.1

## 1. 目的

M0〜M13で完成した制作、AI支援、Runtime、Windows配布の機能を、初めて使う利用者が迷わず作品完成まで進められる製品品質へ引き上げる。

本計画では新しい制作機能を増やすことより、次を優先する。

1. 現在の実装とドキュメントを一致させる。
2. 初回利用者が次に行う作業を理解できるようにする。
3. 1280 × 720やWindowsの表示倍率を含む環境で、読みやすく操作しやすいUIにする。
4. 既存機能を保ったまま、大型コンポーネントと初期バンドルを整理する。
5. 空のProjectからWindows配布物までを利用者の操作として継続検証する。

## 2. 現状と判断

2026-07-29時点で、Gitの`main`は`origin/main`と一致し、作業ツリーはクリーンである。

品質ゲートは次の状態にある。

- `pnpm check`: 成功、0 errors / 0 warnings
- `pnpm test`: 31 files、235 tests成功
- `pnpm build`: 成功
- `cargo check --manifest-path src-tauri/Cargo.toml`: 成功
- `cargo test --manifest-path src-tauri/Cargo.toml`: 59 tests成功
- ブラウザー実画面: 制作ガイド、AI相談、選択的コンテキスト、Runtime開始が動作
- ブラウザーコンソール: error / warningなし

一方、次の改善余地がある。

- 計画作成時点では`README.md`がM12Bまでの記載で、実装と`docs/roadmap.md`のM13B完了状態と一致していなかった。
- 計画作成時点では`docs/plans/feature-enhancement-plan-v0.2.md`に完了済み機能が残課題として残っていた。
- 初期画面では制作機能、Runtime、Assetが同時に見え、初回利用者にとって次の作業が分かりにくい。
- 1280 × 720では小さい文字と密集したRuntime操作がある。
- `StudioApp.svelte`、`RuntimePreview.svelte`、`GameRuntime.svelte`が大きく、変更影響を限定しにくい。
- production buildの初期JavaScript chunkが約509 KiBで、Viteの500 KiB警告が出る。
- 単体テストは充実しているが、空のProjectから配布物までを一つの利用者フローとして保証する検査が弱い。

## 3. 改善原則

### 3.1 利用者の正本を守る

- Projectへの変更は必ず`ProjectCommand`を経由する。
- UIはProjectの値を直接変更しない。
- AI提案は試適用、差分確認、明示適用、Undoの既存境界を維持する。
- オンボーディングや進捗表示はProjectを読み取るだけとし、暗黙の自動変更を行わない。

### 3.2 既存機能を後退させない

- 本計画のUI改善と内部分割ではProject Schemaを変更しない。
- Runtimeの遷移、Save、Auto、Skip、演出タイミングを変更しない。
- ブラウザーデモとTauri版の責務差を維持する。
- リファクタリングIssueでは、利用者から見える新機能を同時に追加しない。

### 3.3 改善を測定可能にする

- 「見やすくする」だけでなく、対象解像度、表示倍率、操作経路、バンドルサイズを受け入れ条件にする。
- 各Issueは実装前に`docs/design/`へ設計を追加または更新する。
- 各Issueの完了時に自動検査と実画面確認の両方を行う。

## 4. 対象外

本計画には次を含めない。

- 新しいNode種別や演出機能
- 新しいAI Providerやモデル機能
- クラウド保存、共同編集、アカウント機能
- モバイル版、Web公開版
- Project Schemaの破壊的変更
- コード署名証明書購入、Store提出、自動アップデート

## 5. M14改善ロードマップ

### M14A: ドキュメントと現在地の整合

#### M14A-1 実装済み機能の同期（完了）

対象:

- `README.md`
- `docs/roadmap.md`
- `docs/plans/feature-enhancement-plan-v0.2.md`

作業:

- READMEの実装済み範囲をM13Bへ更新する。
- 完了済みの複数立ち絵、フェード、待機、選択的AIコンテキスト、Node差分を残課題から除く。
- M13A-3とM13B-4をすべての一覧で完了表示にする。
- 次フェーズとして本計画への参照を追加する。

受け入れ条件:

- README、roadmap、旧機能強化計画のマイルストーン表記が一致する。
- 実装済み機能が残課題として記載されていない。
- 初めて読む開発者が現在の完了地点と次の着手点を一意に判断できる。

#### M14A-2 ドキュメント正本ルール（完了）

作業:

- `docs/roadmap.md`をマイルストーン状態の正本と定義する。
- `docs/design/`は契約、`docs/plans/`は順序と優先度、READMEは概要と参照先に限定する。
- 完了時に更新する文書をIssueテンプレート相当のチェックリストとして記載する。

受け入れ条件:

- 同じ状態を複数文書へ手作業で詳細記載する箇所が減っている。
- 新しいマイルストーン完了時に更新すべき文書が明文化されている。

### M14B: 初回利用導線

#### M14B-1 作品完成ナビゲーター（完了）

設計書:

- `docs/design/22-project-completion-navigator-v0.1.md`

作業:

- Projectの現在状態から、次の推奨作業と作品完成までの主要段階を表示する。
- 段階は最低限「基本設定」「登場人物」「開始シーン」「分岐・Ending」「試遊」「Build」とする。
- 既存のInspector、Build Readiness、固定制作ガイドの判定を再利用する。
- 項目から対応する既存編集モードまたは固定ガイドへ移動できるようにする。

制約:

- 進捗表示のためだけの値をProjectへ保存しない。
- ナビゲーターからProjectを暗黙変更しない。
- Build検査と異なる独自の正しさ判定を作らない。

受け入れ条件:

- 空のProjectで最初の推奨作業が表示される。
- 作業完了に応じて推奨項目が決定的に変化する。
- 各段階から対応する既存画面へ1操作で移動できる。
- AI Providerがなくてもすべての段階を進められる。
- 判定ロジックに単体テストがある。

#### M14B-2 デモ版とデスクトップ版の能力表示（完了）

設計書:

- `docs/design/23-capability-and-empty-state-guidance-v0.1.md`

作業:

- ブラウザーデモで保存、OpenAI/Ollama、ファイル選択、Buildがどのように代替されるかを明示する。
- 無効な操作には、理由と次に可能な操作を近接表示する。
- 初回の空状態文言を「説明」だけでなく「次の行動」を含む形へ整理する。

受け入れ条件:

- 利用者がブラウザーデモを製品版の保存成功と誤認しない。
- 無効ボタンの理由を画面上で理解できる。
- デスクトップ版ではデモ固有の案内が表示されない。

#### M14B-3 保存時のRuntime Preview継続性（完了）

設計書:

- `docs/design/29-runtime-preview-continuity-v0.1.md`

作業:

- `updatedAt`だけが変わる保存と、Project内容が変わる編集をRuntimeの変更判定で区別する。
- 内容未変更の手動保存とBuild前保存では、進行中のRuntime Previewを維持する。
- Project Command、Undo / Redo、復旧、Project切替では従来どおりPreviewをリセットする。

受け入れ条件:

- 保存後も現在Frame、履歴、完成ナビゲーターの試遊済み状態が維持される。
- 内容変更後は古いRuntime Stateを継続しない。
- Project SchemaとRuntime Save形式を変更しない。

### M14C: 可読性とワークスペース操作性

#### M14C-1 文字、コントロール、コントラスト（完了）

設計書:

- `docs/design/24-editor-readability-v0.1.md`

対象環境:

- 1280 × 720、表示倍率100%
- 1920 × 1080、表示倍率100%
- Windows表示倍率150%相当

作業:

- 補助文、状態ラベル、Runtime操作の最小文字サイズを定義する。
- 主要操作のクリック領域とフォーカス表示を統一する。
- 無効状態と有効状態が色だけに依存しないようにする。
- ダークテーマ上の本文、補助文、境界線のコントラストを点検する。

受け入れ条件:

- 対象環境で主要操作のラベルが省略または重ならない。
- キーボードフォーカスが常に視認できる。
- 主要操作のクリック領域が最低36 × 36 CSS pxである。
- 本文と主要操作はWCAG AA相当のコントラストを満たす。

#### M14C-2 集中表示とパネル整理（完了）

設計書:

- `docs/design/25-workspace-layout-v0.1.md`

作業:

- 制作エディター、Runtimeプレビュー、Asset Libraryの各領域を折り畳みまたは拡大できるようにする。
- Runtimeを大きく確認する集中表示を追加する。
- RuntimeのAuto、Skip、SettingsとSave、Load、Backlogを意味ごとにグループ化する。
- 画面幅が狭い場合の優先表示順を定義する。

受け入れ条件:

- 1280 × 720で主要編集とRuntime開始が横スクロールなしに操作できる。
- Runtime集中表示へ1操作で入り、1操作で元の編集状態へ戻れる。
- パネル切替で未適用下書きが失われない。
- Auto、Skip、保存系操作の状態が既存Runtime契約と一致する。

#### M14C-3 キーボード操作と支援技術（完了）

設計書:

- `docs/design/30-keyboard-accessibility-v0.1.md`

作業:

- 制作モード、主要フォーム、モーダル、Runtime操作のTab順を点検する。
- アイコンだけの操作へ一意なaccessible nameを付ける。
- モーダルを閉じた後に、起点となった操作へフォーカスを戻す。
- 色、位置、記号だけに依存する状態表現を減らす。

受け入れ条件:

- マウスを使わず主要な制作モード切替、Apply、Discard、Runtime開始ができる。
- モーダル内でフォーカスが背面へ移動しない。
- 自動アクセシビリティ検査で重大な違反がない。
- 実画面のキーボード操作手順を設計書または検証記録に残す。

### M14D: 保守性と起動性能

#### M14D-1 `StudioApp`責務分割（進行中）

設計書:

- `docs/design/26-studio-orchestration-boundaries-v0.1.md`

進捗:

- [x] M14D-1A: Asset Libraryの表示、絞り込み、表示名draftをComponentへ分離する。
- [x] M14D-1B: Draft Guardのactive／pending／busy状態と解決処理を明示的なcoordinatorへ分離する。
- [x] M14D-1C: 上部ツールバーの表示と保存状態label判定をComponent／純粋関数へ分離する。
- [x] M14D-1D: 制作モード型、表示定義、tab markupをComponent／純粋定義へ分離する。
- [x] M14D-1E0: AI制作アシスト分離の不変条件、段階、検査、停止条件を設計する。
- [x] M14D-1E1: AI制作アシストの個別stateをAssistant Session Coordinatorへ集約する。
- [x] M14D-1E2: 制作アシスト画面を表示Componentへ分離する。
- [x] M14D-1E3: 会話履歴のload／ordered save／resetをCoordinatorへ分離する。
- [x] M14D-1E4: 固定ガイド、AI要求、提案、fallback lifecycleをCoordinatorへ分離する。
  - [x] E4a: request世代、履歴確定点、Apply境界、停止条件を詳細設計する。
  - [x] E4b: Assistant Lifecycle Coordinatorと単体テストを実装する。
  - [x] E4c: StudioAppへ統合し、利用者フローを回帰検証する。
- [x] M14D-1E5: 利用者フローと保存時Runtime continuityを統合検証する。
  - [x] E5a: 取扱説明書の構成、capture契約、撮影シナリオを設計する。
  - [x] E5b: Browser Demoで利用者フローを再実行し、説明用captureを取得する。
  - [x] E5c: 取扱説明書と統合検証記録を作成する。

分割候補:

- Project sessionと保存・復旧
- 共通Undo / Redoと下書き離脱保護
- AI会話、提案、フォールバック
- 制作モードとモーダル状態
- Asset取込と参照表示

作業:

- `StudioApp.svelte`を画面構成とオーケストレーション中心にする。
- Project変更の入口を既存の`handleProjectCommand(s)`へ集約したまま分割する。
- 分割するロジックを純粋関数または明示的な状態モジュールへ移す。

受け入れ条件:

- Projectの変更経路が増えていない。
- AI、固定ガイド、手動編集が同じCommand適用と履歴経路を使う。
- 保存、復旧、Undo / Redo、下書き保護の既存テストが成功する。
- リファクタリング前後で主要画面の利用者フローが変わらない。

#### M14D-2 Runtime共通化

設計書:

- `docs/design/27-runtime-ui-boundaries-v0.1.md`

作業:

- `RuntimePreview.svelte`と`GameRuntime.svelte`の共通表示・操作責務を抽出する。
- Editor固有のPreview制御と配布ゲーム固有の保存先を混在させない。
- Auto、Skip、演出待機、Save version 2のロジックを二重実装しない。

受け入れ条件:

- Editor Previewと配布Runtimeで同じProjectに対する進行結果が一致する。
- 既存のRuntime、presentation、stage timingテストが成功する。
- Quick Saveと配布版セーブの保存先契約が維持される。
- サンプルProjectの代表経路で表示とEndingが一致する。

#### M14D-3 初期バンドルの整理

作業:

- 制作モード単位で遅延読込できるコンポーネントを特定する。
- Build、分岐分析、Story Bible、検索など初期表示に不要な領域を候補とする。
- 一時的に警告閾値を上げるだけの対応は行わない。

受け入れ条件:

- production buildで500 KiB chunk警告が出ない、または警告を残す合理的な測定根拠が設計書にある。
- 初期表示、モード初回切替、Runtime開始に機能後退がない。
- 遅延読込失敗時に操作不能な空画面にならない。
- `pnpm build`の成果物サイズを変更前後で記録する。

### M14E: 利用者フローE2E

#### M14E-1 空Projectから試遊まで

設計書:

- `docs/design/28-user-journey-validation-v0.1.md`

シナリオ:

1. 新しいProjectを作る。
2. 作品基本設定を入力する。
3. 固定制作ガイドで主人公、開始シーン、サブキャラクターを作る。
4. 背景、立ち絵、音声Assetを取り込む。
5. SceneとEndingを編集する。
6. 分岐検査を実行する。
7. Runtimeで開始からEndingまで試遊する。
8. 保存して開き直し、内容が維持されることを確認する。

受け入れ条件:

- 外部AIを使わず、空ProjectからEndingまで到達できる。
- すべてのProject変更がProject Commandと共通履歴へ記録される。
- 保存と再読込後にProject、Story Bible、Asset参照が維持される。
- 操作中にブラウザーまたはTauriコンソールの未処理errorがない。

#### M14E-2 Windows配布物の完成確認

シナリオ:

1. M14E-1のProjectをBuild前検査へ通す。
2. Windows作品フォルダを書き出す。
3. `Game.exe`を起動する。
4. 背景、複数立ち絵、BGM、Voice、SE、フェード、待機を確認する。
5. Save、Load、Backlog、Auto、Skip、Settingsを確認する。
6. Endingへ到達し、再起動後もPlayer Settingsと既読台帳が維持されることを確認する。

受け入れ条件:

- 新しい検査errorなしにWindows作品フォルダを生成できる。
- 編集UIを含まない`Game.exe`が起動する。
- Editor Previewと配布Runtimeで代表経路の結果が一致する。
- 配布フォルダを移動しても登録Assetを読み込める。
- 検証手順と結果を再実行可能な形で記録する。

## 6. 実装順

1. M14A-1 実装済み機能の同期
2. M14A-2 ドキュメント正本ルール
3. M14E-1の現状ベースライン記録
4. M14B-1 作品完成ナビゲーター
5. M14B-2 デモ版とデスクトップ版の能力表示
6. M14C-1 文字、コントロール、コントラスト
7. M14C-2 集中表示とパネル整理
8. M14C-3 キーボード操作と支援技術
9. M14D-1 `StudioApp`責務分割
10. M14D-2 Runtime共通化
11. M14D-3 初期バンドルの整理
12. M14E-1 空Projectから試遊までの最終確認
13. M14E-2 Windows配布物の完成確認

M14B〜M14Dは一度にまとめず、各Issueで設計、実装、自動検査、実画面確認を完了してから次へ進む。

## 7. 共通完了条件

すべてのIssueで次を満たす。

- 実装前に該当する`docs/design/`を追加または更新している。
- 受け入れ条件と対象外をIssue本文に転記している。
- AIとUIのProject変更が`ProjectCommand`を経由している。
- `pnpm check`が成功する。
- `pnpm test`が成功する。
- フロントエンド変更では`pnpm build`が成功する。
- Rust変更では`cargo check --manifest-path src-tauri/Cargo.toml`が成功する。
- 永続化・Schema変更では`cargo test --manifest-path src-tauri/Cargo.toml`が成功する。
- Schemaを変更した場合は生成後に`schemas/project-v2.schema.json`へ意図しない差分がない。
- 対象解像度で実画面を確認し、確認した操作と結果を記録する。
- 関係のない機能追加やリファクタリングを同じIssueへ混在させない。

## 8. M14完了指標

M14は次をすべて満たした時点で完了とする。

- README、roadmap、計画書の実装済み範囲が一致している。
- 初回利用者が空Projectから5分以内に最初のRuntimeプレビューを開始できる。
- 1280 × 720とWindows表示倍率150%相当で主要操作が重ならず、横スクロールを要求しない。
- キーボードだけで主要制作モード、Apply / Discard、Runtime開始を操作できる。
- production buildで500 KiB chunk警告が解消されているか、残す根拠が記録されている。
- 空ProjectからEnding、保存・再読込、Windows Build、`Game.exe`試遊までの検証記録がある。
- Editor Previewと配布Runtimeの代表経路が一致する。
- 全品質ゲートが成功する。

## 9. 次の着手点

最初のIssueはM14A-1とする。実装と文書の現在地を一致させた後、M14E-1の現状ベースラインを記録し、その結果をM14BとM14CのUI設計へ反映する。
