# Editor可読性設計 v0.1

## 1. 目的

AI Visual Novel Studioの情報密度を保ちながら、初めて使う利用者が説明、状態、操作名を拡大なしで読めるEditorへ改善する。

対象はM14C-1の文字、コントロール、コントラストである。パネルの折り畳み、Runtime集中表示、画面幅ごとの再配置はM14C-2、Tab順とModal focus trapの詳細はM14C-3で扱う。

## 2. 現状

1280 × 720のブラウザーベースラインでは次を確認した。

- 6〜9 CSS pxの指定が制作画面全体に多数ある。
- 制作モード、補助説明、固定ガイド状態、Runtime操作、Editor内フォームが判読しづらい。
- 27〜32pxの主要ボタンがあり、ポインターで正確に狙う必要がある。
- 低輝度の補助文字と境界線がダーク背景へ沈む。
- focus styleがComponentごとに異なり、buttonでは見えない箇所がある。

## 3. 対象環境

- 1280 × 720、表示倍率100%
- 1920 × 1080、表示倍率100%
- Windows表示倍率150%相当

1280 × 720では横スクロールを発生させず、主要な制作モード、完成ガイド、Runtime開始を操作できることを優先する。縦方向の追加スクロールは、文字を読めなくする圧縮より許容する。

## 4. Typography

### 4.1 最小サイズ

| 用途 | 最小サイズ |
|---|---:|
| 本文、入力値 | 12px |
| 主要button | 11px |
| 補助文、状態、Editor label | 10px |
| 装飾的な英字overline | 9px |
| Panel heading | 14px |
| Project title | 18px |

6〜9pxの既存指定は次の基準で引き上げる。

- 6px → 9px
- 7〜8px → 10px
- 9px → 11px

9pxを残せるのは、同じ意味が見出しやaccessible nameで提供される装飾的overline、shortcut補助などに限る。

本文とフォームは原則`line-height: 1.5`以上とする。日本語本文は可能な限り`1.6`以上を使う。

## 5. 色と境界

共通tokenを正本とする。

| token | 値 | 用途 |
|---|---|---|
| `--text-primary` | `#f1f2f7` | 見出し、主要本文 |
| `--text-secondary` | `#c7cad5` | label、主要補助 |
| `--text-muted` | `#a1a5b5` | 状態、説明 |
| `--text-subtle` | `#898e9f` | 装飾、shortcut |
| `--line` | `rgba(255,255,255,.14)` | 通常境界 |
| `--line-strong` | `rgba(255,255,255,.22)` | hover、区切り |
| `--focus` | `#b8acff` | keyboard focus |

本文と主要操作はWCAG AA相当を目標とする。装飾文字を除き、`--text-subtle`より暗い文字色を新規追加しない。

## 6. 操作領域

主要操作は最低36 × 36 CSS pxとする。

対象:

- 新規、開く、保存、Build
- Undo / Redo
- 制作モードtab
- 完成ガイドの各段階と現在action
- 固定制作ガイド
- Apply / Discard
- Runtime開始、次へ、Reset
- Auto、Skip、Settings
- Save、Load、Slots、Backlog
- Editorの追加、保存、削除など内容を変更するbutton
- Modalの確定、キャンセル

アイコンだけの補助操作も36 × 36pxを基本とする。密度上の理由で32pxを使う場合はM14C-3でaccessible nameとキーボード到達性を必ず確認する。

input、selectは最低36px、複数行textareaは本文12px以上とする。checkbox、radioは本体を18px以上にし、label全体をクリック可能にする。

## 7. Focusと状態

すべての`button`、`input`、`select`、`textarea`、明示的なinteractive elementに共通`focus-visible`を表示する。

```css
outline: 2px solid var(--focus);
outline-offset: 2px;
```

無効状態は色だけに依存させない。

- native `disabled`を維持する。
- opacityと`not-allowed` cursorを併用する。
- hover styleを適用しない。
- Auto / Skipなどの切替は既存の`ON`、`OFF`、`READ`表記を維持する。

選択中のtab、現在の完成段階、Runtime状態は色に加えてactive背景、記号、文字ラベルを維持する。

## 8. 実装方針

1. `src/app.css`へ共通text、line、focus tokenとcontrol基準を追加する。
2. 6〜9pxのTypographyを共通換算で引き上げる。
3. Topbar、制作モード、完成ガイド、制作アシスト、Runtime操作を優先して36px化する。
4. 各EditorとModalのlabel、input、主要buttonへ同じ基準を適用する。
5. 1280 × 720で重なり、切れ、横スクロールを確認する。
6. 1920 × 1080と150%相当はresponsive breakpointとブラウザー拡大相当で確認する。

Project Model、Project Command、Runtime State、保存契約は変更しない。

## 9. 受け入れ条件

- 装飾用途を除き10px未満の文字指定がない。
- 本文は12px以上、主要buttonは11px以上である。
- 主要操作のクリック領域が最低36 × 36 CSS pxである。
- keyboard focusがダーク背景上で常に視認できる。
- disabled、selected、running状態を色以外でも判断できる。
- 1280 × 720で主要操作のラベルが重ならず、横スクロールがない。
- `pnpm check`、`pnpm test`、`pnpm build`が成功する。
