# M3 AI制作支援設計 v0.1

## 目的

M2で編集・試遊できるようになったProjectに対し、OpenAIまたはローカルのOllamaへ自然言語で変更を依頼し、型付きの変更案を確認してから安全に適用できるようにする。AIをProjectの直接編集者にはせず、既存の `ProjectCommand` 境界を保つ。

## 対象Issueと受け入れ条件

### M3-1 Provider抽象化と資格情報

- UIとドメイン層はProvider固有のHTTP形式に依存しない。
- デスクトップ版はOpenAIとOllamaを選択でき、モデル名を設定できる。
- OpenAI APIキーはWindows資格情報マネージャーへ保存し、Project JSON、設定JSON、ログ、フロントエンドへ読み戻さない。
- UIへ返す資格情報状態は「登録済みか」だけとする。
- Ollamaの接続先はMVPではloopback (`localhost`、`127.0.0.1`、`[::1]`) のHTTPだけを許可し、任意URLへのリクエストを禁止する。
- ブラウザー開発環境は秘密を保存せず、再現可能なデモProviderで確認フローを試せる。

### M3-2 OpenAI Provider

- OpenAIのResponses APIへ固定のHTTPSエンドポイントから送信する。
- 既定モデルは公式の現行推奨に合わせて `gpt-5.6-sol` とし、ユーザーが別モデル名へ変更できる。
- `text.format` の厳格なJSON Schemaで `summary` と `ProjectCommand[]` を要求する。
- APIキーはBearer認証ヘッダーだけに使用し、エラー本文へ含めない。
- タイムアウト、HTTP失敗、拒否、不完全応答、JSON不正をユーザー向けエラーへ正規化する。

### M3-3 Ollama Provider

- `POST /api/chat` を使用し、`stream: false` とJSON Schemaの `format` を指定する。
- 既定モデルは `gpt-oss` とするが、インストール済みモデル名へ変更できる。
- 応答の `message.content` をOpenAIと同じ提案Envelopeとして検証する。
- Ollama未起動、モデル未導入、タイムアウトをProviderエラーとして表示する。

### M3-4 構造化Project Command

- AIが生成できるコマンドは `project.rename`、`character.upsert`、`story.scene.upsert`、`story.start.set`、`variable.upsert`、`settings.update`、`entity.delete` に限定する。
- バイナリを伴わないAIが架空のファイルを登録しないよう、`asset.upsert` はAI用スキーマから除外する。
- 1提案は20コマンド以下、要約は必須とする。
- RustでEnvelopeをdeserializeして許可リストを検証し、TypeScriptでも各コマンドを既存の `applyProjectCommand` へ順に通す。
- 途中の1件でも失敗した提案は全体を適用不能とし、Projectを部分更新しない。

### M3-5 差分プレビュー、確認、Undo

- 生成直後はProjectを変更せず、現在Projectへ全コマンドを試適用して差分を作る。
- 差分にはProject名、キャラクター、シーン、変数、設定の追加・更新・削除件数と項目名を表示する。
- ユーザーの「変更を適用」操作でのみ一括適用する。
- 適用直前のProject snapshotをUndo履歴へ積み、AIによる直近の変更を戻せる。
- UndoもProject全体の置換としてdirty/autosaveフローへ渡し、保存済みProjectを黙って上書きしない。
- Projectを開く・新規作成する際は未適用提案とUndo履歴を破棄する。

### M3-6 設定矛盾と不足アセット検査

- 検査はProviderに依存しない純粋関数として、同じProjectから同じ結果を返す。
- `error`、`warning`、`info` の重大度、安定した検査ID、対象名、説明を返す。
- 開始シーン未設定、到達不能シーン、空シーン、終端のないシーン、重複表示名を検査する。
- 背景未設定、台詞キャラクターの立ち絵不足、表情に対応する立ち絵不足を不足アセットとして検査する。
- 未使用変数を情報として提示する。
- 検査結果はAIチャット内のパネルから再実行でき、Projectを変更しない。

## 境界とデータフロー

```text
User prompt + current Project
  -> frontend AiGateway
  -> Tauri generate_ai_proposal
  -> Provider adapter (OpenAI | Ollama)
  -> provider HTTP response
  -> Rust AiProposalEnvelope validation
  -> frontend atomic trial application
  -> diff preview
  -> explicit user confirmation
  -> applyProjectCommand[] + dirty/autosave
  -> optional Undo snapshot
```

