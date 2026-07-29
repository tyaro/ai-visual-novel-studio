# AI制作アシスト orchestration境界設計 v0.1

## 1. 目的

`StudioApp.svelte`に集まっている固定制作ガイド、AI相談、変更案、フォールバック、会話履歴、入力UIの責務を、Project変更の安全境界を維持したまま段階的に分離する。

このIssueは一括置換を行わない。各段階を単独で検査、実画面確認、コミットし、問題があれば直前のセーブポイントへ戻せる構成とする。

## 2. 背景

M14D-1AからM14D-1DでAsset Library、Draft transition、Studio Toolbar、制作モードタブを分離した。`StudioApp`は2,285行から1,893行へ減少したが、AI制作アシストには次が残っている。

- 12個の会話・提案・入力状態と1個の永続化queue handle
- 固定ガイド、AI要求、提案適用、失敗復旧、履歴リセットの操作
- 会話履歴のload、直列save、clear
- 制作アシスト画面の表示
- Project編集時とProject session切替時の一時状態破棄

これらは互いに関係するが、Project session、autosave、Build、Runtime Previewまで同時に分離すると、保存時のRuntime continuityを含む回帰範囲が広すぎる。M14D-1EではAI制作アシストだけを対象とし、Project sessionと保存・復旧はM14D-1Fとして別に計画する。

## 3. 不変条件

M14D-1Eの全段階で次を守る。

1. AIと固定ガイドがProjectを直接変更しない。
2. 未適用提案は既存`previewAiProposal`でProject Commandを試適用する。
3. 利用者がApplyした提案だけを、親`StudioApp`の既存`applyProjectTransition`へ渡す。
4. 提案ApplyはUndo／Redo履歴とautosaveを維持する。
5. 提案payload、Guided Workflow途中状態、AI failure recovery、context selectionは永続化しない。
6. 変更案のassistant messageはApply／Discardが確定するまで会話履歴へ保存しない。
7. AI失敗時も送信済みuser messageは履歴に残し、再試行で重複追加しない。
8. 手動Project編集、Undo／Redo、Project切替、会話リセットで古い提案と復旧要求を破棄する。
9. Project切替後は制作ガイドを既定とし、選択contextと入力draftを破棄する。
10. API資格情報、ローカルpath、Project全体の一時snapshotを会話履歴へ保存しない。
11. 保存処理とRuntime Project revisionの実装を変更しない。
12. Project Schema、Gateway interface、Rust永続化形式を変更しない。

## 4. 現在の依存関係

| 責務 | 入力 | 出力・副作用 |
| --- | --- | --- |
| 固定ガイド | Project、回答draft、workflow state | Chat message、未適用proposal |
| AI要求準備 | Project、Story Bible、context selection、会話 | `GenerateAiProposalRequest` |
| AI要求実行 | request、AI Gateway | proposalまたはfailure recovery |
| 提案preview | Project、proposal | `AiProposalPreview` |
| 提案確定 | pending proposal、利用者選択 | 親のProject transition、Chat message確定 |
| 会話履歴 | Project session、messages、Project Gateway | load、直列save、clear |
| Project編集連携 | Project transition | 古いproposal、failure、guided stateの破棄 |
| Session切替連携 | Project session | greeting／履歴復元、一時状態reset |

Project変更は提案確定の1か所だけに限定されている。この出口を親に残すことを、分離後の主要な安全境界とする。

## 5. 目標構成

```text
StudioApp
  ├─ Project / Story Bible / Session / AI config
  ├─ applyProjectTransition
  ├─ notify / confirmation
  └─ AssistantWorkspace
       ├─ AssistantSessionCoordinator
       │    ├─ transient state
       │    └─ atomic state operations
       ├─ AssistantLifecycleCoordinator
       │    ├─ guided workflow
       │    ├─ AI request / retry / fallback
       │    └─ proposal lifecycle
       ├─ ChatHistoryCoordinator
       │    └─ load / ordered save / clear
       └─ AssistantWorkspace
            └─ display / input / actions
```

`AssistantWorkspace`と各Coordinatorは実Projectを直接確定しない。Apply時は次の値を親へ返す。

```ts
interface ApplyAssistantProposal {
  label: string;
  nextProject: Project;
  notification: string;
}
```

親はこの値を既存`applyProjectTransition(label, nextProject, true)`へ渡す。

## 6. Assistant Session state

