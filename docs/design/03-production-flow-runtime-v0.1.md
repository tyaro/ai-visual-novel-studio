# M2 制作フロー / Runtime設計 v0.1

## 目的

M1で保存できるようになったProjectを、コードを直接編集せずに短編ビジュアルノベルとして制作・試遊できる状態にする。

## 対象Issueと受け入れ条件

### M2-1 キャラクター編集

- キャラクターを作成、選択、更新、削除できる。
- 名前、役割、概要、特徴を編集できる。
- すべての変更は `character.upsert` または `entity.delete` の `ProjectCommand` を経由する。
- 台詞から参照されているキャラクターは削除できず、理由を表示する。

### M2-2 シーン・ノード・選択肢編集

- シーンを作成、選択、更新、削除し、開始シーンを指定できる。
- シーンの背景とBGMを既存Assetから選択できる。
- ナレーション、台詞、選択肢、変数操作、終了の各Nodeを追加、編集、削除、並べ替えできる。
- 選択肢に遷移先、任意の条件、任意の変数操作を設定できる。
- すべての変更は `story.scene.upsert`、`story.start.set`、`entity.delete` の `ProjectCommand` を経由する。
- Projectの参照整合性を壊す削除は拒否する。

### M2-3 変数・条件分岐

- string、number、boolean型の変数を作成、更新、削除できる。
- 初期値は宣言した型と一致しなければ保存できない。
- 条件は `eq`、`neq`、`gt`、`gte`、`lt`、`lte`、操作は `set`、`add`、`subtract` を扱う。
- すべての変数定義変更は `variable.upsert` または `entity.delete` の `ProjectCommand` を経由する。

### M2-4 Runtimeプレビューとセーブ/ロード

- Projectの開始シーンと変数初期値からRuntimeを開始できる。
- ナレーションと台詞を進め、条件を満たす選択肢だけを表示し、選択後に変数操作とシーン遷移を行う。
- command Nodeを画面表示せず順に実行し、end Nodeで終了を表示する。
- 台詞とナレーションの履歴をRuntimeStateへ記録する。
- `quick` スロットにRuntimeStateを保存し、同じProjectからロードして再開できる。
- デスクトップではProject配下の `.runtime/saves/quick.json` へ原子的に保存する。
- ブラウザー開発環境ではGatewayのメモリ内ストレージを使い、同じUIフローを検証できる。

## UI構成

左ペイン上部に制作モードを置き、`AIチャット`、`キャラクター`、`ストーリー`、`変数` を切り替える。編集フォームはProjectを直接変更せず、親へ `ProjectCommand` を渡す。

右ペインは常にRuntimeプレビューとする。開始、次へ、選択肢、リセット、クイックセーブ、クイックロードを提供し、現在のシーン、Node、変数値を表示する。Projectが編集された場合、実行中Stateは明示的にリセットして古い参照を残さない。

## Runtimeエンジン

`src/lib/runtime/engine.ts` はUI、Tauri、時刻に依存しない純粋関数とする。

- `createRuntimeState(project)`: 開始シーンと初期変数からStateを作る。
- `getRuntimeFrame(project, state)`: 現在表示するtext、choice、endを返す。
- `advanceRuntime(project, state)`: textを履歴へ積み、次のNodeへ進む。
- `chooseRuntimeChoice(project, state, choiceId)`: 選択可能性を再検証し、effects適用後に遷移する。
- Runtime開始時、遷移時、advance後にはcommand Nodeを上限付きで自動実行する。
- 参照切れ、型不一致、無限に続く自動処理はエラーとしてUIへ返す。

数値比較と `add` / `subtract` はnumber変数だけに許可する。`set` は定義型と同じ値だけを許可する。条件評価または操作に失敗した場合、Stateを部分更新しない。

## Runtime永続化

Project SchemaとRuntime Saveは別契約とする。Runtime Saveは次のEnvelopeで保存する。

```json
{
  "version": 1,
  "projectId": "project-id",
  "savedAt": "RFC 3339",
  "state": {
    "currentSceneId": "scene-id",
    "nodeIndex": 0,
    "variables": {},
    "history": []
  }
}
```

Rust側は保存時と読込時に次を検証する。

- slotは英数字、`-`、`_` の1〜32文字。
- EnvelopeのProject IDが開いているProjectと一致する。
- 現在SceneとNode indexがProject内に存在する。
- 変数集合、値の型がProjectの定義と一致する。
- Saveは一時ファイルからの置換で行い、壊れたJSONや不一致はエラーとして返す。

## テスト方針

- ProjectCommand: 編集値、Node参照、削除制約。
- Runtime: 初期化、履歴、条件による選択肢絞り込み、effects、command自動実行、終了、エラー時の非破壊性。
- Gateway: ブラウザーのRuntimeセーブ/ロードとProject分離。
- Rust: Runtime Saveの往復、Project不一致、不正slot、不正State。
- UI: ブラウザーでキャラクター、変数、シーン、台詞、選択肢を編集し、分岐を試遊してセーブ/ロードする。

## M2完了条件

- 上記4 Issueの受け入れ条件を満たす。
- `pnpm check`、`pnpm test`、`pnpm build` が成功する。
- `cargo check`、`cargo test` が成功する。
- Project Schemaを再生成して差分が残らない。
- `docs/roadmap.md` のM2項目を完了へ更新する。
