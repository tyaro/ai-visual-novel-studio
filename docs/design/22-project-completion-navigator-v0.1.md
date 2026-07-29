# 作品完成ナビゲーター設計 v0.1

## 1. 対象

M14B-1では、Projectの現在状態から作品完成までの主要段階と次の推奨操作を表示する。

- 基本設定
- 主人公
- 開始シーン
- Ending
- 試遊
- Build準備

利用者が独立した各編集機能の関係を理解し、空Projectから最初のRuntimeまで迷わず進めることを目的とする。

## 2. 対象外

- 新しいProjectフィールドまたはSchema変更
- 進捗状態のProject、Story Bible、OS領域への永続化
- 自動的なProject変更
- 新しい固定制作ガイド
- Build検査とは別の品質ルール
- Asset、演出、長編分岐をすべて完了必須にすること
- 保存によるRuntimeリセットの修正

## 3. 状態契約

ナビゲーターの状態は純粋関数で算出する。

```ts
type ProjectCompletionStepId =
  | "settings"
  | "protagonist"
  | "opening"
  | "ending"
  | "preview"
  | "build";

type ProjectCompletionStepStatus =
  | "complete"
  | "current"
  | "pending";

interface ProjectCompletionStep {
  id: ProjectCompletionStepId;
  label: string;
  description: string;
  status: ProjectCompletionStepStatus;
  actionLabel: string;
}

interface ProjectCompletionState {
  steps: ProjectCompletionStep[];
  currentStepId: ProjectCompletionStepId | null;
  completedCount: number;
  totalCount: number;
}
```

入力:

- 現在の`Project`
- 現在のEditor sessionでRuntimeを開始したかを示す一時値

出力はProjectを変更せず、同じ入力に対して決定的である。

## 4. 段階判定

### 4.1 基本設定

完了条件:

- `project.title.trim()`が空でない。
- `project.settings.windowTitle.trim()`が空でない。
- game width / heightが正の整数である。

空Project作成時の既定値で完了してよい。ここでの完了は「初期値を含む有効な設定がある」という意味で、利用者が十分な作品説明を書いたことは意味しない。

操作:

- 作品設定モードへ移動する。

### 4.2 主人公

完了条件:

- `role === "protagonist"`のCharacterが1件以上ある。

操作:

- 未完了時は制作アシストへ移動し、既存の`protagonist`固定ガイドを開始する。
- 完了時はキャラクターモードへ移動する。

### 4.3 開始シーン

完了条件:

- `story.startSceneId`が非nullである。
- 同じIDのSceneがProject内に存在する。

操作:

- 未完了時は制作アシストへ移動し、既存の`openingScene`固定ガイドを開始する。
- 完了時はストーリーモードで開始Sceneを開く。

### 4.4 Ending

完了条件:

- `analyzeBranching(project)`に到達可能なEndingが1件以上ある。

明示End Nodeと暗黙Endingを既存Runtime契約どおり同等に扱う。

操作:

- 分岐モードへ移動する。

### 4.5 試遊

完了条件:

- 現在のEditor sessionでRuntimeが1回以上開始されている。

この状態はProjectへ保存しない。Project切替時とアプリ再起動時に未完了へ戻ってよい。作品データの完成度ではなく、現在の変更を利用者が確認したかを示す。

操作:

- Runtimeプレビューパネルへスクロールし、開始ボタンへフォーカスする。
- ナビゲーター自身がRuntimeを自動開始しない。

### 4.6 Build準備

完了条件:

- `assessBuildReadiness(project).errors.length === 0`。

warningはBuild可能性を停止しない。Build時の明示確認は既存の`BuildModal`契約を維持する。

操作:

- デスクトップ版では既存Build導線を開く。
- ブラウザーデモでは既存のデスクトップ専用通知を表示する。

## 5. 現在段階

- 上記順序で最初の未完了段階を`current`とする。
- 他の未完了段階は`pending`とする。
- 完了済み段階は順序に関係なく`complete`とする。
- すべて完了した場合は`currentStepId`を`null`とし、「最小構成の確認完了」を表示する。

Build準備が先に満たされていても、試遊が未完了なら試遊を現在段階とする。

## 6. UI

制作モードタブの下へ、全モード共通のコンパクトなナビゲーターを配置する。

```text
作品完成ガイド                         4 / 6
[✓ 基本設定] [✓ 主人公] [✓ 開始] [✓ Ending] [● 試遊] [○ Build]
次はRuntimeで最初からEndingまで確認します。        [試遊へ]
```

- `nav`または名前付き`section`として支援技術から識別できるようにする。
- 色だけでなく、完了`✓`、現在`●`、未完了`○`を併記する。
- 各段階はボタンとし、対応する既存画面へ移動できる。
- 現在段階の説明と主操作を1つ表示する。
- 1280 × 720で段階ボタンが複数行になっても横スクロールを要求しない。

## 7. 遷移と下書き保護

- 編集モード移動は既存`changeEditorMode`を使い、Draft Guardを維持する。
- 固定ガイド開始前にも制作アシストへの遷移を要求する。
- 下書き保護ダイアログで「留まる」を選んだ場合、ガイド開始や画面移動を行わない。
- Project切替時はRuntime試遊済み状態をリセットする。
- ナビゲーター操作でProject Commandを生成しない。

固定ガイド開始はモード遷移完了後に行う必要がある。Draft Guardがある場合は、既存`requestDraftTransition`の`proceed`内で開始する。

## 8. Runtime連携

`RuntimePreview`はRuntime状態の有無を親へ通知する。

```ts
onactivitychange(active: boolean): void
```

- Runtime開始またはScene Preview開始で`true`。
- Project切替またはProject変更によるRuntimeリセットで`false`。
- Saveによる`updatedAt`変更で`false`になる挙動はM14B-1では変更しない。M14B-3では`docs/design/29-runtime-preview-continuity-v0.1.md`に従い、内容未変更の保存後も`true`を維持する。

親はこの一時値をナビゲーターへ渡す。Runtime内部状態そのものをナビゲーターへ公開しない。

## 9. テスト

純粋関数:

- 空Projectでは基本設定だけが完了し、主人公が現在段階になる。
- 主人公追加後は開始シーンが現在段階になる。
- 開始Sceneと到達可能Ending追加後は試遊が現在段階になる。
- Runtime開始後はBuild準備または次の未完了段階へ進む。
- Inspector errorがある場合はBuild準備を完了にしない。
- 入力Projectを変更しない。

実画面:

- 空Projectで主人公ガイドを1操作で開始できる。
- 主人公適用後に現在段階が開始シーンへ変わる。
- 開始シーン適用後に試遊へ移動できる。
- Runtime開始後に試遊が完了表示になる。
- 各編集モードへの移動でDraft Guardが維持される。

## 10. 受け入れ条件

- 空Projectで最初の推奨作業が表示される。
- 作業完了に応じて推奨項目が決定的に変化する。
- 各段階から対応する既存画面へ1操作で移動できる。
- AI Providerがなくても主人公、開始シーン、試遊まで進められる。
- 進捗のためにProjectまたはProject Schemaを変更しない。
- Project変更は既存のProject Command境界を維持する。
- 判定ロジックに単体テストがある。
- `pnpm check`、`pnpm test`、`pnpm build`が成功する。
- 1280 × 720の実画面で主要導線を確認する。
