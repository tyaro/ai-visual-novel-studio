# M14C-3 キーボード操作と支援技術 検証記録

## 1. 対象

- 日付: 2026-07-29
- 環境: ブラウザーデモ、`http://127.0.0.1:1420`
- viewport: 1280 × 720 CSS px
- 設計: `docs/design/30-keyboard-accessibility-v0.1.md`

## 2. 共通Modal focus

`modalFocus` actionを次へ適用した。

1. New Project
2. Build
3. AI Settings
4. Draft Guard
5. Project Search
6. Runtime Library
7. Game Menu

actionは初期focus、Tab／Shift+Tab循環、Escape、dialog外へ出たfocusの回収、起点へのfocus returnを共通化する。循環indexの純粋関数へ6件のunit testを追加した。

### New Project

- 開いた直後: `作品名`inputへfocus。
- `作品名`でShift+Tab: 最終操作`プロジェクトを作成`へ循環。
- 最終操作でTab: `作品名`へ循環。
- Escape: modalを閉じ、起点の`新規`buttonへfocus return。
- Project作成はform submitへ変更し、全windowへ届くEnter handlerを削除。

### Draft Guard

- 開いた直後: `編集を続ける`へfocus。
- Shift+Tab: `適用して移動`へ循環。
- `適用して移動`でTab: `編集を続ける`へ循環。
- Escape: draftを破棄せずmodalを閉じ、mode変更の起点buttonへfocus return。
- Escape後も入力途中の説明`M14C-3 focus guard test`を保持。

### AI Settings

- 開いた直後: Provider selectへfocus。
- Shift+Tab: 最終操作`完了`へ循環。
- `完了`でTab: Provider selectへ循環。
- Escape: 起点の`AI Provider設定`buttonへfocus return。

### Project Search

- 開いた直後: 検索inputへfocus。
- 結果がない状態のTab／Shift+Tab: 検索input内で循環。
- Escape: 起点の検索buttonへfocus return。

### Runtime Library

- Backlogから開いた直後: 選択中Backlog tabへfocus。
- 先頭のclose buttonでShift+Tab: 最終Backlog tabへ循環。
- Backlog tabでTab: close buttonへ循環。
- Escape: 起点のBacklog buttonへfocus return。

BuildとGame Menuはブラウザーデモでは実行画面へ到達しないため、共通action適用、Svelte診断、production buildで確認した。

## 3. 状態とaccessible name

- 制作modeとAsset typeへ`aria-pressed`を追加。
- Character、Scene、Node、Variableの現在選択へ`aria-current`を追加。
- Story Bible typeへ`aria-pressed`を追加。
- Character追加、Scene追加、Node追加、Node上下移動、Choice／effect削除、Game Menu closeへ文脈付き`aria-label`を追加。
- Story EditorのNode type selectへ`追加するノード種別`を追加。
- New Project、AI Settings、Buildの装飾iconを読み上げ対象外にした。
- BuildとAI Settingsのerrorを`role="alert"`にした。

## 4. 自動アクセシビリティsmoke

制作アシスト、設定資料、キャラクター、ストーリー、分岐、変数、作品設定の全7 modeとNew Project modalでDOM検査を実行した。

| 検査 | 結果 |
|---|---:|
| accessible nameがない有効button | 0 |
| 読み上げ名がない記号だけのbutton | 0 |
| label／ARIA nameがないform control | 0 |
| accessible nameがないdialog | 0 |
| altがないimage | 0 |
| 正の`tabindex` | 0 |
| ARIA状態がない`.active` button | 0 |
| 重複ID | 0 |
| browser console error／warning | 0 |

## 5. 品質ゲート

- `pnpm check`: 成功、error 0 / warning 0
- `pnpm test`: 成功、35 files / 258 tests
- `pnpm build`: 成功
- `git diff --check`: 成功
- production CSS: 109.59 KiB
- production JavaScript: 523.87 KiB
- 500 KiB chunk警告: 継続。M14D-3対象

Rust、Project Schema、永続化形式は変更していないため、Rust系ゲートとSchema再生成は対象外とした。

## 6. 結論

M14C-3の受け入れ条件を満たし、M14C「可読性とワークスペース操作性」を完了した。

- 主要操作はnative button／form controlとしてTabとEnter／Spaceで操作できる。
- modal表示中のfocusは背面へ移らず、Tab方向の両方で循環する。
- Escape後は起点へfocusが戻る。
- 選択状態とicon-only操作を支援技術から識別できる。
- 自動smoke検査の重大違反は0件だった。

次はM14D-1で`StudioApp`の責務分割へ進む。
