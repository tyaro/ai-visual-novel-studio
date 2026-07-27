# M8 ハイブリッド制作フロー設計 v0.1

## 目的

定型的な制作作業は再現可能な固定ガイドで進め、曖昧な相談や創作が必要な場合だけ生成AIを使用する。M7の会話履歴、Project Command、差分プレビュー、適用・破棄を共通基盤とし、固定処理とAI処理でProject更新の安全性を変えない。

## 対象Issueと受け入れ条件

### M8-1 制作ガイドとAI相談の明示的切替

- チャット画面を「制作ガイド」と「AI相談」に分ける。
- 新規起動・Project切替後は、APIを使用しない制作ガイドを既定とする。
- 制作ガイドでは自由入力をそのままAI Providerへ送信しない。
- AI相談を選んだ場合だけ、M7のOpenAI / Ollama生成処理を呼び出す。
- 固定ガイドとAI相談のメッセージは同じProject別会話履歴へ保存し、AIへ渡す際は制作条件の文脈として再利用する。

### M8-2 決定的な制作ウィザード

- 「主人公を作る」と「開始シーンを作る」の2つの固定ガイドを提供する。
- 主人公ガイドは名前、立場、性格を順番に確認する。
- 開始シーンガイドはシーン名、冒頭の状況、最初の文章を順番に確認する。
- 空入力と入力上限を各ステップで検証し、不正な回答ではステップを進めない。
- 既存の主人公または開始シーンがある場合は、そのEntity IDと既存アセット参照を維持して更新案を作る。
- 新規Entity IDはProject内で衝突しない決定的なASCII IDとする。
- ガイドの途中ではProjectを変更せず、完了時に構造化Project Commandを生成する。

### M8-3 共通の確認境界

- 固定ガイドのProject Commandも`previewAiProposal`で事前検証する。
- 固定ガイドとAI相談は同じ変更案カード、適用、破棄、Undoを使用する。
- 未適用の固定ガイドpayloadは会話履歴へ保存しない。
- 適用・破棄が確定した時点でメッセージ状態を履歴へ保存する。
- Project切替、会話リセット、手動Project編集では進行中の固定ガイドを破棄する。

### M8-4 次作業の決定的案内

- Projectに主人公がなければ主人公ガイドを推奨する。
- 主人公があり開始シーンがなければ開始シーンガイドを推奨する。
- 両方があれば土台完成を案内し、キャラクター/ストーリー編集またはAI相談を提示する。
- 判定はProjectだけを入力とする純粋関数とし、AI Providerを使用しない。

## 固定ガイドの状態

固定ガイド状態は次の最小データをメモリ内に保持する。

```ts
type GuidedWorkflowState = {
  id: "protagonist" | "openingScene";
  step: number;
  answers: string[];
  targetEntityId: string;
};
```

途中状態はProjectや会話履歴へ保存しない。アプリ再起動時はガイドを最初から開始する。回答済みメッセージは会話履歴に残るが、それだけから未確定Project Commandを復元しない。

## 生成するProject Command

### 主人公

```json
{
  "type": "character.upsert",
  "payload": {
    "id": "character-protagonist",
    "name": "一樹",
    "role": "protagonist",
    "summary": "高校2年生。内気だが誠実。",
    "traits": ["内気", "誠実"],
    "portraits": []
  }
}
```

### 開始シーン

```json
[
  {
    "type": "story.scene.upsert",
    "payload": {
      "id": "scene-opening",
      "title": "放課後の教室",
      "nodes": [
        { "id": "scene-opening-setting", "type": "narration", "text": "夕暮れの教室に一人残っている。" },
        { "id": "scene-opening-opening", "type": "narration", "text": "机の奥から古い手紙が落ちた。" },
        { "id": "scene-opening-end", "type": "end" }
      ]
    }
  },
  {
    "type": "story.start.set",
    "payload": { "sceneId": "scene-opening" }
  }
]
```

## UIフロー

1. 制作アシスト画面を開く。既定は「制作ガイド」。
2. 固定ガイドまたは「おすすめの次作業」を選ぶ。
3. 1問ずつ回答し、入力検証を通過した回答と次の質問を会話履歴へ保存する。
4. 最終回答後、固定ロジックがProject Commandを生成する。
5. 共通の変更案カードで差分を確認し、適用または破棄する。
6. 自由な相談が必要な場合は「AI相談」へ切り替え、従来のProvider生成を使用する。

## テスト方針

- TypeScript: 各ステップ、空入力、長さ上限、既存ID維持、ID衝突回避を検証する。
- Project Command: 固定ガイドの最終proposalを`previewAiProposal`へ通し、生成Projectが有効であることを検証する。
- 推奨判定: 空Project、主人公作成後、開始シーン作成後の順序を検証する。
- UI: 固定ガイドがProviderを使わず提案を作ること、適用・破棄、AI相談への切替をブラウザーで確認する。

## M8完了条件

- 上記4 Issueの受け入れ条件を満たす。
- `pnpm check`、`pnpm test`、`pnpm build`が成功する。
- `cargo check`、`cargo test`が成功する。
- 制作ガイドとAI相談の双方を実画面で操作確認する。
- `docs/roadmap.md`のM8項目を完了へ更新する。
