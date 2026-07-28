# M11 長編編集・編集安全性設計 v0.1

## 1. 目的

手動編集、AI変更、Story Bible編集を同じ安全境界へ統合し、誤操作を戻せることと、未適用の下書きを失わないことを保証する。その上で長編制作に必要なAsset割当、複製、検索、通常遷移、安全なプレビューを追加する。

## 2. 確定方針

- Undo / RedoはProjectとStory Bibleの両方へ適用する。
- ProjectとStory Bibleを一つの編集時系列で扱う。
- 外部利用者がいないため、Project Schemaは破壊的変更を許容する。
- M11のプレビューは選択シーンの先頭から初期変数で開始する。
- 音量などのプレイヤー環境設定はOSのアプリデータ領域へ保存する。

## 3. M11の範囲

### M11A 編集履歴と下書き保護

- 共通Undo / Redo
- AI Undoの統合
- 未適用フォームの離脱確認
- Project切替とアプリ終了時の下書き保護

### M11B 長編編集

- 立ち絵表情とVoice Assetの割当
- Asset管理
- シーンとNodeの複製
- 横断検索

### M11C 遷移とプレビュー

- Project Schema v2
- Jump Node
- 選択シーン先頭からのプレビュー
- Project基本設定UI

M11に含めないもの:

- Node途中からのプレビュー
- 複合条件と条件分岐Node
- 分岐マップ
- 複数セーブ、Auto、Skip、音量、全画面
- SE、フェード、複数立ち絵
- Story BibleのAI送信

## 4. 共通編集履歴

### 4.1 状態単位

履歴はProjectとStory Bibleの組を一つのSnapshotとして保持する。

```ts
interface StudioSnapshot {
  project: Project;
  storyBible: StudioStoryBible;
}

interface StudioHistoryEntry {
  id: string;
  label: string;
  before: StudioSnapshot;
  after: StudioSnapshot;
  createdAt: string;
}

interface StudioEditHistory {
  undo: StudioHistoryEntry[];
  redo: StudioHistoryEntry[];
}
```

- Snapshotは`structuredClone`した値だけを保持する。
- 履歴上限は100件とする。
- 履歴はメモリ内だけに保持し、アプリ再起動後には復元しない。
- Project切替、Project作成、Project復旧で履歴を空にする。
- 明示保存と自動保存では履歴を空にしない。

### 4.2 履歴へ記録する操作

- すべてのProject Command
- すべてのStory Bible Command
- 複数Project Commandを一括適用するAI変更
- Project変更に伴うStory Bibleのreconcile
- M11で追加する複製、Asset割当、設定変更

履歴へ記録しない操作:

- Project作成、読込、保存
- 自動保存、Story Bible保存
- Runtimeの進行、セーブ、ロード
- AI会話履歴
- Editor内の未適用下書き

### 4.3 Command適用

Project CommandとStory Bible Commandは、親の共通Dispatcherを経由する。

1. 適用前Snapshotを作る。
2. 対象Commandを純粋関数で検証・適用する。
3. Project変更時はStory Bibleをreconcileする。
4. 適用後Snapshotを作る。
5. 前後に差分があればUndoへ1件追加する。
6. 新しい通常編集を行った時点でRedoを空にする。
7. Project自動保存とStory Bible保存を必要な側だけ予約する。

AI提案に複数Commandが含まれる場合は、全Command適用を一つの履歴エントリーにする。

### 4.4 Undo / Redo

Undo:

1. Undo末尾の`before`を現在状態へ適用する。
2. 対象EntryをRedoへ移す。
3. ProjectとStory Bibleの差分がある側を保存予約する。
4. Projectを未保存状態にする。

Redo:

1. Redo末尾の`after`を現在状態へ適用する。
2. 対象EntryをUndoへ戻す。
3. 差分がある側を保存予約する。
4. Projectを未保存状態にする。

キーボード操作:

- Undo: `Ctrl+Z`
- Redo: `Ctrl+Y`または`Ctrl+Shift+Z`

入力欄内のOS標準Undoを妨げないため、`input`、`textarea`、編集可能要素へフォーカスがある間はStudio履歴を操作しない。

### 4.5 保存失敗

- 保存失敗で履歴を破棄しない。
- 画面状態と履歴は維持し、既存通知領域へエラーを表示する。
- 次の編集または明示保存で再保存できるようにする。
- Project切替前に保存チェーンが残っていても、対象Sessionへだけ保存する。

## 5. 未適用下書き保護

### 5.1 対象

- Character Editor
- Story EditorのSceneとNode
- Variable Editor
- Story Bible Editor
- Project基本設定

