# M12B Runtime操作性設計 v0.1

## 1. 目的

M12Aまでの分岐品質と単一Quick Saveを土台に、長編を中断・再開しやすくし、既読本文を途中で振り返れるRuntimeへ強化する。

M12Bは変更範囲を次の二単位へ分ける。

- M12B-1: 複数セーブ、セーブ一覧、全文Backlog
- M12B-2: Auto、Skip、音量、全画面、OSプレイヤー設定

本書ではM12B-1の保存・表示契約を先に固定する。Project SchemaとProject Commandは変更しない。

## 2. 対象Runtime

同じ利用契約を次の二つへ適用する。

- EditorのRuntimeプレビュー
- 配布版`Game.exe`のGame Runtime

保存場所は既存境界を維持する。

- Editor: Project配下の`.runtime/saves/<slot>.json`
- Game Runtime: TauriのOSアプリデータ領域にある作品ID別の`saves/<slot>.json`
- ブラウザー開発環境: Gatewayのメモリ内ストレージ

Projectフォルダから配布成果物へEditorのRuntime Saveをコピーしない。Game Runtimeは配布フォルダを書き換えない。

## 3. セーブスロット契約

UIが使用するスロットは次に固定する。

- `quick`: 既存のQuick Save
- `save-1`〜`save-8`: 手動セーブ8件

既存の英数字、`-`、`_`、1〜32文字というRust側のslot検証は維持する。固定スロット以外の既存データを削除しないが、M12B-1のUIには表示しない。

各保存先は従来どおりRuntime Save Envelope version 1を使用し、原子的に置換する。Project Schemaのversionは変更しない。

## 4. セーブ一覧

一覧APIはRuntime State本体ではなく、次の要約だけを返す。

```ts
interface RuntimeSaveSummary {
  slot: string;
  status: "ready" | "invalid";
  savedAt?: string;
  currentSceneId?: string;
  historyCount?: number;
  errorMessage?: string;
}
```

- 保存ファイルがないslotは一覧に含めず、UI側で空スロットとして補う。
- `ready`はEnvelope version、作品ID、Runtime State検証を通過した保存だけに付ける。
- JSON破損、version不一致、作品ID不一致、Runtime State不正は`invalid`として返す。
- 一つの破損slotで一覧全体を失敗させない。
- 一つの保存ファイルは64 MiBを上限とし、過大なファイルを読み込まない。
- `invalid`はロード不可とし、削除または明示確認後の上書きだけを許可する。
- Scene名は保存データへ重複保持せず、`currentSceneId`から現在のProjectを使って表示する。

一覧と削除はEditor用Project GatewayとGame Runtime Gatewayの両方へ追加する。Game Runtimeは作品IDを起動中Projectと照合してからOSアプリデータ領域へアクセスする。

## 5. セーブ・ロード操作

- Quick Save / Loadは従来の一操作導線を残す。
- 手動セーブは8スロットの一覧から実行する。
- 使用中または破損したslotへの上書き前に確認を求める。
- ロードは`ready`のslotだけを対象にし、Rust境界と`resumeRuntimeState`の両方で再検証する。
- ロード成功時はRuntime originをProject開始へ戻し、Scene単体プレビュー状態へ混在させない。
- Scene単体プレビューでは従来どおりすべての保存操作を禁止する。
- 削除前に確認を求め、対象slot以外へ影響させない。
- 保存、ロード、削除、一覧再読込の間は二重操作を禁止する。

## 6. 全文Backlog

`RuntimeState.history`へ記録済みの全ナレーション・台詞を、古い順に表示する。

- 末尾件数による切り捨てをUIで行わない。
- 各項目にScene名、話者名または「Narration」、本文を表示する。
- Game Runtimeはゲームメニューから独立したBacklog画面を開く。
- EditorのRuntimeプレビューは操作欄からBacklogを開く。
- 履歴がない場合は空状態を表示する。
- Backlogは読み取り専用で、Runtime State、Project、Undo / Redoを変更しない。
- Scene単体プレビューの履歴も表示できるが、保存データへは書き込まない。
- Load、Restart、Project変更では、復元または新規作成されたRuntime Stateの履歴へ表示を切り替える。

M12B-1ではBacklogからのVoice再生、既読位置への巻き戻し、検索、ブックマークを含めない。

## 7. エラーと互換性

- 既存`quick.json`はEnvelope version 1のまま一覧・ロードできる。
- 保存ファイルがないことは空slotであり、一覧APIのエラーにしない。
- 一覧ディレクトリを作成できない、または列挙自体に失敗した場合だけ一覧APIを失敗させる。
- 破損slotの理由は利用者向けの短い表示へ正規化し、生のローカルパスをフロントエンドへ返さない。
- Runtime SaveはAI Provider、Project JSON、Story Bible、チャット履歴へ渡さない。

## 8. M12B-1受け入れ条件

- EditorとGame RuntimeでQuick Saveと手動8スロットを利用できる。
- 保存済みslotに保存時刻、Scene名、履歴件数を表示できる。
- 使用中slotの上書きと削除に明示確認を要求する。
- 一つの破損slotがあっても他slotを一覧・ロードできる。
- Game Runtimeの保存先がOSアプリデータ領域の作品ID別フォルダである。
- EditorのScene単体プレビューから保存できない。
- Runtime履歴を件数で切り捨てず、古い順に全文表示できる。
- BacklogにScene名、話者名、本文を表示できる。
- 既存のRuntime分岐、Quick Save / Load、Sceneプレビューを壊さない。
- TypeScript型検査・全テスト・製品ビルド、Rust整形・型検査・全テスト、実画面確認が成功する。

## 9. M12B-1実装結果

- Quick Saveに加えて`save-1`〜`save-8`をEditorとGame Runtimeの両Gatewayへ追加した。
- 保存時刻、現在Scene、履歴件数を返す一覧APIと、対象slotだけを削除するAPIを追加した。
- 破損、version不一致、作品不一致、Runtime State不正、64 MiB超過をslot単位の`invalid`として隔離した。
- 共通のRuntimeライブラリからSave、Load、Backlogを切り替え、使用中slotの上書きと削除に確認を要求した。
- Backlogは`RuntimeState.history`を切り捨てず、Scene名、話者名、本文を古い順に表示する。
- Game RuntimeはOSアプリデータ領域、EditorはProject配下、ブラウザーデモはメモリ内という既存の保存境界を維持した。
- TypeScript型検査、137件の単体テスト、製品ビルド、Rust整形・型検査、39件の単体テストに成功した。
- 実ブラウザでSave 1への保存・一覧表示・保存地点への復帰・全文Backlog・上書き確認を確認し、コンソールエラーがないことを確認した。
