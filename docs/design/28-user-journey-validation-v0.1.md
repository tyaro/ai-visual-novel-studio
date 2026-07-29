# 利用者フロー検証設計 v0.1

## 1. 対象

M14Eでは、単体機能ではなく、初めて使う利用者が空のProjectから試遊とWindows配布まで進められることを継続検証する。

M14E-1はEditorでの制作と試遊、M14E-2はWindows配布物を対象とする。M14B〜M14Dへ着手する前に現状ベースラインを記録し、改善後に同じシナリオを再実行する。

## 2. 目的

- 初回利用者が次の作業を発見できるか確認する。
- 固定制作ガイドだけで作品の最小構成を作れるか確認する。
- 手動編集、AI提案、固定ガイドが同じProject Command境界を使うことを確認する。
- Editor Previewと配布Runtimeの進行結果を比較できるようにする。
- 自動テストでは見つけにくい、文言、無効状態、フォーカス、画面密度の問題を記録する。

## 3. 対象外

- 外部OpenAI APIの品質評価
- Ollamaモデルごとの生成品質評価
- 長編作品の性能上限測定
- コード署名、Store提出、自動アップデート
- OSやWebView2の全version組み合わせ

## 4. 検証サーフェス

### 4.1 ブラウザーデモ

目的:

- 新規Project、固定制作ガイド、手動編集、Runtime開始までのUI導線を高速に確認する。
- 1280 × 720で画面密度と主要操作の発見性を確認する。

制約:

- 保存はメモリ内デモであり、OS上のProjectフォルダを保証しない。
- Asset Import、Windows Build、資格情報保存、外部Providerは製品版と同一ではない。
- ブラウザーだけの成功をM14E完了とは扱わない。

### 4.2 Tauri Editor

目的:

- Projectフォルダ作成、保存、再読込、自動保存、Asset Importを確認する。
- Windows Buildへ渡す正本Projectを作る。

### 4.3 配布`Game.exe`

目的:

- Editor UIを含まない配布Runtimeを確認する。
- Project外のPlayer Settings、既読台帳、配布版Saveを確認する。

## 5. M14E-1 シナリオ

### 5.1 新規Project

1. Editorを起動する。
2. 「新規」を選ぶ。
3. 作品名と保存先を指定する。
4. 空のProjectが開かれたことを確認する。

記録:

- 起動から新規Project作成までの操作数
- 空状態で最初に案内される作業
- 保存先がデモまたは実フォルダのどちらか分かるか

### 5.2 最小作品の制作

1. 固定制作ガイドの「おすすめの次作業」を選ぶ。
2. 主人公を作る。
3. 開始シーンを作る。
4. サブキャラクターを作る。
5. 作品設定を入力する。
6. SceneへEndingまでの最小Node列を作る。

記録:

- 各段階で次の作業を発見できるか
- Apply前にProjectが変わらないか
- Apply後にUndo / Redoできるか
- 制作モード切替時に下書き保護が働くか

### 5.3 Assetと演出

1. 背景、立ち絵、Voice、BGM、SEを取り込む。
2. Characterの表情へ立ち絵を割り当てる。
3. DialogueへVoiceを割り当てる。
4. Stage Nodeへ背景、BGM、SE、立ち絵、フェード、待機を設定する。

記録:

- 使用中Assetを誤って解除できないか
- Asset種別とNodeの割当候補が一致するか
- 不足AssetをInspectorが報告するか

### 5.4 分岐検査と試遊

1. 分岐マップを確認する。
2. Build前検査を実行する。
3. 開始SceneからRuntimeを開始する。
4. 選択肢または条件分岐を通る。
5. Save、Load、Backlog、Auto、Skip、Settingsを確認する。
6. Endingへ到達する。

記録:

- EditorとRuntimeの状態の違いが理解できるか
- Runtime操作が対象解像度で読み取れるか
- 代表経路とEndingが分岐分析結果に一致するか

### 5.5 保存と再読込

1. Projectを保存する。
2. Editorを終了する。
3. Projectを再度開く。
4. Project、Story Bible、Asset参照を確認する。
5. Runtime SaveとEditorの正本Projectが混在していないことを確認する。

## 6. M14E-2 シナリオ

1. M14E-1で作ったProjectをBuild前検査へ通す。
2. Windows作品フォルダを書き出す。
3. `Game.exe`を起動する。
4. 背景、複数立ち絵、BGM、Voice、SE、フェード、待機を確認する。
5. Save、Load、Backlog、Auto、Skip、Settingsを確認する。
6. Endingへ到達する。
7. 再起動後のPlayer Settingsと既読台帳を確認する。
8. 配布フォルダを別の場所へ移動し、登録Assetを読み込めることを確認する。

## 7. Project Command確認

利用者操作ごとに次を確認する。

- Character、Scene、Node、Variable、Settingsの変更は`ProjectCommand`を生成する。
- 複数の不可分な変更は`applyProjectCommands`で一括適用する。
- AIまたは固定ガイドは提案を試適用し、利用者の明示Applyまで正本を変更しない。
- Story Bible変更はStory Bible Commandと共通履歴を使う。
- 保存、復旧、Project切替はProject変更Commandとして扱わず、正本のsession境界として扱う。

## 8. 自動検査との対応

| 利用者フロー | 主な自動検査 |
|--------------|--------------|
| 固定ガイド | `src/lib/guided/workflows.test.ts` |
| Project Command | `src/lib/domain/commands.test.ts` |
| 下書き保護 | `src/lib/editor/draft-guard.test.ts` |
| 共通履歴 | `src/lib/history/studio-history.test.ts` |
| 分岐とEnding | `src/lib/domain/branch-analysis.test.ts` |
| Runtime進行 | `src/lib/runtime/engine.test.ts` |
| 演出と待機 | `src/lib/runtime/stage-execution.test.ts`、`stage-timing.test.ts` |
| サンプル代表経路 | `src/lib/runtime/sample-e2e.test.ts` |
| 保存と再読込 | Rust `storage::tests` |
| 配布物 | Rust `builder::tests` |

自動検査の成功だけで利用者フロー完了とは扱わない。各サーフェスで実画面を確認する。

## 9. 検証記録

検証結果は`docs/validation/YYYY-MM-DD-topic.md`へ保存し、最低限次を記載する。

- revisionと実行日
- OS、サーフェス、画面サイズ
- 成功した手順
- 完了できなかった手順と理由
- 利用者視点の摩擦
- console error / warning
- 関連する自動検査結果
- 次のIssueへ反映する判断

秘密、APIキー、利用者の個人パス、未公開作品本文は記録へ含めない。

## 10. 受け入れ条件

### 現状ベースライン

- ブラウザーデモで新規Projectから最初のRuntime開始までを確認する。
- デモ固有の制約を成功扱いせず記録する。
- 自動検査と実画面結果を一つの検証記録へまとめる。
- M14B、M14Cへ反映する改善点を優先度付きで記録する。

### M14E-1完了

- 外部AIなしで空ProjectからEndingまで到達できる。
- すべてのProject変更がProject Commandと共通履歴を使う。
- 保存と再読込後にProject、Story Bible、Asset参照が維持される。
- 操作中に未処理のconsole errorがない。

### M14E-2完了

- Windows作品フォルダを生成し、`Game.exe`を起動できる。
- Editor Previewと配布Runtimeで代表経路の結果が一致する。
- 配布フォルダ移動後も登録Assetを読み込める。
- Player Settings、既読台帳、配布版Saveの保存契約が維持される。