状態を個別変数ではなく1つのsnapshotとして扱う。

```ts
interface AssistantSessionState {
  mode: "guide" | "ai";
  draft: string;
  messages: ChatMessage[];
  guidedWorkflow: GuidedWorkflowSession | null;
  inlineError: string;
  failureRecovery: AiFailureRecovery | null;
  pendingProposal: {
    preview: AiProposalPreview;
    messageId: string;
  } | null;
  aiBusy: boolean;
  chatHistoryBusy: boolean;
  storyBibleContextSelection: StoryBibleContextSelection;
  projectFocusSelection: ProjectFocusSelection;
}
```

`pendingProposal`とmessage IDを同一objectにまとめ、片方だけが残る不整合を型で防ぐ。

CoordinatorはSvelte readable storeとして公開し、外部から任意のobject代入を許可しない。入力draftとcontext selectionは明示的なsetterで更新する。

状態操作は次の分類に分ける。

- 表示入力: draft、mode、context selection
- 会話: replace、append、settle pending message
- Guided: start、advance、cancel
- Proposal: present、discard、take for Apply
- Failure: begin request、fail、retry準備、dismiss
- Lifecycle: clear transient、reset for Project、snapshot／restore

## 7. 会話履歴境界

`ChatHistoryCoordinator`はProject Gatewayの会話履歴操作だけを担当する。

- load
- save queue
- flush
- clear and seed greeting

公開する値と操作:

```ts
interface ChatHistoryTarget {
  rootPath: string;
  projectId: string;
  projectTitle: string;
}

type ChatHistoryOperationResult =
  | { ok: true }
  | { ok: false; error: unknown };

interface ChatHistoryLoadResult {
  target: ChatHistoryTarget;
  messages: ChatMessage[];
  loadError?: unknown;
  seedSaveError?: unknown;
}

interface ChatHistoryCoordinator {
  load(target: ChatHistoryTarget): Promise<ChatHistoryLoadResult>;
  queueSave(
    target: ChatHistoryTarget,
    messages: readonly ChatMessage[],
  ): Promise<ChatHistoryOperationResult>;
  flush(): Promise<void>;
  reset(
    target: ChatHistoryTarget,
    messages: readonly ChatMessage[],
  ): Promise<ChatHistoryOperationResult>;
}
```

`load`は保存済み履歴、またはProject名を含むgreetingを必ず返す。load自体の失敗と、空履歴をgreetingで初期保存する処理の失敗は別fieldで返し、呼出元が既存の通知文言を選べるようにする。`queueSave`と`reset`はrejectを外へ残さず判別可能な結果を返す。これにより、UIが結果を意図的に処理しつつ、未処理のPromise rejectionを発生させない。

契約:

1. saveは呼出順に直列化する。
2. 直前のsave失敗後も後続saveを実行する。
3. 保存するmessagesはqueue投入時にclone、trimする。
4. Project root pathとProject IDを各jobへ固定する。
5. load結果は呼出元が現在Sessionと一致する場合だけ画面へ反映する。
6. clearは先行saveをflushしてからclearとgreeting saveを実行する。
7. clear失敗時は呼出元がUI snapshotを復元できる。
8. Gateway errorは正規化可能な結果として返し、Coordinatorからtoastを直接表示しない。
9. reset中にProjectが切り替わった場合、旧Project用の成功通知、失敗rollback、load結果を新Sessionへ適用しない。
10. `ChatHistoryTarget`は`ProjectSession`から生成し、active判定もroot pathとProject IDの両方で行う。

会話履歴CoordinatorはProject JSON、Story Bible、Runtime Saveを読み書きしない。

## 8. AI要求と提案境界

AI要求は次の2段階に分ける。

### 8.1 Request準備

- 空入力、busyを検証する。
- 会話文脈を既存上限へtrimする。
- Story Bible contextとProject focusを検証する。
- Provider、Project、contextをcloneしたrequestを返す。
- 秘密／伏線contextを含む場合は`requiresSensitiveConfirmation`を返す。

確認dialogはブラウザーUI副作用なので親に残す。拒否時はuser message、draft、busyを変更しない。

### 8.2 Request実行

