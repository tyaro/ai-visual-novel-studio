# 複数立ち絵演出設計 v0.1

## 1. 対象

M13A-2では、M13A-1のStage NodeとRuntime演出状態へ、最大3人の立ち絵を明示的に配置する機能を追加する。

- 左、中央、右の立ち位置
- 立ち絵の表示、退場、移動、表情変更
- Editor PreviewとGame Runtimeで一致する複数立ち絵表示
- Runtime Save version 2での明示立ち絵状態の保存と復元
- Character、表情、間接Asset参照の削除保護

次はM13A-2に含めない。

- フェード、待機、トランジション時間
- 立ち絵の移動アニメーション
- Stage Actionの再生秒位置や途中状態の保存

これらはM13A-3の対象とし、契約は`docs/design/17-fade-wait-v0.1.md`で定義する。

## 2. Projectモデル

### 2.1 立ち位置とStage Action

```ts
type PortraitPosition = "left" | "center" | "right";

type StageAction =
  | { type: "background.set"; assetId: AssetId | null }
  | { type: "bgm.play"; assetId: AssetId }
  | { type: "bgm.stop" }
  | { type: "se.play"; assetId: AssetId }
  | {
      type: "portrait.show";
      characterId: CharacterId;
      expression: string;
      position: PortraitPosition;
    }
  | { type: "portrait.hide"; characterId: CharacterId }
  | {
      type: "portrait.move";
      characterId: CharacterId;
      position: PortraitPosition;
    }
  | {
      type: "portrait.expression";
      characterId: CharacterId;
      expression: string;
    };
```

全Actionはexact shapeとする。未知field、必須field欠落、空ID、未知Character、不正positionをTypeScript Project Command、Rust保存境界、共有Schemaで拒否する。

`portrait.show`と`portrait.expression`の`expression`は、対象Characterの`portraits`に登録済みの表情だけを許可する。`portrait.move`と`portrait.hide`もCharacter参照は保存時に検証するが、そのCharacterが現在表示中かはRuntime動的状態なのでProject保存条件にしない。

Projectの`schemaVersion`は2を維持する。

### 2.2 削除保護

- Character削除時はDialogueだけでなく、全portrait Stage Actionの`characterId`参照も使用中とみなす。
- CharacterPortraitまたはCharacter Assetの登録解除時は、`portrait.show`と`portrait.expression`が表情経由で参照するAssetを間接参照として検出する。
- 参照表示には`stagePortrait`など立ち絵Stageと分かるkindと、Scene、Action、Character、表情を含むlabelを使う。
- Character編集で表情を削除した結果、既存のDialogueまたはportrait Stageが無効になる場合はProject全体検証でApplyを拒否する。

## 3. Runtimeモデル

```ts
interface RuntimePortraitState {
  characterId: CharacterId;
  expression: string;
  position: PortraitPosition;
}

interface RuntimePresentationState {
  backgroundAssetId?: AssetId;
  bgmAssetId?: AssetId;
  portraits?: RuntimePortraitState[];
}
```

`portraits`の省略と空配列は異なる意味を持つ。

- `undefined`: legacy mode。現在のDialogue話者を中央へ自動表示する。
- `[]`: explicit mode。Stageが立ち絵を明示管理しており、全員非表示。
- 要素あり: explicit mode。保存された位置と表情で複数人を表示する。

TypeScriptのparse、clone、saveで`portraits ?? []`のように省略を空配列へ潰してはならない。Rustは`Option<Vec<RuntimePortraitState>>`を使い、`None`だけをserializeから省略し、`Some(vec![])`は必ず`"portraits":[]`として保存する。Runtime Save Envelopeはversion 2を維持し、既存v2 Saveで`portraits`が欠けている場合はlegacy modeとして読む。

### 3.1 Scene遷移

Runtime開始時、およびChoice、Jump、BranchによるScene遷移時は`presentation.portraits`を省略し、legacy modeへ戻す。背景とBGMの既存Scene既定値処理は変更しない。

### 3.2 明示状態の更新規則

最初のportrait系Stage Actionでは、`portraits === undefined`を空の明示状態として扱う。Action結果が空でも`portraits: []`を保持する。

全Actionは進行を停止しない冪等操作とする。

- `portrait.show`: 同Characterが既にいれば指定位置へ移動し、表情を指定値へ更新する。指定位置の別Characterは退場させる。
- `portrait.hide`: 対象がいなければno-op。いれば削除する。
- `portrait.move`: 対象がいなければno-op。移動先が空なら移動し、別Characterがいれば移動先のCharacterを退場させて対象を移動する。反対側へ別Characterを勝手に動かさないlast-write-winsとする。
- `portrait.expression`: 対象がいなければno-op。いれば表情だけを更新する。

