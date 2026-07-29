# フェード・待機・Auto / Skip連携設計 v0.1

## 1. 対象

M13A-3では、M13A-1 / M13A-2のStage基盤の上に、時間付き画面演出と再生モード連携を追加する。

- 画面フェードアウト / フェードイン
- 待機（Wait）
- Editor PreviewとGame Runtimeで一致する時間付きStage実行
- Auto / Skipと非同期演出の連携
- Runtime Save version 2でのフェード終端状態の保存と復元

次はM13A-3に含めない。

- 立ち絵ごとの著者指定アニメーション時間
- 背景クロスフェード、ワイプ、パーティクル等の高度トランジション
- BGM / SEのフェード時間や再生秒位置の保存
- フェード途中・待機途中の中間状態のSave

立ち絵の位置変更はM13A-2どおり即時反映とし、著者指定の時間は`fade`と`wait`に限定する。

## 2. Projectモデル

### 2.1 Stage Action

```ts
type StageAction =
  // 既存Action
  | { type: "fade.out"; durationMs: number }
  | { type: "fade.in"; durationMs: number }
  | { type: "wait"; durationMs: number };
```

全Actionはexact shapeとする。未知field、必須field欠落、非整数、範囲外をTypeScript Project Command、Rust保存境界、共有Schemaで拒否する。

- `durationMs`は整数とする。
- `fade.out` / `fade.in`の`durationMs`は`0`以上`10_000`以下。
- `wait`の`durationMs`は`0`以上`60_000`以下。
- `0`は即時完了として扱う。
- Editorの既定値はfade `500`、wait `1_000`とする。

Projectの`schemaVersion`は2を維持する。加算変更として既存Projectをそのまま読める。

### 2.2 検証・検索・複製

- fade / waitはAssetやCharacterを参照しない。
- Project検索はAction名と`durationMs`を対象にする。
- Node / Scene複製ではActionをそのまま維持する。
- Undo / Redo、未適用draft、Apply契約は既存Stage Nodeと同じ。

## 3. Runtimeモデル

```ts
type ScreenFadeState = "clear" | "black";

interface RuntimePresentationState {
  backgroundAssetId?: AssetId;
  bgmAssetId?: AssetId;
  portraits?: RuntimePortraitState[];
  screenFade?: ScreenFadeState;
}
```

- `screenFade`省略と`"clear"`は同じ意味（画面クリア）。
- `"black"`は画面全体が黒く覆われた終端状態。
- フェードアニメーションの途中opacityはUI一時状態であり、`presentation`へ保存しない。
- `completeRuntimeStage`完了後だけ終端状態を書き込む。

### 3.1 Scene遷移

Choice / Jump / BranchによるScene遷移では、背景・BGM・立ち絵の既存初期化規則を維持しつつ、直前の`screenFade`終端状態だけを引き継ぐ。

- fade out → Scene遷移 → fade in の連続を可能にする。
- Runtime開始とRestartでは`screenFade`を省略（clear）へ戻す。

### 3.2 Stage実行意味

- `fade.out`: 現在のoverlayから黒へ`durationMs`かけて遷移し、完了後に`screenFade: "black"`を設定してNodeを進める。
- `fade.in`: 現在のoverlayから透明へ`durationMs`かけて遷移し、完了後に`screenFade`を削除してNodeを進める。
- `wait`: `durationMs`待った後、presentationを変えずNodeだけを進める。
- 既に黒の状態で`fade.out`、既にclearの状態で`fade.in`でも、指定時間を待ってから進める冪等操作とする。

Editor PreviewとGame Runtimeは既存のStage key / generation guardの下で次を行う。

1. Stage frameを検出したら一度だけ処理を開始する。
2. 必要ならoverlay表示を開始する。
3. 解決済みの待ち時間だけ待機する。
4. generationとStage keyを再検証してから`completeRuntimeStage`を一度だけ呼ぶ。
5. Project切替、Reset、Load、unmount後に古いタイマーがStateへ書き戻してはならない。

