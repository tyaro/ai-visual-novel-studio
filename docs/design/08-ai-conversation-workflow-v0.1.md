# M7 AI会話ワークフロー設計 v0.1

## 目的

M3の単発Project Command生成を、過去の会話を踏まえて質問と提案を繰り返せる制作フローへ拡張する。ユーザーが世界観や登場人物を一度に決め切らなくても、AIとの会話で条件を段階的に整理し、確認可能な変更案としてProjectへ反映できる状態にする。

## 対象Issueと受け入れ条件

### M7-1 プロジェクト別会話履歴

- user / assistantメッセージをプロジェクト単位で保存、読込、消去できる。
- デスクトップ版はProject配下の `.studio/chat-history.json` へ原子的に保存する。
- ブラウザー開発環境はGatewayのメモリ内ストレージを使い、同じUIフローを検証できる。
- 履歴EnvelopeはversionとProject IDを持ち、別Projectの履歴を読み込まない。
- 1メッセージは8,000文字、履歴は200件、保存JSONは512 KiBを上限とする。
- 件数または保存サイズの上限へ達した場合は、古いメッセージから会話履歴を切り詰める。
- 会話履歴はProject JSON、Runtime Save、AI資格情報から独立した契約とする。

### M7-2 文脈付きAI提案

- AI生成要求は現在の依頼に加え、直前までの会話文脈を受け取る。
- Providerへ送る会話文脈は直近12ターン、合計32,000文字以下へ決定的に切り詰める。
- 空メッセージ、不正role、上限超過をRust側で拒否する。
- AIは変更が不要または確認が必要な場合、0件のProject Commandと質問・回答だけを返せる。
- Project JSONは引き続き毎回の信頼できる現在状態とし、会話履歴だけから既存Entity状態を推測しない。
- OpenAIとOllamaは同一の会話文脈とProject Command Schemaを使用する。

### M7-3 会話UIと変更案の状態

- Projectを開いたときに保存済み会話を復元する。
- 新規Projectには制作開始を促す最初のassistantメッセージを保存する。
- AIの確認質問または差分なし回答も会話へ残る。
- 変更案があるassistantメッセージは、適用または破棄が確定した時点で履歴へ保存する。
- 変更案の表示を「未適用」から「適用済み」または「破棄済み」へ更新する。
- 会話履歴を明示的にリセットできる。Project本体は変更しない。
- Project切替時は未適用提案とAI Undo履歴を従来どおり破棄する。

## データ契約

会話履歴の保存形式は次のEnvelopeとする。

```json
{
  "version": 1,
  "projectId": "project-id",
  "updatedAt": "RFC 3339",
  "messages": [
    {
      "id": "message-id",
      "role": "assistant",
      "content": "どんな物語を作りたいですか？",
      "createdAt": "RFC 3339",
      "commandLabel": null
    }
  ]
}
```

`commandLabel` はUI表示用の短い状態であり、Project Commandや未適用提案のpayloadは保存しない。これにより、古いProject状態に対する変更案を再起動後に誤適用しない。

AIへ渡す文脈は保存メッセージから次の最小形式へ変換する。

```json
[
  { "role": "user", "content": "学園恋愛ゲームを作りたい" },
  { "role": "assistant", "content": "主人公について教えてください。" }
]
```

`commandLabel`、時刻、ローカルパス、資格情報はProviderへ送らない。

## UIフロー

1. Projectを作成または開き、会話履歴を読み込む。
2. ユーザー入力を会話へ追加し、先に保存する。
3. 直前までの会話文脈、今回の依頼、現在ProjectをAIへ送る。
4. 0コマンドならassistantの質問・回答として保存する。
5. 1件以上なら差分プレビューを表示し、Projectと履歴は確定変更しない。
6. 適用時はProjectを更新し、メッセージを「適用済み」として保存する。
7. 破棄時はProjectを変更せず、メッセージを「破棄済み」として保存する。

生成エラーは再現不能なProvider応答として永続化せず、ユーザーが送信した依頼だけを履歴へ残す。再試行時にはその依頼も文脈として利用できる。

## Rustストレージ境界

次のTauri commandを追加する。

- `load_chat_history`
- `save_chat_history`
- `clear_chat_history`

すべてのcommandは指定rootからProjectを読み、要求のProject IDと一致することを確認する。保存は既存の`atomic_write_bytes`を使用する。存在しない履歴の読込と消去は空履歴・成功として扱う。

## テスト方針

- TypeScript: 会話文脈の新しい順からの上限適用、空メッセージ除外、表示情報の非送信。
- Gateway: ブラウザーでプロジェクト別の保存、読込、消去。
- Rust storage: 会話履歴の往復、Project不一致、上限制約、既存Projectへの`.studio`作成。
- Rust AI: 履歴入力の検証、Provider入力への文脈埋込、0コマンド応答。
- UI: 新規Project、複数ターン、確認質問、提案の適用・破棄、再読込、リセットをブラウザーで確認する。

## M7完了条件

- 上記3 Issueの受け入れ条件を満たす。
- `pnpm check`、`pnpm test`、`pnpm build` が成功する。
- `cargo check`、`cargo test` が成功する。
- Project Schemaを再生成して差分が残らない。
- ブラウザーで会話継続と履歴リセットを操作確認する。
- `docs/roadmap.md` のM7項目を完了へ更新する。