結果は常にleft、center、right順で、Characterとpositionは各一意、最大3人とする。

### 3.3 Dialogue表示互換

立ち絵表示は`src/lib/runtime/presentation.ts`の`resolveRuntimePortraits(project, state, frame)`相当の純粋な表示解決helperで決定し、Editor PreviewとGame Runtimeで共有する。legacy、explicit、Dialogue frame限定overrideをComponentへ二重実装しない。

- legacy mode: 現行どおり、Dialogue話者の指定表情、なければ先頭登録表情を中央へ表示する。
- explicit mode: `presentation.portraits`にいるCharacterだけを表示する。
- explicit modeで現在のDialogue話者が表示中なら、そのframeの描画だけ`Dialogue.expression`で表情を上書きする。
- 上書きは`presentation`を変更せず、次frameへ持ち越さない。
- explicit modeで話者が不在なら自動表示しない。Stageによるhideを尊重する。

画像を解決できない場合も位置を維持した安全なfallbackを表示する。立ち絵は背景より前、Dialogue、選択肢、footer、操作UIより後ろへ固定配置し、狭い画面でも3位置の意味を維持する。M13A-2では配置アニメーションを加えない。

## 4. Runtime検証と保存境界

Runtime Stateの`portraits`が存在する場合は次を検証する。

- 配列で、最大3件
- 各要素は`characterId`、`expression`、`position`だけを持つexact shape
- Characterとpositionの重複なし
- `left | center | right`だけを許可
- Characterが存在する
- expressionがそのCharacterへ登録済み
- expressionが参照するAssetが存在し、`character`種別である

Editor Save、Game Save、Browser gateway、Rust storage、resumeの全境界で同じ意味を維持する。未処理Stageを指すStateの保存拒否はM13A-1から維持する。

## 5. Stage実行

`completeRuntimeStage`はportrait Actionを再検証して明示状態へ純粋に適用し、Nodeを1つ進める。

Editor PreviewとGame Runtimeは`portrait.show`と`portrait.expression`で必要なCharacter Asset URLを先に解決する。失敗時は内部パスを含まない短い警告を表示し、Stageを安全に完了して物語を続行する。

Asset解決、警告、commitは既存のasset generation、runtime generation、現在のStage key guardの下で実行する。Project切替、Reset、Load、unmount後に古いPromiseがURL、警告、Runtime Stateへ書き戻してはならない。

`portrait.move`と`portrait.hide`は同期Actionだが、M13A-1のSvelte `tick()`更新境界後にgenerationとStage keyを再検証してからcommitする。連続Stage Nodeは各Nodeを一度だけ実行し、同一Sceneの次のStageで停止しない。

## 6. Editor、検索、検査

Story Editorは4 Actionを作成、編集、要約できる。

- Character選択は登録済みCharacterだけを表示する。
- 表情選択は選択中Characterの登録表情だけを表示する。
- 位置選択は左、中央、右を表示する。
- 必要なCharacterまたは表情がない場合はApply不能な安全な案内を表示する。
- portrait Actionは対象が現在表示中かどうかにかかわらず、最初の実行で`portraits ?? []`から明示管理へ入ることをEditor内で案内する。
- draftはApplyまで正本へ反映せず、Discard、Stay、Undo、Redo、Node複製契約を維持する。

Project検索はAction名、Character名、expression、positionを対象にする。InspectorとBuild readinessは静的参照不正を報告するが、move、hide、expressionの対象CharacterがRuntime上で不在なことはエラーにしない。

AI Project Command Schemaと共有Project Schemaにも4 Actionのexact shapeを追加する。

## 7. 受け入れ条件

- 4 Actionのexact shapeと参照検証がTypeScript、Rust、共有Schemaで一致する。
- show、置換、hide、moveのlast-write-wins、expression、absent no-opが純粋Runtimeテストを通る。
- `portraits: undefined`と`portraits: []`が保存、clone、resume、表示で区別される。
- Dialogueのframe限定表情上書きがEditor PreviewとGame Runtimeで一致する。
- Scene遷移でlegacy modeへ戻る。
- Runtime Save version 2で空配列を含む明示状態を往復でき、不正形状と重複を拒否する。
- Character、CharacterPortrait、間接Assetの削除保護と参照labelが働く。
- Apply、Discard、Undo、Redo、Node / Scene複製、検索、Inspectorを回帰テストで確認する。
- 連続Stageと非同期キャンセルguardを維持する。
- Project Schema生成後に意図しない差分がなく、全TypeScript / Rust検証とFrontend Buildが成功する。