手動クリックまたは進む操作は、進行中のfade / waitの残り時間を打ち切り、終端状態へ即時完了してよい。

## 4. Auto / Skip連携

Stage frameは本文Frameではないが、Choice / EndingのようなSkip境界ではない。Stageは自己完了し、Auto / Skipは次の本文Frameで再開する。

```ts
function resolveStageDurationMs(
  durationMs: number,
  mode: RuntimePlaybackMode,
): number {
  return mode === "skip" ? 0 : durationMs;
}
```

- Auto中のfade / waitは著者指定の`durationMs`を尊重する。
- Skip中のfade / waitは`0 ms`として即時完了し、物語を止めない。
- `decidePlayback`はStage frameでAuto / Skipを停止させない。Skip境界はChoiceとEndingだけとする。
- メニュー、Runtimeライブラリ、Player Settings、非表示画面では既存どおり再生タイマーを止め、進行中Stageの完了判定もgeneration cancelで破棄する。
- AutoとSkipの排他、既読台帳、未読Skip設定はM12B-2の契約を維持する。
- SEなど既存の即時Stageは従来どおり処理し、Skipでも二重実行しない。

## 5. UI

### 5.1 Story Editor

- 演出種別に「フェードアウト」「フェードイン」「待機」を追加する。
- `durationMs`をミリ秒入力でき、範囲外はApply不能にする。
- Node要約は`フェードアウト: 500ms`のように時間を含める。

### 5.2 Runtime表示

- 黒overlayを背景・立ち絵の上、Dialogue / 選択肢 / footer / 操作UIの下へ置く。
- Endingカードなど全面メッセージはoverlayより前でも、黒終端状態は視覚的に維持する。
- fade中はCSS transitionまたは同等の連続変化でopacityを更新する。
- Skip中はtransitionを無効化し、終端状態へ即時反映する。

## 6. Runtime Save境界

Runtime Save Envelopeはversion 2を維持する。

- 保存対象は正規化済み終端状態だけとする。`screenFade: "black"`を保存し、clearは省略してよい。
- 進行中のfade / waitを指す未完了Stage Stateは、既存の未処理Stage拒否契約どおり保存しない。
- Load時は`screenFade`が`"clear"`または`"black"`以外なら拒否する。未知fieldも拒否する。
- Editor Save、Game Save、Browser gateway、Rust storageで同じ意味を維持する。

## 7. 受け入れ条件

- `fade.out` / `fade.in` / `wait`のexact shapeと`durationMs`範囲検証がTypeScript、Rust、共有Schemaで一致する。
- fade完了後の`screenFade`終端状態がEditor PreviewとGame Runtimeで一致する。
- Scene遷移で`screenFade`を維持し、背景・BGM・立ち絵の既存初期化を壊さない。
- Autoは指定時間を待ち、Skipはfade / waitを即時完了して次の本文へ進む。
- SkipがStageで停止せず、Choice / Endingだけを境界とする。
- 手動進行でfade / waitを打ち切れる。
- Runtime Save version 2で黒終端状態を往復でき、進行中Stageを保存しない。
- Apply、Discard、Undo、Redo、Node複製、検索を回帰テストで確認する。
- Project Schema生成後に意図しない差分がなく、全TypeScript / Rust検証とFrontend Buildが成功する。

## 8. 実装結果

- Stage Actionへ`fade.out` / `fade.in` / `wait`を追加し、TypeScript Project Command、Rust保存境界、共有Schemaでexact shapeと時間範囲を検証した。
- Runtime Presentationへ`screenFade`終端状態を追加し、fade完了後だけ保存・復元する契約にした。
- Choice / Jump / Branch遷移では`screenFade`だけを引き継ぎ、背景・BGM・立ち絵の既存初期化を維持した。
- Autoは指定時間を尊重し、Skipは時間付きStageを即時完了する。StageはSkip境界にしない。
- Editor PreviewとGame Runtimeで黒overlay、手動打ち切り、既存Stage guardを共有した。
- Story Editorへフェード／待機の編集UIと要約、検索対象を追加した。
