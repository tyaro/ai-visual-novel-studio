# AI Visual Novel Studio

AIとの対話だけでビジュアルノベルを制作し、Windows向けに配布するためのコードレス制作環境です。

現在は最初の基盤段階です。Svelte製のエディターシェル、Tauri v2デスクトップランタイム、Project Model、AIが変更を依頼するためのProject Command境界を含みます。AIプロバイダー接続とゲーム書き出しは未実装です。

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
```

## 設計

- [プロダクト設計 v0.1](docs/design/00-product-design-v0.1.md)
- [ドメインモデルとAI Command設計 v0.1](docs/design/01-domain-and-command-design-v0.1.md)
- [MVPロードマップ](docs/roadmap.md)
