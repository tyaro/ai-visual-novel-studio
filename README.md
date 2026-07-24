# AI Visual Novel Studio

AIとの対話だけでビジュアルノベルを制作し、Windows向けに配布するためのコードレス制作環境です。

現在はM1「ローカルプロジェクト」まで実装済みです。Svelte製のエディター、Tauri v2デスクトップランタイム、Project Model、Project Command境界に加え、通常フォルダとしての作品作成・保存・再オープン、アセット取込、自動保存と復旧を含みます。AIプロバイダー接続とゲーム書き出しは未実装です。

## M1でできること

- 任意の親フォルダ配下に新しい作品を作成する
- `project.json` を検証して開く・保存する
- 画像・BGM・Voiceをプロジェクトへコピーする
- 画像サイズと内容を検証し、PNGサムネイルを生成する
- Project Command適用後に自動保存する
- 正本より新しい自動保存を復旧または破棄する
- RustとTypeScriptで `schemas/project-v1.schema.json` を共有する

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
cargo run --manifest-path src-tauri/Cargo.toml --bin generate_project_schema -- schemas/project-v1.schema.json
```

## プロジェクト形式

```text
my-novel/
├─ project.json
├─ .autosave/
│  └─ project.autosave.json
└─ assets/
   ├─ .thumbnails/
   ├─ backgrounds/
   ├─ characters/
   ├─ bgm/
   └─ voice/
```

## 設計

- [プロダクト設計 v0.1](docs/design/00-product-design-v0.1.md)
- [ドメインモデルとAI Command設計 v0.1](docs/design/01-domain-and-command-design-v0.1.md)
- [ローカルプロジェクト・ストレージ設計 v0.1](docs/design/02-local-project-storage-v0.1.md)
- [MVPロードマップ](docs/roadmap.md)