- `beginAiRequest`でuser message、draft clear、busy、request世代を同期的に確定する。
- 呼出元は`beginAiRequest`が返す履歴snapshotを保存queueへ投入してから実行へ進む。
- AI Gatewayを1回だけ呼ぶ。
- 成功時は既存`previewAiProposal`へ渡す。
- 0差分回答は直ちに履歴へ保存可能なmessageとする。
- 差分あり回答はpending proposalとして保持し、確定まで保存しない。
- 失敗時は既存`createAiFailureRecovery`でrequest snapshotを保持する。
- retryは現在のProvider configだけを差し替え、user messageを追加しない。
- Project編集、Undo／Redo、Project切替、会話resetはrequest世代を進め、実行中requestを無効化する。
- AI応答完了時にrequest世代が一致しなければ、proposal、failure、notification、messageを現在Sessionへ反映しない。

### 8.3 Assistant Lifecycle Coordinator

対象fileは`lib/assistant/assistant-lifecycle.ts`とする。Coordinatorは既存`AssistantSessionCoordinator`をatomic state操作として利用し、AI Gatewayだけを実行依存として受け取る。

```ts
interface PreparedAssistantRequest {
  kind: "new" | "retry";
  request: GenerateAiProposalRequest;
  requiresSensitiveConfirmation: boolean;
}

interface BegunAssistantRequest {
  requestId: number;
  generation: number;
  request: GenerateAiProposalRequest;
  historyMessages?: ChatMessage[];
}

interface ApplyAssistantProposal {
  label: string;
  nextProject: Project;
  notification: string;
}

interface AssistantLifecycleCoordinator {
  setMode(mode: AssistantMode): AssistantLifecycleUpdate;
  beginGuidedWorkflow(
    workflowId: GuidedWorkflowId,
    project: Project,
    recommendation?: string,
  ): AssistantLifecycleUpdate;
  beginRecommendedWorkflow(project: Project): AssistantLifecycleUpdate;
  submitGuidedAnswer(project: Project): AssistantLifecycleUpdate;
  prepareAiRequest(input: AssistantRequestInput): PrepareAssistantRequestResult;
  beginAiRequest(
    prepared: PreparedAssistantRequest,
  ): BegunAssistantRequest | null;
  executeAiRequest(
    begun: BegunAssistantRequest,
  ): Promise<AssistantAiExecutionResult>;
  prepareRetry(provider: AiProviderConfig): PreparedAssistantRequest | null;
  continueOffline(project: Project): AssistantLifecycleUpdate;
  dismissFailure(): void;
  prepareProposalApply(): ApplyAssistantProposal | null;
  confirmProposalApplied(): AssistantLifecycleUpdate;
  discardProposal(label?: string): AssistantLifecycleUpdate;
  invalidate(resetMode?: boolean): void;
}
```

`AssistantLifecycleUpdate`は、呼出元が保存すべき確定済み`historyMessages`と、必要な場合だけ正規化可能なerrorを返す。Coordinatorは禁止:

- `applyProjectTransition`またはProject Gatewayの呼出
- notification、confirmation、localStorage操作
- Chat History Gatewayの呼出
- API資格情報の保存

親`StudioApp`に残すもの:

- sensitive contextの`window.confirm`
- `historyMessages`のChat History Coordinatorへの投入
- error／success notification
- `ApplyAssistantProposal`を既存`applyProjectTransition(..., true)`へ渡す処理
- AI設定modalと資格情報操作

### 8.4 履歴確定規則

| 操作 | 保存するsnapshot |
| --- | --- |
| 固定ガイド開始／次の質問 | userとassistant promptを含む最新messages |
| 固定ガイド最終回答・差分あり | 最終user回答まで。pending proposal messageは除外 |
| 固定ガイド／AIの0差分回答 | assistant回答まで含む最新messages |
| 新規AI要求開始 | pending proposalの破棄確定と新規user messageまで |
| AI retry | 新規保存なし |
| AI失敗 | 送信済みuser messageは維持し、failure recovery自体は保存しない |
| proposal Apply／Discard | command label確定後の最新messages |
| offline fallback | 切替案内または開始した固定ガイドpromptまで |

pending proposal messageが`AssistantSessionState.messages`に表示されていても、Apply／Discard前は`historyMessages`へ含めない。

### 8.5 Request無効化

Coordinatorは単調増加する`generation`と`requestId`を内部に保持する。

1. `beginAiRequest`は現在generationと新しいrequestIdをtokenへ固定する。
2. `invalidate`はgenerationを増やし、active requestを破棄し、`aiBusy`を解除する。
3. `executeAiRequest`は成功／失敗のどちらでもtokenとactive requestを再検証する。
4. 不一致は`stale`結果として返し、現在Sessionを変更しない。
5. `aiBusy`またはChat History reset中は新規begin／retryを受け付けない。