各Editorは正本から読み込んだ`baseline`と現在の`draft`を保持し、正規化後の差分でdirtyを判定する。

```ts
interface EditorDraftGuard {
  id: string;
  label: string;
  dirty: boolean;
  canApply: boolean;
  apply(): boolean;
  discard(): void;
}
```

- 表示中Editorだけが親へGuardを登録する。
- Editor内遷移とStudio全体遷移は同じGuardと確認UIを使用する。
- `apply()`はCommandの検証・適用が成功した場合だけ`true`を返す。
- 明示保存は下書きを正本へ暗黙適用せず、下書きも破棄しない。

### 5.2 保護する遷移

- Entity選択の変更
- SceneまたはNode選択の変更
- 制作モードの変更
- Studio Undo / Redo
- Projectの新規作成・読込
- 自動保存からの復旧
- Build開始
- ブラウザー再読込
- Tauriウィンドウ終了

### 5.3 確認操作

共通確認UIは次の3択を提供する。

- Apply: 検証してCommandを適用してから移動する。
- Discard: 下書きを破棄して移動する。
- Stay: 移動を中止して編集を続ける。

入力が不正でApplyできない場合は、DiscardまたはStayだけを選べる。

### 5.4 新規Entity

- 「追加」では正本へ即時追加せず、新規下書きを開く。
- Applyで初めてupsert Commandを実行する。
- Discardでは正本を変更しない。
- IDは下書き作成時に生成し、Applyまで同じIDを維持する。

### 5.5 終了保護

- ブラウザー再読込・タブ終了では`beforeunload`を使い、dirtyな下書きがある場合だけ標準確認を表示する。
- Tauri終了要求では終了を一度停止し、共通確認UIのApply / Discard / Stayを使用する。
- ApplyまたはDiscard後に再度終了し、Stayではウィンドウを維持する。

### 5.6 M11A-2受け入れ条件

- Character、Variable、Scene、Node、Story Bibleの未適用変更を検出できる。
- 新規Character、Variable、Scene、Story Bible EntryはApply前に正本へ追加されない。
- Entity、Node、Story Bible内タブ、制作モードの切替で共通確認UIが表示される。
- Project新規作成・読込、復旧、Build、Undo / Redo、再読込、Tauri終了で下書きを警告なしに失わない。
- 入力が不正な場合はApplyを選択できない。

## 6. 立ち絵・Voice・Asset管理

### Character Editor

- `character`種別Assetから立ち絵を選択する。
- 表情名とAsset IDの組を追加、更新、削除する。
- 同一Character内で表情名を重複させない。
- 未使用の立ち絵と不足表情を表示する。
- 表情名は前後空白を除去し、空文字と正規化後の重複を拒否する。
- 立ち絵に指定できるAssetは`character`種別だけとし、Character適用時に全Dialogue参照も再検証する。
- Dialogueから参照中の表情を外した場合はCharacterを適用できず、不足表情として修正対象を示す。

### Story Editor

- Dialogue NodeのCharacterを選ぶと、登録済み表情だけを候補にする。
- `voice`種別AssetからVoiceを選択する。
- 現在の自由入力expressionは候補選択へ置き換え、未登録値は検証エラーにする。
- 話者を変更したとき、変更先Characterに存在しない表情は`指定なし`へ戻す。
- 表情とVoiceはどちらも任意だが、値がある場合は対応するCharacterまたはAssetに存在しなければならない。

### Asset管理

- 表示名変更はProject Commandを経由する。
- 参照中Assetは削除しない既存制約を維持する。
- 未使用Assetだけを削除可能にする。
- 元ファイル削除は復元困難なためM11では行わず、Project登録解除として扱う。
- Asset参照元をCharacter立ち絵、Scene背景、Scene BGM、Dialogue Voiceに分けて表示する。
- 登録解除は`entity.delete(asset)`を使い、Undo / Redoと自動保存の対象にする。
- 登録解除してもProjectフォルダ内の元ファイルと生成済みサムネイルは削除しない。

### M11B-1受け入れ条件

- Character Editorで表情名と既存`character` Assetの組を追加、変更、削除できる。
- 空の表情名、重複表情、異なる種別または存在しないAsset参照をProject Commandが拒否する。
- Dialogue Editorで話者ごとの登録済み表情と既存`voice` Assetを選択でき、未登録表情を保存できない。
- Assetの表示名変更と未使用Assetの登録解除が共通編集履歴へ記録される。
- 参照中Assetの登録解除はUIとProject Commandの両方で拒否され、参照元を確認できる。
- Asset登録解除後もOS上の元ファイルは残る。