`src-tauri/src/ai.rs` がProvider、HTTP、資格情報、AI用コマンド契約を所有する。`src/lib/ai/` はTauri invokeとブラウザーデモ、提案の試適用、差分を所有する。`src/lib/domain/inspector.ts` はTauriやAIに依存しない。

## AI要求の最小化

Providerへ送るのはユーザーの今回の依頼と現在ProjectのJSONだけとする。会話履歴、ローカルパス、アセット本体、APIキー、Runtime Saveは送らない。プロンプトには次を一度だけ明示する。

- ProjectCommandだけを提案し、Projectを直接書き換えない。
- 既存IDを再利用し、新規IDはProject内で一意かつ安定したASCII slugにする。
- 参照先Entityを先に作る順序でコマンドを並べる。
- Assetを新規作成しない。
- 依頼に必要な最小変更だけを返す。

Project JSONが8 MiBを超える場合は送信を拒否する。ユーザー入力は20,000文字、モデル名は128文字、提案は20コマンドを上限とする。HTTP timeoutは60秒とする。

## JSON Schema

RustのAI用型から `schemars` でスキーマを生成し、Provider間で共有する。OpenAIのstrict schema要件に合わせてobjectの全プロパティをrequired、`additionalProperties: false` とし、任意値はnullableで表現する。OpenAIは次の形式で送る。

```json
{
  "text": {
    "format": {
      "type": "json_schema",
      "name": "project_command_proposal",
      "strict": true,
      "schema": {}
    }
  }
}
```

Ollamaは同じschema objectを `/api/chat` の `format` へ渡す。Providerがschemaどおり返しても信頼境界は越えていないため、Rustのdeserializeと上限制約、TypeScriptのProject参照整合性検証を続ける。

## 資格情報

OpenAIのAPIキーはサービス名 `studio.aivisualnovel.app`、アカウント名 `openai-api-key` でOS資格情報ストアへ保存する。次のコマンドだけを公開する。

- `set_ai_credential`: 空でないキーを保存する。
- `has_ai_credential`: boolだけを返す。
- `delete_ai_credential`: 登録を削除する。未登録でも成功扱いとする。

`get` コマンドは公開しない。生成処理だけがバックエンド内でキーを取得し、Authorization headerの構築後に値を保持し続けない。

## エラー方針

- `AI_CONFIG_ERROR`: Provider、モデル、endpoint、入力の設定不正。
- `AI_CREDENTIAL_MISSING`: OpenAIキー未登録。
- `AI_PROVIDER_UNAVAILABLE`: 接続失敗またはtimeout。
- `AI_PROVIDER_ERROR`: Providerが非成功HTTPを返した。
- `AI_RESPONSE_INVALID`: 拒否、不完全応答、JSON不正、スキーマ不一致、上限超過。

Providerのエラー本文は最大500文字へ切り詰め、HTMLはUIでtextとして扱う。APIキー、Authorization header、完全なProject JSONはログへ出さない。

## テスト方針

- Rust: AI Schemaのstrict化、OpenAI/Ollama request生成、各response抽出、拒否・不正JSON、loopback制限、上限制約、秘密状態の非露出。
- TypeScript: 提案の原子的試適用、追加・更新・削除差分、失敗時の非破壊性、Undo用snapshot。
- Inspector: 到達可能性、終端、重複名、不足アセット、未使用変数。
- Gateway: ブラウザーデモが未適用提案を返し、資格情報を保存しない。
- UI: 生成→差分確認→適用→Undo、Provider設定、検査パネルをブラウザーで確認する。

## M3完了条件

- 上記6 Issueの受け入れ条件を満たす。
- `pnpm check`、`pnpm test`、`pnpm build` が成功する。
- `cargo check`、`cargo test` が成功する。
- Project Schemaを再生成して差分が残らない。
- ブラウザーでデモProviderの確認フローとInspectorを操作確認する。
- `docs/roadmap.md` のM3項目を完了へ更新する。

## 参照する外部契約

- [OpenAI Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs)
- [OpenAI GPT-5.6 Sol](https://developers.openai.com/api/docs/models/gpt-5.6-sol)
- [Ollama Structured Outputs](https://docs.ollama.com/capabilities/structured-outputs)
- [keyring 3.6.3](https://docs.rs/crate/keyring/3.6.3)
