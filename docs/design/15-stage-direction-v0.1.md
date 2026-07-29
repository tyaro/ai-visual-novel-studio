# 演出状態基盤設計 v0.1

## 1. 対象

M13A-1では、物語の進行と演出状態を安全に同期するため、次を実装する。

- SE Assetの登録、参照検証、成果物への収集
- 背景設定、BGM開始、BGM停止、SE再生を表すStage Node
- Runtime Stateへの背景・BGM状態の保持
- Editor PreviewとGame RuntimeでのStage Node実行
- Runtime Save version 2での演出状態復元

次はM13A-1に含めない。

- 複数立ち絵、立ち位置、表情変更、表示、退場
- フェード、待機、トランジション時間
- BGMとSEの再生秒位置の保存

これらは演出状態基盤の受け入れ後にM13A-2、M13A-3として追加する。

M13A-2の複数立ち絵、位置、表情、表示、退場の契約は
`docs/design/16-multiple-portraits-v0.1.md`で定義する。
M13A-3のフェード、待機、Auto / Skip連携の契約は
`docs/design/17-fade-wait-v0.1.md`で定義する。

## 2. Projectモデル

### 2.1 Asset

`AssetType`へ`se`を追加する。SEはBGM、Voiceと同じ音声拡張子を受け付け、Project内の`assets/se`へ取り込む。

### 2.2 Stage Node

Story Nodeへ次を追加する。

```ts
interface StageNode {
  id: string;
  type: "stage";
  action: StageAction;
}

type StageAction =
  | { type: "background.set"; assetId: string | null }
  | { type: "bgm.play"; assetId: string }
  | { type: "bgm.stop" }
  | { type: "se.play"; assetId: string };
```

1 Nodeは1 Actionだけを持つ。これにより、複製、順序、Undo / Redo、エラー位置、将来のfade / wait追加をNode単位で扱える。

Project Schemaは加算変更としてversion 2を維持する。Rust型を正とし、共有Schemaを再生成する。

### 2.3 検証

- `background.set`は`background` Assetまたは`null`だけを受け付ける。
- `bgm.play`は`bgm` Assetだけを受け付ける。
- `se.play`は`se` Assetだけを受け付ける。
- Asset IDの空文字、欠損参照、種別違いをTypeScript Project CommandとRust Project保存境界の両方で拒否する。
- Stage Nodeが参照するAssetは使用中とみなし、登録解除を拒否する。
- Stage Nodeは既存のScene upsertとNode / Scene複製経路を使い、共通Undo / Redoの対象にする。
- Story Editorの未適用draftは正本を直接変更せず、Apply時だけProject Commandを発行する。Discard / Stay契約を維持する。

## 3. Runtimeモデル

Runtime Stateへ必須の演出状態を追加する。

```ts
interface RuntimePresentationState {
  backgroundAssetId?: string;
  bgmAssetId?: string;
}

interface RuntimeState {
  // 既存項目
  presentation: RuntimePresentationState;
}
```

SEは一過性イベントであり`presentation`へ保存しない。Player Settingsにも演出状態を保存しない。

### 3.1 Scene既定値と優先順位

Runtime開始時、選択肢、Jump、Branchで別Sceneへ遷移した時に、遷移先Sceneの`backgroundAssetId`と`bgmAssetId`を`presentation`へ反映する。

- Sceneの値がある場合は、そのAssetへ設定する。
- Sceneの値が`undefined`の場合は、背景をclear、BGMをstopとして扱う。
- 遷移後、そのScene内で実行されたStage Nodeが既定値を上書きする。
- 以後のRuntime表示はSceneを直接参照せず、`presentation`だけを参照する。

これにより、Sceneへ戻った時はScene既定値から再開し、同一Scene内のStage演出はNode順で決定される。

### 3.2 Stage frame

`RuntimeFrame`へ`stage`を追加する。`getRuntimeFrame`はStage Nodeで停止し、Actionを返す。

