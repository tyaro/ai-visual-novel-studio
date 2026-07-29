# M14D-1A Asset Library責務分割 検証記録

## 1. 対象

- 日付: 2026-07-29
- Issue: M14D-1A
- 設計: `docs/design/26-studio-orchestration-boundaries-v0.1.md`
- 実画面: ブラウザーデモ、1280 × 720 CSS px

## 2. 分割結果

新規境界:

- `src/lib/components/AssetLibrary.svelte`
- `src/lib/assets/asset-library.ts`
- `src/lib/assets/asset-library.test.ts`

`AssetLibrary`へ移動した責務:

- Asset type filterとImport type
- 表示名draft
- Project切替時のdraft reset
- heading、filter、Import、Asset card、empty state
- 参照件数とthumbnail表示
- icon、metadata、filterのpure presentation logic

`StudioApp`へ残した責務:

- sessionとdesktop能力の検証
- OS file選択とGateway Import
- Import後の共通Project transition
- Renameの`asset.upsert` Command
- Unregisterの参照再検証と`entity.delete` Command
- notification

Project変更経路は追加していない。

## 3. サイズ

- `StudioApp.svelte`: 2,285 physical linesから2,142 linesへ143 lines削減
- `AssetLibrary.svelte`: 166 lines
- pure presentation module: 51 lines

Component化による単純な総行数削減ではなく、rootから一時UI状態とAsset表示詳細を除き、Project変更callbackのオーケストレーションだけを残した。

## 4. 自動検査

pure presentation logicへ5件のtestを追加した。

- filter／Import option順
- all filterの配列分離
- type filter
- 全Asset typeのicon
- dimensions、media type、fallback metadata

品質ゲート:

- `pnpm check`: 成功、error 0 / warning 0
- `pnpm test`: 成功、36 files / 263 tests
- `pnpm build`: 成功
- `git diff --check`: 成功
- production CSS: 109.59 KiB
- production JavaScript: 524.37 KiB
- 500 KiB chunk警告: 継続。M14D-3対象

Rust、Project Schema、永続化形式は変更していないため、Rust系ゲートとSchema再生成は対象外とした。

## 5. 実画面回帰

### 初期表示とfilter

- 登録件数: 5件
- 初期filter: すべて
- 初期card: 5件
- Voice filter: 2件
- Desktop能力表示: 維持

### Draftと折り畳み

1. 背景filterを選択した。
2. `夕方の教室・分離テスト`を表示名draftへ入力した。
3. Asset Libraryを折り畳んだ。
4. 非表示DOMにdraftが残り、filterも背景のままだった。
5. 再表示後も入力値とfilterが維持された。

### Project Commandと履歴

1. 表示名draftを`反映`した。
2. Projectが未保存状態になった。
3. Undo labelが`アセット「夕方の教室・分離テスト」を追加・更新`になった。
4. Undoで`夕方の教室`へ戻り、Redoが有効になった。

Renameが既存Commandと共通履歴を通ることを確認した。

### エラー

- browser console error／warning: 0件
- 1280px viewportの横スクロール: なし
- 抽出前との主要なvisual差分: なし

## 6. 結論

M14D-1Aの受け入れ条件を満たした。

- Asset表示と一時UI状態をrootから分離した。
- Project変更は既存Command／transition経路を維持した。
- M14C-2のAsset draft continuityを維持した。
- test、実画面、production buildで回帰がない。

M14D-1は継続中とし、次の小IssueでProject sessionまたは制作mode／modal orchestration境界を監査する。
