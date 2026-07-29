# Runtime Preview継続性設計 v0.1

## 1. 目的

EditorでProjectを手動保存またはBuild前保存したとき、作品内容が変わっていなければ進行中のRuntime Previewを維持する。

現行実装は`Project.updatedAt`をRuntimeの変更判定に利用している。Project Gatewayは保存成功時にも`updatedAt`を更新するため、永続化だけの操作を作品変更と誤認し、進行位置、Ending表示、Scene Previewをリセットしている。

## 2. 対象

- Editor内のRuntime Preview
- 手動保存
- Build開始前のProject保存
- Project Command、Undo / Redo、復旧、Project切替によるPreview無効化
- Runtime Save一覧とAsset読込コンテキスト

Project Schema、Project Command、Runtime Save Envelope、配布版Game Runtimeは変更しない。

## 3. 変更判定契約

`updatedAt`は永続化と復旧判定のためのメタデータであり、Runtime互換性の判定には使わない。

Editorの同一Session内では、`Project`から`updatedAt`だけを除外し、Object keyを再帰的に並べ替えて正規化した内容を直列化し、Runtime用のProject revisionとする。保存境界でJSONのkey順だけが変わっても、作品変更とは扱わない。

```ts
type RuntimeProjectContent = Omit<Project, "updatedAt">;
```

- revisionが同じ: Runtime State、Ending表示、Scene Preview、Runtime Save一覧、Assetコンテキストを維持する。
- revisionが異なる: 従来どおりRuntimeをリセットし、変更後のProjectから再開させる。
- `project.id`またはProject rootが変わる: Project切替として必ずリセットする。

安全側の既存挙動を維持するため、`updatedAt`以外の全Project fieldを比較対象に含める。Runtimeへ直接影響しないタイトルや説明の変更も、Project Commandによる作品変更としてリセット対象のままとする。

このrevisionはEditorの一時状態であり、Project JSONやRuntime Saveへ保存しない。

## 4. Runtime Previewの状態遷移

### 4.1 手動保存

1. Project Gatewayが保存済みProjectを返す。
2. `updatedAt`だけが変わった場合、Runtime revisionは変わらない。
3. Runtime Stateと現在Frameを維持する。
4. 完成ナビゲーターの「試遊」完了状態も維持する。

### 4.2 Build前保存

Build前の安全なProject保存も手動保存と同じ扱いとする。保存だけを理由にPreviewを停止しない。

### 4.3 Project Command、Undo / Redo、復旧

`updatedAt`以外の内容が変わるためRuntime revisionが変わる。進行中Stateが古いScene、Node、Variable、Assetを参照しないよう、従来どおりPreviewをリセットする。

### 4.4 Project切替

Project IDまたはroot pathの変更を検出し、Runtime State、Runtime Save一覧、Assetコンテキストを切り替える。内容が偶然一致しても継続しない。

## 5. 実装境界

- revision生成は`src/lib/runtime/`の純粋関数とする。
- `RuntimePreview`はProject内容の変更判定とsave contextの両方で同じrevisionを使う。
- UIや保存処理からProjectを直接変更しない。
- Project Gatewayが保存時に`updatedAt`を更新する既存契約は維持する。

## 6. テスト

純粋関数:

- `updatedAt`だけが異なるProjectは同じrevisionになる。
- Object key順だけが異なるProjectは同じrevisionになる。
- Story、Character、Asset、Variable、Settingsなどの内容変更は異なるrevisionになる。
- revision生成で入力Projectを変更しない。

実画面:

1. Runtimeを開始して進行する。
2. Projectを保存する。
3. `RUNNING`、現在Frame、履歴件数が維持される。
4. 作品内容をProject Commandで変更する。
5. Runtimeがリセットされ、変更理由が表示される。
6. Console errorがない。

## 7. 受け入れ条件

- 内容未変更の手動保存でRuntime Previewがリセットされない。
- Build前保存だけではRuntime Previewがリセットされない。
- 保存後も完成ナビゲーターの試遊済み状態が維持される。
- Project Command、Undo / Redo、復旧、Project切替では従来どおり安全にリセットされる。
- Project SchemaとRuntime Save形式に差分がない。