純粋関数`completeRuntimeStage(project, state)`は、現在のStage Actionを再検証し、背景またはBGMの永続状態を更新してNodeを1つ進める。SE Actionは永続状態を変更せずNodeだけを進める。

Editor PreviewとGame Runtimeは次の順でStage frameを処理する。

1. `sceneId + nodeId`の実行キーと処理中guardを確認する。
2. 必要なAsset URLを解決する。
3. BGMまたはSEの再生を開始する。背景とBGM停止は即時に適用する。
4. 成功または安全な失敗処理の後、`completeRuntimeStage`を一度だけ呼ぶ。
5. 次のframeを表示する。

実行済みキーと処理中guardにより、Svelteの再評価、設定変更、親再描画によるSE二重再生とNode二重進行を防ぐ。

### 3.3 音声失敗時の安全動作

Asset URLの欠損、Audioのload失敗、`play()`拒否は物語全体を停止させない。短い利用者向け警告を表示し、内部パス、例外文字列、技術詳細は表示しない。Stage Nodeは安全に完了して次へ進む。

BGM復元では曲と再生有無を復元するが、再生秒位置は保証しない。

## 4. Runtime Save境界

Runtime Save Envelopeはversion 2へ更新する。version 1は`presentation`を推測せず、ロード不可のinvalid slotとして扱う。

- Editor SaveはProject配下の`.runtime/saves`を維持する。
- Game SaveはOSアプリデータ領域を維持する。
- 既存slotまたは他slotを削除、上書きしない。
- 一つの破損・旧version slotが他slotの一覧、保存、ロード、削除へ波及しない。
- Stage処理中はQuick Saveと手動Saveを無効化または拒否する。
- Action完了後の正規化済みRuntime Stateだけを保存する。
- 現在位置が未処理Stage Nodeを指すStateはRust、ブラウザー保存、resumeの各境界で拒否し、SEをロード後に再実行しない。
- Load時は`presentation`の背景・BGM参照もProjectと照合する。

ブラウザー開発用gatewayもversion 2 Envelopeを明示し、Rust境界と同じ旧version拒否契約にする。

## 5. UI

Story EditorでStage Nodeを作成、編集、削除、複製できる。

- Action種別を背景設定、BGM開始、BGM停止、SE再生から選ぶ。
- 背景設定は背景Assetまたは背景解除を選ぶ。
- BGM開始はBGM Assetを選ぶ。
- BGM停止はAsset選択を表示しない。
- SE再生はSE Assetを選ぶ。
- 型別選択肢には該当Assetだけを表示する。

Asset管理はSEを一覧、絞り込み、取込、名称変更、未使用時の登録解除の対象にする。

Runtimeの警告は画面内へ短く表示し、次のStage処理成功時またはRuntime再開始時に解消する。

## 6. 受け入れ条件

- SE Assetを登録し、Stage Nodeで参照し、Build成果物へ含められる。
- 背景設定、背景解除、BGM開始、BGM停止、SE再生がEditor PreviewとGame Runtimeで動作する。
- SEはPlayer SettingsのSE音量を使い、一つのStage Nodeにつき一度だけ再生を開始する。
- Scene開始とChoice / Jump / Branch遷移でScene既定背景・BGMを初期化する。
- 同一SceneのStage Nodeが既定値を上書きし、連続Stage Nodeを順に処理する。
- Save / Load後に背景とBGMの曲・停止状態を復元する。
- Stage処理中の未確定Stateを保存しない。
- 旧version、破損、欠損参照、Asset種別違いを安全に拒否し、他slotへ影響させない。
- Stage NodeのApply、削除、複製をUndo / Redoでき、未適用draftの離脱保護を維持する。
- Project Schema生成後に意図しない差分がなく、TypeScriptとRustの検証が一致する。
- 自動テスト、型検査、Frontend Build、Rust check / testを通過する。
