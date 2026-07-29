# M14D-1D Studio Mode Tabs境界 検証記録

## 対象

- `src/lib/components/StudioModeTabs.svelte`
- `src/lib/studio/editor-mode.ts`
- `src/lib/studio/editor-mode.test.ts`
- `src/StudioApp.svelte`

## 境界確認

- 制作モード型と7モードの表示定義を`lib/studio/editor-mode.ts`へ移した。
- tab markupを`StudioModeTabs`へ移した。
- Componentは現在modeと`onmodechange`だけを受け取り、Project、Draft Guard、Editor focusへ依存しない。
- mode stateと`draftTransition.request`を使う`changeEditorMode`は`StudioApp`に維持した。
- `StudioApp.svelte`は1,906行から1,893行へ減少した。

## 自動検査

2026-07-29実行:

```text
pnpm check
  svelte-check found 0 errors and 0 warnings

pnpm test
  39 files passed
  281 tests passed

pnpm build
  success
  CSS 109.59 KiB
  JS 526.80 KiB

git diff --check
  success
```

`editor-mode.test.ts`の2テストで次を確認した。

1. 制作アシスト、設定資料、キャラクター、ストーリー、分岐、変数、作品設定の順序を維持する。
2. 全モードに重複しないiconと日本語labelがある。

既知の500 KiB超過警告はM14D-3の対象として継続する。

Rust、Project Schema、永続化形式の変更はないため、Rust／Schema生成検査は対象外とした。

## Browser Demo実画面

ローカルBrowser Demoで次を確認した。

1. `制作モード`navigationに7モードが既存順で表示される。
2. 各モードを選ぶと対応buttonだけが`aria-pressed=true`になる。
3. Project基本設定に未適用draftを作り、ストーリーへ移動するとDraft Guardが開く。
4. EscapeでStayすると作品設定modeとdraftを維持する。
5. Apply and continueでProject Commandを適用してストーリーmodeへ移動する。
6. その後も7モードすべてへ切り替えられる。
7. Console error／warningがない。

## 結論

M14D-1Dの受け入れ条件を満たした。制作モードの表示定義とmarkupを分離しながら、Draft Guardを含むモード変更オーケストレーションは既存経路を維持した。
