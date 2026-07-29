# M14C-1 Editor可読性 検証記録

## 1. 対象

- 日付: 2026-07-29
- 環境: ブラウザーデモ、`http://localhost:1420`
- viewport: 1280 × 720 CSS px
- 対応するWindows条件: 1920 × 1080、表示倍率150%相当
- 設計: `docs/design/24-editor-readability-v0.1.md`

## 2. 静的監査

変更前:

- `src/app.css`と主要Componentに6〜9pxの`font-size`指定が234箇所あった。
- 25〜34pxのRuntime操作、Editor操作、Modal操作があった。

変更後:

- `src/app.css`と`src/lib/components/`に一桁pxの`font-size`指定はない。
- 本文と入力値は12pxを基本とした。
- 補助文と状態は10px以上、主要button labelは11px以上とした。
- 新規、開く、保存、Build、Undo / Redo、制作mode、固定ガイド、Apply、Runtime操作、主要Modal操作を36px以上とした。
- 共通`focus-visible` ring、text token、line tokenを追加した。

## 3. 実画面確認

### 3.1 制作アシスト

- TopbarのProject名、保存状態、デモ表示、file操作を判読できた。
- 制作modeを2段表示してもlabelの重なりがない。
- 完成ガイドはiconとlabelを上下配置し、「開始シーン」を省略せず表示した。
- 固定ガイド、補助文、Composer状態を拡大なしで判読できた。

### 3.2 Story Editor

- Scene heading actionを全幅gridへ変更し、縦書き状の崩れを解消した。
- Scene listとNode listの幅を調整し、入力欄とNode操作の可読性を確保した。
- Preview、複製、削除、Applyのlabelを省略せず表示した。

### 3.3 作品設定

- label、input、textarea、section headingを判読できた。
- 36pxのApply操作を維持した。
- 内容が縦に長い場合はEditor内部の既存scrollで到達できた。

### 3.4 Runtime

- `RUNNING`状態、本文、History、Runtime variablesを判読できた。
- Auto、Skip、Settings、Save、Load、Slots、Backlog、Resetが一行に収まった。
- Settingsへkeyboard focusを移動し、紫の2px focus ringと外周shadowを確認した。
- disabled操作はopacityとnative disabledの両方で判別できた。

### 3.5 Modal

- 新規Project Modalの説明、label、保存先、デモ注意、確定・キャンセルを判読できた。
- buttonとinputの主要操作領域が36px以上である。

## 4. 自動検査

- `pnpm check`: 成功、0 errors / 0 warnings
- `pnpm test`: 成功、34 files / 252 tests
- `pnpm build`: 成功
- production CSS: 約107.38 KiB
- production JavaScript: 約517.94 KiB
- 500 KiB chunk警告: 継続。M14D-3対象

## 5. 次の確認点

M14C-2では、可読性向上により増えた縦方向の領域を次で整理する。

- 制作Editor、Runtime、Asset Libraryの集中表示
- Panelの折り畳みまたは拡大
- 固定ガイドとEditor本文の可視領域
- Runtime操作の意味別group

