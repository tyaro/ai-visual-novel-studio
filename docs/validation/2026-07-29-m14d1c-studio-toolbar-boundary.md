# M14D-1C Studio Toolbar境界 検証記録

## 対象

- `src/lib/components/StudioToolbar.svelte`
- `src/lib/studio/studio-toolbar.ts`
- `src/lib/studio/studio-toolbar.test.ts`
- `src/StudioApp.svelte`

## 境界確認

- 上部ツールバーのmarkupを`StudioApp`から`StudioToolbar`へ移した。
- ComponentはProject、履歴、Gatewayを受け取らず、表示値とcallbackだけを受け取る。
- Project作成／読込／保存、Build、Undo／Redo、Draft Guardの実装は親に維持した。
- 保存状態labelの判定を純粋関数へ移した。
- `StudioApp.svelte`は2,085行から1,906行へ減少した。

## 自動検査

2026-07-29実行:

```text
pnpm check
  svelte-check found 0 errors and 0 warnings

pnpm test
  38 files passed
  279 tests passed

pnpm build
  success
  CSS 109.59 KiB
  JS 527.40 KiB

git diff --check
  success
```

`studio-toolbar.test.ts`の8テストで次を確認した。

1. 明示保存中を最優先する。
2. 自動保存中を表示する。
3. 自動保存待ちを表示する。
4. 自動保存済みを表示する。
5. 自動保存エラーを表示する。
6. autosave idle時の未保存を表示する。
7. 保存済みSessionを表示する。
8. DesktopとBrowser Demoの未Session表示を区別する。

既知の500 KiB超過警告はM14D-3の対象として継続する。

Rust、Project Schema、永続化形式の変更はないため、Rust／Schema生成検査は対象外とした。

## Browser Demo実画面

ローカルBrowser Demoで次を確認した。

1. Project title、Browser Demo badge、Project path、保存状態が上部に表示される。
2. 検索buttonでProject横断検索が開き、Escapeで閉じる。
3. Browser DemoのBuild buttonがDesktop限定のtitleを維持する。
4. Project基本設定を適用するとUndoが有効になり、対象labelを表示する。
5. Undo後にRedoが有効になり、Redo後に説明draftが復元される。
6. 編集後に自動保存待ち／自動保存済みが表示される。
7. 明示保存後に保存済みとなり、Undo履歴が維持される。
8. 上部ツールバーの折返し、欠落、重なりがない。
9. Console error／warningがない。

保存buttonは既存`saveCurrentProject`を呼び、Runtime Project revisionの実装には変更がない。既存の`project-revision.test.ts` 9件を含む全Runtime testも成功しており、保存だけでRuntime PreviewをリセットしないM14B-3契約を維持している。

## 結論

M14D-1Cの受け入れ条件を満たした。上部ツールバーは表示境界へ分離され、Project変更経路、保存、履歴、Runtime continuityは親の既存経路を維持した。
