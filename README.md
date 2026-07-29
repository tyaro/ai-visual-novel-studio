# AI Visual Novel Studio

AIとの対話だけでビジュアルノベルを制作し、Windows向けに配布するためのコードレス制作環境です。

M0〜M13まで実装済みです。Svelte製のエディター、Tauri v2デスクトップランタイム、Project Model、Project Command境界に加え、通常フォルダとしての作品管理、キャラクター・シーン・変数編集、世界観・人物・シーンを整理する設定資料庫、AND / OR複合条件と条件分岐Nodeを含むRuntimeプレビュー、分岐マップとEnding経路検査、複数セーブ、全文Backlog、Auto、既読Skip、背景・BGM・SE・複数立ち絵・フェード・待機の演出、OpenAI / Ollamaによる選択的コンテキスト付き変更提案、Node単位差分、外部AIなしで進められる固定制作ガイド、検査ゲート付きWindows向け`Game.exe`書き出し、NSISインストーラー生成と完全性検証を含みます。

## できること

- 任意の親フォルダ配下に新しい作品を作成する
- `project.json` を検証して開く・保存する
- 画像・BGM・Voiceをプロジェクトへコピーする
- 画像サイズと内容を検証し、PNGサムネイルを生成する
- Project Command適用後に自動保存する
- 正本より新しい自動保存を復旧または破棄する
- RustとTypeScriptで `schemas/project-v2.schema.json` を共有する
- キャラクターのプロフィールと特徴を編集する
- シーンへナレーション、台詞、選択肢、変数操作、シーン移動、条件分岐、終了を配置する
- string、number、boolean変数と単一条件・AND / OR複合条件・効果を編集する
- 開始シーンから分岐を試遊し、台詞履歴と変数値を確認する
- 選択したシーンの先頭から、正式な開始地点やQuick Saveを変えずに試遊する
- RuntimeをQuick Saveまたは手動8スロットへ保存し、一覧からロードして再開する
- 既読のナレーションと台詞をScene名・話者名付きの全文Backlogで確認する
- Autoと既読Skipで本文を進め、明示設定時だけ未読Skipを許可する
- BGM、Voice、SE音量、Auto待ち時間、全画面を端末別に設定する
- 背景・BGM・SE、複数立ち絵、立ち位置、表情、フェード、待機をStage Nodeで演出する
- Runtime Save version 2で背景・BGM・複数立ち絵の演出状態を復元する
- タイトル、説明、画面サイズ、テキスト速度、ウィンドウタイトルを一括編集する
- OpenAI Responses APIまたはローカルOllamaから構造化Project Command案を生成する
- AIへ送るScene、Character、設定資料を明示選択し、秘密や伏線の送信前に確認する
- AI変更をEntity・Node単位の差分で確認し、明示適用または破棄する
- 適用したAI変更をUndoする
- 設定矛盾、到達不能シーン、不足アセット、未使用変数を検査する
- Runtimeと同じ遷移規則でシーン分岐、循環、明示／暗黙Endingと代表経路を確認する
- Build前に作品を再検査し、エラーを停止、注意を明示確認してから書き出す
- 世界観、場所、組織、用語、アイテム、出来事をProject別の設定資料庫で管理する
- 人物の目的・秘密・口調と、シーンの場所・伏線・登場人物を制作専用データとして整理する
- 設定資料を本文・タグで検索し、場所を使うシーンを逆引きする
- 制作ガイドとAI相談を切り替え、外部AI障害時も固定フローへ引き継ぐ
- OpenAI APIキーをWindows資格情報マネージャーへ安全に保存する
- 保存済みProjectと登録アセットをWindows向け作品フォルダへ収集する
- 編集UIを含まないゲームモードで、背景、立ち絵、BGM、Voice、分岐、Endingを再生する
- 配布版Runtimeの複数セーブをOSのアプリデータ領域へ作品別に保存する
- Player Settingsと作品別の既読台帳をProject外のOSアプリデータ領域へ保存する

## 取扱説明書

新規Projectの作成、制作ガイド／AI相談、変更案の確認、Runtimeプレビュー、保存までの基本操作は[AI Visual Novel Studio 取扱説明書](docs/user-guide/README.md)を参照してください。

## 必要な環境

- Node.js 22以降
- pnpm 10以降
- Rust stable
- Tauri v2のWindows向け前提ツール（WebView2、Microsoft C++ Build Tools）

## 開発

```powershell
pnpm install
pnpm check
pnpm test
pnpm tauri dev
```