## 7. 複製と検索

### Scene複製

- Scene IDと全Node IDを新規生成する。
- Scene内Choice IDも新規生成する。
- 複製元Scene自身を指す遷移は複製先Sceneへ置き換える。
- 外部Sceneへの遷移は維持する。
- Story BibleのScene Noteは既定では複製せず、確認で選べるようにする。
- `story.scene.duplicate` Commandは複製元ID、複製先Scene ID、Node ID対応表、親Node IDを含むChoice ID対応表を受け取る。ID生成結果をCommandへ含め、同じCommandの検証結果を決定的にする。
- ID対応表の不足、余分なID、重複、既存IDとの衝突をCommand境界で拒否する。
- 複製先は複製元の直後へ挿入し、タイトルは既存Scene名と衝突しない`<元タイトル> のコピー`、`<元タイトル> のコピー 2`の順で生成する。
- Scene Noteも複製する場合はProjectとStory Bibleを一つのSnapshotとして確定し、Undo 1回で両方を戻す。

### Node複製

- Node IDを新規生成する。
- Choice NodeではChoice IDも新規生成する。
- 遷移先、条件、効果、Asset参照は維持する。
- `story.node.duplicate` CommandはScene ID、複製元Node ID、複製先Node ID、Choice ID対応表を受け取る。
- 複製先Nodeは複製元の直後へ挿入する。
- 複製前にSceneまたはNodeの未適用下書きがある場合は共通離脱確認を行い、Apply後の正本または既存の正本だけを複製する。

### 横断検索

検索対象:

- Character名、概要、特徴
- Scene名
- Dialogue、Narration、Choiceの本文
- Variable名、説明
- Story Bible名、本文、タグ

検索文字列は前後空白と大文字小文字を正規化し、空白区切りの各語が対象内にすべて含まれる場合に一致とする。空文字では結果を表示せず、最大80件までをProject内の安定した順序で表示する。

検索結果は対象Editor、Entity、Scene内Node、Story Bible内タブを示し、選択すると対応位置を開く。未適用下書きがある場合は離脱確認を先に行い、Stayでは現在位置を維持する。

- Characterは名前、概要、特徴を一つの結果として検索する。
- Scene名はScene結果、Dialogue、Narration、Choice本文はNode結果として検索する。
- Variableは名前と説明を一つの結果として検索する。
- Story Bible Entryは名前、概要、詳細、タグを検索する。
- 人物補足とシーン補足は本文、タグ、関連するCharacter名またはScene名を検索し、対応タブを開く。
- 検索は上部の検索ボタンまたは`Ctrl+K`で開き、結果には種別、所属、本文抜粋を表示する。

### M11B-2受け入れ条件

- Scene複製でScene、全Node、全ChoiceのIDが再生成され、自己遷移だけが複製先へ向き、外部参照とAsset・変数参照は維持される。
- Node複製でNodeと配下ChoiceのIDだけが再生成され、遷移先、条件、効果、Asset参照は維持される。
- 不完全または衝突するID対応表はProject Commandが拒否し、元Projectを変更しない。
- Scene Noteを複製するか確認でき、複製する場合はProjectとStory Bibleが同じ履歴エントリーへ記録される。
- 横断検索からCharacter、Scene、Node、Variable、Story BibleのEntry・人物補足・シーン補足を開ける。
- 検索結果の選択と複製の前に共通下書き保護が働き、Stayでは現在の下書きと選択位置を維持する。
- Scene・Node複製とScene Note複製をUndo / Redoできる。

## 8. Project Schema v2とJump Node

### Schema方針

- `PROJECT_SCHEMA_VERSION`を2へ更新する。
- Rust型、TypeScript型、`schemas/project-v2.schema.json`、サンプルProject、テストfixtureを一括更新し、v1 Schemaを現行の共有Schemaとして残さない。
- OSからProjectを開く時は、v1を含む非対応版を`UNSUPPORTED_SCHEMA_VERSION`として拒否し、検出した版と対応版をエラーへ含める。
- v1からv2への自動移行は実装しない。
- 非対応版を部分的に読み込んだり、自動保存で上書きしたりしない。

### Jump Node

```ts
interface JumpNode {
  id: string;
  type: "jump";
  targetSceneId: SceneId;
}
```

