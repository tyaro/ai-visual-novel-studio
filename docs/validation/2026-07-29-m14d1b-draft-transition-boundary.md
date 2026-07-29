# M14D-1B Draft transition責務分割 検証記録

## 1. 対象

- 日付: 2026-07-29
- Issue: M14D-1B
- 設計: `docs/design/26-studio-orchestration-boundaries-v0.1.md`
- 実画面: ブラウザーデモ、1280 × 720 CSS px

## 2. 分割結果

新規境界:

- `src/lib/editor/draft-transition-coordinator.ts`
- `src/lib/editor/draft-transition-coordinator.test.ts`

Coordinatorへ移動した状態:

- `activeGuard`
- `pending`
- `busy`

Coordinatorへ移動した処理:

- guard report
- transition request
- Apply and continue
- Discard and continue
- Stay
- Project切替時のclear

`StudioApp`はstoreを購読し、次だけを担当する。

- Editor ComponentからguardをCoordinatorへ渡す。
- mode変更、Project置換、Undo／Redo、検索遷移、window closeの`proceed`を渡す。
- `DraftGuardModal`へpending stateを表示する。

Project Command、Editor draftの実体、autosave、Gatewayは変更していない。

## 3. サイズ

- M14D-1A後の`StudioApp.svelte`: 2,142 physical lines
- M14D-1B後: 2,085 physical lines
- M14D-1B削減: 57 lines
- M14D-1開始前からの累計削減: 200 lines
- Coordinator: 115 lines

rootに散在していたstateと解決分岐を、単独でtestできる明示的な状態境界へ移した。

## 4. Unit test

Coordinatorへ8件のtestを追加した。

1. clean guardの即時続行
2. dirty transitionのpending化
3. pending中の重複request拒否
4. Apply成功と続行
5. Apply失敗時のpending維持
6. Discardと続行
7. Stayでactive draft維持
8. proceed失敗後のbusy解除
9. Project切替clear

重複requestはpending化test内で確認しているため、test数は8件である。

## 5. 実画面回帰

### Escape／Stay

1. 作品説明へ`M14D-1B applied description`を入力した。
2. Story modeへ移動してDraft Guardを開いた。
3. Escapeで閉じた。
4. 作品設定modeと入力draftが維持された。

### Applyして移動

1. 同じdraftからStory modeへ移動した。
2. `適用して移動`を実行した。
3. modalが閉じ、Story modeへ移動した。
4. Projectが未保存になり、Undo labelが`Project基本設定を更新`になった。
5. 作品設定へ戻ると適用済み説明が表示された。

### Discardして移動

1. 説明を`M14D-1B discarded description`へ変更した。
2. Story modeへ移動し、`破棄して移動`を実行した。
3. Story modeへ移動した。
4. 作品設定へ戻ると、最後に適用した`M14D-1B applied description`へ戻っていた。

browser console error／warningは0件だった。

## 6. 品質ゲート

- `pnpm check`: 成功、error 0 / warning 0
- `pnpm test`: 成功、37 files / 271 tests
- `pnpm build`: 成功
- `git diff --check`: 成功
- production CSS: 109.59 KiB
- production JavaScript: 526.28 KiB
- 500 KiB chunk警告: 継続。M14D-3対象

Rust、Project Schema、永続化形式は変更していないため、Rust系ゲートとSchema再生成は対象外とした。

## 7. 結論

M14D-1Bの受け入れ条件を満たした。

- Draft transition stateが`StudioApp`から除かれた。
- すべての遷移入口が同じCoordinatorを使う。
- Apply、Discard、Stay、失敗時の状態をunit testで保証した。
- 実画面でdraft内容と移動結果が既存契約どおりだった。

M14D-1は継続中とし、Project session分割は依存が大きいため、次にpure orchestration helperまたはmodal state境界を監査する。
