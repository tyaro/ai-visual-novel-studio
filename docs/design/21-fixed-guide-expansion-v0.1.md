# 固定制作ガイド追加設計 v0.1

## 1. 対象

M13B-4では、既存の「主人公を作る」「開始シーンを作る」に加えて、
「サブキャラクターを追加する」の固定ガイドを1本追加する。

- Providerを使わず決定的にProjectCommandを生成する
- 既存の差分プレビュー / 適用 / 破棄 / 共通Undo / AI障害フォールバックと接続する
- 途中状態は永続化しない
- `recommendGuidedWorkflow`の推奨順序に組み込む

次はM13B-4に含めない。

- Node単位操作・分岐シーン・変数操作ガイドなど追加ガイド
- ガイドUI構造やフロー制御の変更
- AI Provider連携ガイド

## 2. 新規ガイド: subCharacter

### 質問（3問）

| ステップ | 質問 | 入力制限 |
|----------|------|----------|
| 0 | キャラクターの名前を教えてください。 | 80文字 |
| 1 | キャラクターの立場や境遇を教えてください。 | 1,000文字 |
| 2 | キャラクターの性格を、読点で区切って教えてください。 | 1,000文字 |

### 生成コマンド

`character.upsert`を1件。

- 役割は`supporting`
- 既存の同名 or 同IDキャラクターがある場合は既存IDを再利用（startGuidedWorkflowの targetEntityId 生成で回避）
- IDプレフィックス: `character-sub`

### 推奨タイミング

主人公と開始シーンが揃い、`supporting` / `heroine` / `hero` いずれのキャラクターも
いない場合に推奨する（現行の`null`分岐に追加する）。

## 3. fallback.ts の意図ルーティング

AI障害時に依頼文に「サブキャラ」「ヒロイン」「仲間」「登場人物」などが含まれる場合は
`subCharacter`ガイドへ誘導する。

## 4. 受け入れ条件

- サブキャラクターガイドが`GUIDED_WORKFLOWS`に登録され、UIに表示される
- 3問答えると`character.upsert`(role: "supporting")の変更案が生成される
- 生成結果は`previewAiProposal`で検証が通る
- `recommendGuidedWorkflow`が主人公・開始シーン・サブキャラなしの場合に`subCharacter`を返す
- AI障害フォールバックのルーティングに`subCharacter`の意図が追加される
- `pnpm check` / `pnpm test` / `pnpm build`が成功する
- `docs/roadmap.md`のM13B-4を完了へ更新する