- Jump到達時に対象Sceneの先頭へ遷移する。
- 遷移後は先頭にあるCommandまたはJumpの自動実行を継続し、Jump自体はRuntime履歴へ追加しない。
- 対象Sceneが空なら、そのSceneの暗黙終了として扱う。
- CommandとJumpを合わせて1回の安定化につき1,000 Nodeまで自動実行し、自己Jumpや循環Jumpは`AUTOMATIC_STEP_LIMIT`で停止する。
- 遷移先Sceneは必須で、削除済みSceneを参照できない。
- Jump Nodeより後ろのNodeは実行されないためInspectorで警告する。
- Scene削除時はChoiceとJumpの両方からの参照を検査する。
- Scene複製時は複製元自身を指すJumpも複製先Sceneへ置き換え、外部Sceneを指すJumpは維持する。
- 到達可能性とEnding到達性は、Jump以前にあるChoiceとJumpを辺として扱い、Jumpより後ろのNodeを経路として扱わない。
- Story EditorではJumpを追加でき、Project内のSceneから遷移先を選択できる。自己Jumpも編集可能だが、Runtimeの循環保護とInspectorの終了経路警告の対象になる。

### M11C-1受け入れ条件

- 新規作成、サンプル、保存済みProjectが`schemaVersion: 2`になり、Rust・TypeScript・共有Schemaの契約が一致する。
- v1 Projectは移行や上書きを行わず、OS読込境界で`UNSUPPORTED_SCHEMA_VERSION`として拒否される。
- Story EditorからJumpを追加・編集でき、存在しない遷移先はProject CommandとRust検証の両方で拒否される。
- RuntimeはJump先Sceneの先頭へ遷移し、Command / Jumpの連鎖、空Scene、循環上限を一貫して処理する。
- Scene削除はChoiceまたはJumpから参照されている場合に拒否される。
- Scene複製は自己Jumpだけを複製先へ向け直す。
- InspectorはJumpを到達可能性とEnding到達性へ含め、Jump以降の到達不能Nodeを警告する。
- Schema生成、TypeScript / Rust検査、単体テスト、製品ビルドと実画面確認が完了する。

## 9. 安全な選択シーンプレビュー

- Story Editorから選択Sceneをプレビュー対象に指定できる。
- すべてのVariableをProjectの初期値へ戻す。
- 対象Sceneの`nodeIndex = 0`から開始する。
- Projectの正式な`startSceneId`は変更しない。
- Runtime SaveやGame.exeの進行へ影響させない。
- Node途中開始、任意の変数注入、演出状態注入は行わない。
- `createRuntimeStateFromScene(project, sceneId)`をEditor専用の開始境界とし、正式な`createRuntimeState(project)`は従来どおり`startSceneId`だけを使用する。
- Sceneプレビュー要求はProjectへ保存しない一時UI状態とし、同じSceneを続けて要求しても毎回初期状態から再開する。
- Sceneプレビュー中はQuick Save / Loadを無効にし、終了画面の「最初から」は同じ対象Sceneから再開する。
- Project変更時は通常プレビューと同様にRuntime Stateを破棄する。
- 未適用のScene下書きがある場合は共通のApply / Discard / Stayを経由し、正本に存在しない新規SceneはApply前にプレビューできない。
- 対象Sceneが存在しない場合は`SCENE_MISSING`として開始せず、正式な開始Sceneへ暗黙にフォールバックしない。

### 選択Sceneプレビュー受け入れ条件

- Story Editorの選択Sceneから先頭プレビューを開始できる。
- Variable、履歴、Node位置は毎回初期状態になり、先頭のCommand / Jumpも通常Runtimeと同じ規則で処理される。
- Sceneプレビューの開始・進行・ResetでProject、`startSceneId`、Quick Save、Game.exeの状態を変更しない。
- 下書き保護と存在確認を回避してプレビューできない。
- 正式な「プレビュー開始」とQuick Loadは従来どおりProjectの`startSceneId`を使用する。

## 10. Project基本設定とOSプレイヤー設定

### M11のProject基本設定

Projectへ保存する項目:

- タイトル
- 説明
- ゲーム幅・高さ
- 既定テキスト速度
- ウィンドウタイトル

作品設定を独立した制作モードとして表示し、未適用下書き保護を登録する。

- タイトルと説明は`project.rename`、表示設定は`settings.update`を使用する。
- `project.rename`は後方互換を保ったまま任意の`description`を受け取れるようにし、説明が指定された場合だけ更新する。
- UIのApplyでは両CommandをProjectのCloneへ順番に検証し、すべて成功した場合だけ正本へ反映する。
- 一回のApplyは共通編集履歴の一件とし、Undo / Redoと自動保存の対象にする。
- タイトル、説明、ウィンドウタイトルは前後空白を除去する。
- タイトルとウィンドウタイトルは必須、幅・高さは正の整数、テキスト速度は0以上の有限値とする。
- `locale`はM11では表示・変更せず、現在値を維持する。
- Project切替、制作モード切替、Undo / Redo、Build、再読込、終了では他Editorと同じApply / Discard / Stayを使用する。