これにより、AI応答待ちのProject編集、Undo／Redo、Project切替、会話reset後に古いproposalまたはfailureが復活しない。

## 9. 段階的実装

### M14D-1E0 計画セーブポイント

対象:

- 本設計書
- M14D計画書
- 既存境界の再監査結果

完了条件:

- 対象、対象外、不変条件、段階、検査、rollback単位が明記されている。
- コード変更を含まない独立コミットである。

### M14D-1E1 Assistant Session state

対象:

- `lib/assistant/assistant-session.ts`
- `lib/assistant/assistant-session.test.ts`
- `StudioApp.svelte`の個別state置換

実施:

- 12個のUI／session状態を、pending previewとmessage IDを統合した11 fieldのsnapshotへ集約する。
- pending previewとmessage IDをatomicにする。
- Project編集／切替／会話reset用のlifecycle操作を追加する。
- 永続化queue handleである`chatSaveChain`はM14D-1E3まで親に残す。
- AI Gateway、Project Gateway、Project transition、UI markupは移動しない。

テスト:

- 初期状態
- mode切替とguided中断
- pending proposalのatomic設定／settle／discard
- transient clear
- Project reset
- context selection reset
- snapshot／restore
- message trim

セーブポイント:

```text
refactor: centralize assistant session state
```

### M14D-1E2 Assistant Workspace表示

対象:

- `components/AssistantWorkspace.svelte`
- `assistant/assistant-workspace.ts`
- `StudioApp.svelte`の制作アシストmarkup

実施:

- mode switch、messages、fallback、proposal card、suggestions、composerをComponentへ移す。
- Project、Story Bibleはread-only propsとして渡す。
- Assistant Session Coordinatorはstore propとして渡し、Componentがdraftとcontext selectionの表示入力だけを更新する。
- Gateway、Project transition、notification、confirmationを伴う操作は`AssistantWorkspaceActions` callbackとして親へ返す。
- Inspectorの開閉とProject inspectionは親に残す。

Component props:

```ts
project: Project;
bible: StudioStoryBible;
assistant: AssistantSessionCoordinator;
hasProjectSession: boolean;
aiNative: boolean;
providerLabel: string;
inspectorVisible: boolean;
inspectionFindings: ProjectFinding[];
actions: AssistantWorkspaceActions;
```

Action contract:

```ts
interface AssistantWorkspaceActions {
  resetConversation(): void | Promise<void>;
  openSettings(): void;
  setMode(mode: AssistantMode): void;
  retryFailedRequest(): void | Promise<void>;
  continueOffline(): void;
  dismissFailure(): void;
  applyProposal(): void;
  discardProposal(): void;
  beginRecommendedWorkflow(): void;
  beginWorkflow(workflowId: GuidedWorkflowId): void;
  openInspector(): void;
  closeInspector(): void;
  refreshInspector(): void;
  sendMessage(): void | Promise<void>;
}
```

Componentは禁止:

- Project GatewayまたはAI Gatewayのimport
- `applyProjectCommand`、`applyProjectTransition`のimport
- Project、Story Bible objectの直接変更
- notification、confirmation、履歴永続化

テスト・実画面:

- 制作ガイド／AI相談切替
- draft保持
- context picker
- Enter送信、Shift+Enter改行
- proposal Apply／Discard
- keyboard focusとARIA

セーブポイント:

```text
refactor: extract assistant workspace
```

### M14D-1E3 Chat history persistence

対象:

- `lib/assistant/chat-history-coordinator.ts`
- `lib/assistant/chat-history-coordinator.test.ts`
- load、save queue、reset処理

実施:

- ordered save chainを分離する。
- loadのactive Session検証を明示する。
- resetのflush、clear、greeting saveを分離する。
- 失敗時のUI rollbackを維持する。

受け入れ条件:

- 連続した履歴保存がqueue投入順に完了する。
- 保存job作成後に元のmessageまたはSession参照を変更しても、保存内容と保存先は変化しない。
- 1件の保存失敗後も次の保存が実行され、各結果を呼出元が個別に判別できる。
- 空履歴はProject名を含むgreetingで初期化され、初期保存の失敗はload失敗と区別できる。
- Project切替後に完了した旧Projectのload／reset結果が現在のAssistant Sessionを変更しない。
- resetは先行saveの完了後にclear、greeting saveの順で実行する。
- load、save、clear、seedの失敗でProject本体を変更せず、reset失敗時は現在Sessionに限りUI snapshotを復元する。
- Gateway interface、Project JSON、Story Bible、Runtime Saveの形式を変更しない。

