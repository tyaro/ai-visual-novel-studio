# M14B-3 Runtime保存継続性 検証記録

## 1. 対象

- 日付: 2026-07-29
- 環境: ブラウザーデモ、`http://localhost:1420`
- Project: `保存継続確認`
- 設計: `docs/design/29-runtime-preview-continuity-v0.1.md`

## 2. 実画面シナリオ

1. 新規Projectを作成した。
2. 固定ガイドから主人公と開始シーンをProject Commandとして適用した。
3. Runtime Previewを開始し、最初の文章を履歴へ追加した。
4. Headerの「保存」を選択した。
5. 保存後のRuntime状態を確認した。
6. 作品設定から説明を変更し、「変更を適用」を選択した。
7. 内容変更後のRuntime状態を確認した。

## 3. 保存前後の結果

保存前:

- 状態: `RUNNING`
- Scene: `保存前の教室`
- 表示文章: `時計の針だけが静かに進んでいた。`
- History: 1件
- 作品完成ガイド: 6 / 6

保存後:

- 状態: `RUNNING`を維持
- Sceneと表示文章を維持
- History 1件を維持
- 作品完成ガイド6 / 6を維持
- ブラウザーデモの一時保存成功通知を表示

## 4. 内容変更後の結果

作品説明を既存の設定EditorからProject Commandで変更した。

- 状態: `READY`へリセット
- History: 0件
- Message: `Projectが変更されたためプレビューをリセットしました。`
- 古いRuntime Stateは継続されなかった。

## 5. 自動検査

- `pnpm check`: 成功、0 errors / 0 warnings
- `pnpm test`: 成功、34 files / 252 tests
- `src/lib/runtime/project-revision.test.ts`: 9 tests
- `pnpm build`: 成功
- production JavaScript: 約517.94 KiB
- 500 KiB chunk警告: 継続。M14D-3対象

## 6. 結論

`updatedAt`だけが変わる保存と、Project内容が変わる編集を区別できた。M14E-1ベースラインで記録したP0は解消した。