### Project基本設定受け入れ条件

- タイトル、説明、ゲーム幅・高さ、既定テキスト速度、ウィンドウタイトルを一画面で閲覧・編集できる。
- 不正値はApplyできず、Project Command境界でも拒否される。
- Apply途中のCommandが失敗してもProjectを部分更新しない。
- 一回のApplyをUndo / Redo一回で戻し、再適用できる。
- Project JSONとBuildへ設定が反映され、OSプレイヤー設定は混在しない。

### M12のOSプレイヤー設定

Projectへ保存しない項目:

- BGM、Voice、SE音量
- Auto待機時間
- Skip方針
- 全画面状態

これらはTauriのOSアプリデータ領域へ保存し、作品IDで名前空間を分ける。作品フォルダ、Project JSON、Game.exe配布フォルダには含めない。

## 11. 実装単位

### M11A-1 共通編集履歴

実装済み。

- Snapshotと履歴ドメイン
- 共通Dispatcher
- AI Undo統合
- Undo / Redo UIとショートカット
- 保存連携と単体テスト

### M11A-2 下書き保護

実装済み。

- dirty契約
- 共通確認UI
- 各Editorへの適用
- beforeunloadとTauri終了確認

### M11B-1 Asset割当

実装済み。

- Character Portrait Editor
- Dialogue expression / Voice選択
- Asset表示名変更と登録解除

### M11B-2 複製・検索

実装済み。

- [x] Scene / Node複製Command
- [x] ID再生成と参照維持
- [x] Scene Noteを含む原子的な複製
- [x] 横断検索IndexとUI
- [x] 下書き保護を経由するEditor・Entity移動

### M11C-1 Schema v2 / Jump

- [x] Rust / TypeScript型と共有Schema v2
- [x] v1拒否とv2読込
- [x] CommandとScene削除・複製の参照整合性
- [x] RuntimeのJump遷移と循環保護
- [x] Inspectorの到達判定と後続Node警告
- [x] Story EditorのJump追加・編集
- [x] 自動テスト、製品ビルド、実画面確認

### M11C-2 プレビュー・設定

- [x] Editor専用Scene開始境界とRuntimeモード
- [x] Story EditorのSceneプレビュー操作と下書き保護
- [x] Project基本設定Editor
- [x] Project基本情報・表示設定の原子的Command適用
- [x] 共通履歴、Undo / Redo、自動保存
- [x] 自動テスト、製品ビルド、実画面確認

## 12. テスト方針

### Domain

- Project Command、Story Bible Command、AI一括変更の履歴追加
- Undo / Redoの順序、Redo破棄、100件上限、入力非破壊
- Project削除とStory Bible reconcileの一括Undo
- 複製時のID再生成と参照維持
- 不正な複製ID対応表の拒否と入力非破壊
- 横断検索の複数語、大小文字、結果上限、Editor移動先
- Jumpの参照検証

### UI

- 入力欄内UndoとStudio Undoの競合防止
- Apply / Discard / Stay
- Entity、Mode、Project切替、Build、終了時の下書き保護
- Portrait、expression、Voice割当
- 検索結果から対象Editorを開く
- 選択Sceneプレビューで正式な開始Sceneを変更しない

### Runtime / Inspector

- Jump遷移
- Jumpを含む到達可能性とEnding到達性
- 選択Scene開始時の変数初期化
- v1拒否とv2読込

### 完了コマンド

- `pnpm check`
- `pnpm test`
- `pnpm build`
- `cargo fmt --manifest-path src-tauri/Cargo.toml --check`
- `cargo check --manifest-path src-tauri/Cargo.toml`
- `cargo test --manifest-path src-tauri/Cargo.toml`
- Schema再生成後に差分が残らない

## 13. M11完了条件

- Project、Story Bible、AI変更をUndo / Redoできる。
- 未適用下書きを警告なしに失う経路がない。
- 立ち絵表情とVoiceを既存Assetから設定できる。
- SceneとNodeを安全に複製・検索できる。
- Jumpで通常のScene遷移を作れる。
- 選択Sceneの先頭から安全にプレビューできる。
- Project基本設定を編集できる。
- 実画面で編集、Undo、Redo、離脱確認、再保存を確認する。