テスト:

- save順序
- snapshot clone
- 失敗後の後続save
- load empty時のgreeting
- stale Session結果の非適用
- reset前flush
- clear／seed失敗

セーブポイント:

```text
refactor: isolate assistant history persistence
```

### M14D-1E4 AI request／proposal lifecycle

対象:

- `lib/assistant/assistant-lifecycle.ts`
- `lib/assistant/assistant-lifecycle.test.ts`
- Assistant Session Coordinatorのatomic state操作
- `StudioApp.svelte`の固定ガイド、AI要求、fallback関数

実施:

- 固定ガイドのstart／advance／recommendをCoordinatorへ移す。
- request準備とAI Gateway実行を明示的な操作へ分ける。
- proposal preview、failure、retry、fallbackをCoordinatorへ移す。
- Apply時は`ApplyAssistantProposal`を親へ返すだけにする。

受け入れ条件:

- 固定ガイド開始からproposal生成までProjectを変更しない。
- 最終回答で差分ありproposalを表示しても、Apply前の会話履歴へproposal messageを保存しない。
- AI requestはProject、Provider、会話、選択contextをbegin前にcloneする。
- sensitive confirmation拒否時はdraft、message、pending proposal、failure、busy、Projectを変更しない。
- 新規要求開始時だけuser messageを1件追加し、retryでは追加しない。
- 0差分回答は直ちに会話履歴へ確定し、差分あり回答はApply／Discardまで未確定とする。
- AI失敗時はProjectを変更せず、request snapshotをfailure recoveryへ保持する。
- offline fallbackはProjectを変更せず、固定ガイドまたは制作ガイドhomeへ移る。
- AI応答待ちのProject編集／Undo／Redo／Project切替／会話reset後に、古い応答を現在Sessionへ反映しない。
- busy中の多重送信と多重retryを受け付けない。
- proposal Applyだけが親の既存`applyProjectTransition(..., true)`へ到達する。
- Project Command、AI Gateway interface、Chat History形式、Runtime保存を変更しない。

テスト:

- 固定ガイド完了までProject不変
- AI要求snapshot
- sensitive confirmation前の無変更
- 0差分回答
- pending proposal Apply／Discard
- AI失敗、retry、offline fallback
- Project編集後の古いrequest破棄
- 多重送信防止

停止条件:

- 新しいProject CommandまたはGateway APIが必要になった場合。
- proposal Applyを親`StudioApp`に維持できない場合。
- Chat History、Project JSON、Story Bible、Runtime Saveの形式変更が必要になった場合。
- RustまたはProject Schema変更が必要になった場合。

セーブポイント:

```text
docs: detail assistant request lifecycle
refactor: centralize assistant request lifecycle
refactor: integrate assistant request lifecycle
```

3コミットをsquashせず、設計、単体ロジック、UI統合のrollback単位として維持する。

### M14D-1E5 統合検証

M14D-1E5は実画面検証を利用者向け取扱説明書へ変換する。検証の一時メモをそのまま説明書へ転記せず、利用者の目的、操作、期待結果、デスクトップ版との差を1節ずつ記載する。

成果物:

- `docs/user-guide/README.md`
- `docs/user-guide/images/01-studio-overview.png`
- `docs/user-guide/images/02-new-project.png`
- `docs/user-guide/images/03-guided-workflow.png`
- `docs/user-guide/images/04-proposal-review.png`
- `docs/user-guide/images/05-ai-consultation.png`
- `docs/user-guide/images/06-ai-recovery.png`
- `docs/user-guide/images/07-runtime-preview.png`
- `docs/user-guide/images/08-runtime-save-continuity.png`
- `docs/validation/2026-07-29-m14d1e5-user-guide-validation.md`

capture契約:

1. 同じviewportと表示倍率で撮影する。
2. API key、個人path、秘密、未公開作品本文を含めない。
3. 画面内Project名と入力値は説明用の架空データに限定する。
4. Browser Demoのcaptureには、OS保存、Asset Import、外部AI、Windows BuildがDesktop限定であることを本文に明記する。
5. 画像だけに説明を依存せず、操作名と期待結果を本文でも記載する。
6. UI変更時に差し替えやすい連番file名と相対linkを使う。
7. full-page captureではなく、利用者が操作対象を判別できる統一viewportの画面を使う。