ブラウザー上でUIだけ確認する場合は `pnpm dev` を実行します。
配布版ゲーム画面のサンプルは `http://localhost:1420/?gameRuntimeDemo=sample` で確認できます。
ブラウザー版のAIチャットは外部APIへ接続せず、決定的なデモ提案で差分確認フローを再現します。

デスクトップ版のAI設定では、OpenAIの既定モデルに `gpt-5.6-sol`、Ollamaの既定endpointに `http://localhost:11434` を使用します。Ollama endpointはセキュリティのためloopbackだけを許可します。

## Windows向けBuild

1. デスクトップ版でProjectを新規作成または開きます。
2. 上部の`Build`を押し、検査結果を確認します。エラーは修正し、注意だけの場合は確認欄を選びます。
3. 出力先親フォルダを選び、Buildを開始します。
4. 生成された`<作品名>-Windows`フォルダを、そのまま配布します。

```text
<作品名>-Windows/
├─ Game.exe
├─ README.txt
├─ build-manifest.json
└─ game/
   ├─ project.json
   └─ assets/
```

同名の成果物は上書きせず連番にします。配布先では`Game.exe`と`game`フォルダを分離しないでください。Windows 10/11とMicrosoft Edge WebView2 Runtimeを前提とします。

## WindowsエディターのRelease

コミット済みで変更のないGit作業ツリーから、検査済みのNSISインストーラーとSHA-256 manifestを生成します。

```powershell
pnpm install --frozen-lockfile
pnpm release:verify
pnpm release:windows
pnpm release:verify-artifacts
```

成果物は`artifacts/windows/<version>/`に生成されます。manifestにはSHA-256、Git revision、実際のAuthenticode状態を記録します。証明書を導入した公開環境では`pnpm release:windows:signed`と`pnpm release:verify-artifacts:signed`を使用します。詳しい手順は[Windowsエディターのリリース手順](docs/releases/windows.md)を参照してください。

## 検証

```powershell
pnpm check
pnpm test
pnpm build
cargo check --manifest-path src-tauri/Cargo.toml
cargo test --manifest-path src-tauri/Cargo.toml
```

共有SchemaをRust型から再生成する場合:

```powershell
cargo run --manifest-path src-tauri/Cargo.toml --bin generate_project_schema -- schemas/project-v2.schema.json
```

## プロジェクト形式

```text
my-novel/
├─ project.json
├─ .autosave/
│  └─ project.autosave.json
├─ .runtime/
│  └─ saves/
│     └─ quick.json
├─ .studio/
│  ├─ chat-history.json
│  └─ story-bible.json
└─ assets/
   ├─ .thumbnails/
   ├─ backgrounds/
   ├─ characters/
   ├─ bgm/
   └─ voice/
```

## 設計

- [AI Visual Novel Studio 取扱説明書](docs/user-guide/README.md)
- [ドキュメント運用と正本](docs/README.md)
- [プロダクト設計 v0.1](docs/design/00-product-design-v0.1.md)
- [ドメインモデルとAI Command設計 v0.1](docs/design/01-domain-and-command-design-v0.1.md)
- [ローカルプロジェクト・ストレージ設計 v0.1](docs/design/02-local-project-storage-v0.1.md)
- [制作フロー・Runtime設計 v0.1](docs/design/03-production-flow-runtime-v0.1.md)
- [AI制作支援設計 v0.1](docs/design/04-ai-assistance-v0.1.md)
- [Windows配布設計 v0.1](docs/design/05-windows-distribution-v0.1.md)
- [Windowsエディター配布設計 v0.1](docs/design/06-windows-editor-release-v0.1.md)
- [Windowsリリース完全性・署名準備設計 v0.1](docs/design/07-windows-release-integrity-v0.1.md)
- [M10 設定資料庫・Story Bible設計 v0.1](docs/design/11-story-bible-v0.1.md)
- [M11 長編編集・編集安全性設計 v0.1](docs/design/12-long-form-editing-safety-v0.1.md)
- [M12 分岐品質設計 v0.1](docs/design/13-branch-quality-v0.1.md)
- [M12B Runtime操作性設計 v0.1](docs/design/14-runtime-usability-v0.1.md)
- [機能面強化計画 v0.2](docs/plans/feature-enhancement-plan-v0.2.md)
- [製品品質改善計画 v0.1](docs/plans/product-improvement-plan-v0.1.md)
- [Windowsエディターのリリース手順](docs/releases/windows.md)
- [開発ロードマップ](docs/roadmap.md)
