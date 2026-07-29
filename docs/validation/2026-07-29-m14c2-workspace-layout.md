# M14C-2 Workspace集中表示 検証記録

## 1. 対象

- 日付: 2026-07-29
- 環境: ブラウザーデモ、`http://127.0.0.1:1420`
- viewport: 1280 × 720 CSS px
- 設計: `docs/design/25-workspace-layout-v0.1.md`

## 2. 実装確認

### Workspace表示mode

- `分割`、`制作集中`、`試遊集中`を常時表示toolbarから1操作で切り替えられる。
- 選択中modeを表示色と`aria-pressed`で確認できる。
- 制作集中はEditor 819.19px、Runtime 460.81pxで約64:36だった。
- 試遊集中はEditor 343.41px、Runtime 936.59pxで約27:73だった。
- どちらもdocument幅とviewport幅が1280pxで一致し、横スクロールは発生しなかった。

### Editor下書き

1. 作品設定の説明へ`M14C-2 下書き保持テスト`を入力した。
2. Projectへ反映しないまま制作集中、試遊集中を切り替えた。
3. 入力値が維持され、`変更を適用`も有効のままだった。

表示mode変更によるComponent再生成、Draft Guard、Apply、Discardは発生しなかった。

### Runtime State

1. Runtimeを開始し、最初のFrameを表示した。
2. AutoをONにした。
3. 制作集中と試遊集中を切り替えた。
4. `RUNNING`、表示中Frame、Auto ONが維持された。

操作列はaccessible tree上でも次の4 groupとして確認した。

1. 進行
2. 再生
3. セーブと履歴
4. 初期化

### Asset Library

1. type tabで`背景`を選択した。
2. `夕方の教室`の表示名へ`夕方の教室・編集中`を入力した。
3. Projectへ反映せずAsset Libraryを折り畳み、再表示した。
4. 入力値と`背景`選択が維持された。

折り畳み時も入力DOMは保持され、非表示時のLibrary高は66pxだった。表示名は`反映`buttonでのみProjectへ確定するため、折り畳みへのfocus移動ではProject Commandを実行しない。

### エラー

- ブラウザーconsole error: 0件
- Svelte診断: error 0件、warning 0件

## 3. 品質ゲート

- `pnpm check`: 成功
- `pnpm test`: 成功、34 files / 252 tests
- `pnpm build`: 成功
- `git diff --check`: 成功
- production CSS: 109.59 KiB
- production JavaScript: 520.52 KiB
- 500 KiB chunk警告: 継続。M14D-3対象

Rust、Project Schema、永続化形式は変更していないため、Rust系ゲートとSchema再生成は対象外とした。

## 4. 結論

M14C-2の受け入れ条件を満たした。

- 制作と試遊の集中表示へ1操作で移動できる。
- 表示切替後もEditor下書きとRuntime Stateが維持される。
- Asset Libraryを折り畳んでも入力中の表示名と選択typeが維持される。
- Runtime操作が意味単位に整理され、狭い幅ではgroup単位で折り返す。
- 1280 × 720で主要画面に横スクロールがない。

次はM14C-3でTab順、accessible name、Modal focus trapとfocus returnを点検する。