取扱説明書の構成:

1. 画面構成とBrowser Demo／Desktopの違い。
2. 新規Project作成。
3. 制作ガイドで最小構成を作る。
4. 変更案をApply／Discardし、Undo／Redoする。
5. AI相談と障害時の制作ガイド継続。
6. Runtime Preview、Save／Load、Project保存。
7. keyboard shortcutとトラブル時の確認点。

実画面で次を通す。

1. 新規Projectを作る。
2. 固定ガイドを途中まで進め、mode切替で中断する。
3. 固定ガイドを完了し、提案をDiscardする。
4. 再実行した提案をApplyし、Undo／Redoする。
5. AI相談で0差分回答と差分あり提案を確認する。
6. AI失敗後にretryまたは固定ガイドへ移る。
7. 会話履歴をresetし、Project本体が変わらないことを確認する。
8. Projectを切り替え、古いdraft、proposal、failure、selectionが残らないことを確認する。
9. 保存前後でRuntime Previewの進行位置が維持されることを確認する。

取説連動の受け入れ条件:

- 各主要手順に現在のUIと一致するcaptureがある。
- capture上のbutton、tab、statusと本文の表記が一致する。
- Apply前、Discard後、Apply後のProject変更有無が利用者向けに説明されている。
- AI failureでも送信済み依頼とProjectが維持され、固定ガイドへ移れることを説明する。
- Runtimeの進行位置がProject保存前後で同一であることをcaptureと検証記録で示す。
- Project切替後に古いdraft、proposal、failure、selectionが表示されない。
- 通常画面、AI fallback画面、Runtime画面に未処理のconsole error／warningがない。
- 自動検査と実画面結果を日付付き検証記録へ残す。

全体完了時にM14D-1Eを1つの統合コミットへsquashしない。段階ごとのセーブポイントを維持する。

## 10. 検査マトリクス

各実装段階で必須:

```text
pnpm check
pnpm test
pnpm build
git diff --check
```

追加確認:

| 変更 | 追加検査 |
| --- | --- |
| state／pure logic | 対応unit test |
| Svelte Component | Browser Demo実画面、keyboard、Console |
| Gateway呼出順 | fake Gatewayによる順序／失敗test |
| Project提案 | Project Command、preview、Undo／Redo回帰 |
| 保存関連hook | Runtime Project revision test、実画面保存継続 |

Rust、Project Schema、Gateway interfaceを変更しない限り、Rust／Schema生成検査は対象外とする。必要になった場合はM14D-1Eの範囲を広げず、設計を更新して別Issueにする。

## 11. Riskと停止条件

次の場合はその段階をコミットせず、直前のセーブポイントで停止する。

- AIまたは固定ガイドから新しいProject変更経路が必要になる。
- pending proposalを確定前に永続化する必要が生じる。
- Project Gateway interfaceまたは保存形式の変更が必要になる。
- Project保存、autosave、Runtime continuityへ変更が波及する。
- 1段階でAI制作アシスト以外の責務変更が必要になる。
- 実画面でApply／Discard／retry／resetの意味が変わる。

## 12. M14D-1Fへの引継ぎ

Project sessionと保存・復旧はM14D-1E完了後に別設計を作る。少なくとも次を別段階に分ける。

1. autosave scheduler
2. Project create／open／save／recover
3. Session付随resourceのload（Story Bible、Chat history、thumbnail）
4. Build前save

M14D-1Fでは、M14B-3のRuntime continuity検証を各保存系段階の必須gateにする。M14D-1EからProject session分離を先取りしない。

## 13. M14D-1E完了条件

- `StudioApp`からAI制作アシストの個別stateと詳細markupが除かれる。
- AI／固定ガイドのProject変更出口が親の`applyProjectTransition` 1か所である。
- 会話履歴の順序、確定前proposal非永続化、reset rollbackがtestで固定される。
- Project編集／切替で古いproposal、failure、guided state、selectionを破棄する。
- 固定ガイド、AI相談、Apply／Discard、retry／fallback、履歴resetを実画面で確認する。
- 保存時のRuntime Preview continuityに回帰がない。
- 各段階の品質gateが成功し、独立したセーブポイントが残る。
