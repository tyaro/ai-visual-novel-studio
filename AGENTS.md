# AI Visual Novel Studio 開発ガイド

## 原則

- 実装前に `docs/design/` の該当設計を更新する。
- 変更は小さなIssue単位に分け、受け入れ条件を明記する。
- AIによるプロジェクト変更は必ず `ProjectCommand` を経由させる。
- UIからドメインモデルを直接変更しない。
- MVP完成条件に関係しない機能は追加しない。

## 完了条件

- `pnpm check` が成功する。
- `pnpm test` が成功する。
- フロントエンド変更では `pnpm build` が成功する。
- Rust変更では `cargo check --manifest-path src-tauri/Cargo.toml` が成功する。
- 永続化・スキーマ変更では `cargo test --manifest-path src-tauri/Cargo.toml` が成功する。
- `cargo run --manifest-path src-tauri/Cargo.toml --bin generate_project_schema -- schemas/project-v1.schema.json` の後に差分が残らない。

## ディレクトリ

- `src/lib/domain/`: Project ModelとProject Command。UIやAI SDKに依存させない。
- `src/lib/components/`: エディターUI。
- `src-tauri/src/`: OS連携、永続化、ビルド処理、AI Gateway。
- `schemas/`: Rustから生成し、Rust/TypeScriptで共有するProject JSON Schema。
- `docs/design/`: 実装に先行する設計書。
