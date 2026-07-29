# Story Bible選択的AIコンテキスト設計 v0.1

## 1. 対象

M13B-1では、Story BibleをAIへ自動送信せず、利用者が明示選択した情報だけをProviderへ渡す。

- Story Bibleから選んだエントリー / 人物補足 / シーン補足だけをAIリクエストへ載せる
- 秘密（`secret`）や伏線（`foreshadowing`）を含む選択の送信前確認
- 未選択時はStory Bibleを一切Providerへ送らない
- 制作ガイドモードでは従来どおりProviderを呼ばない

次はM13B-1に含めない。

- 長編向けの選択的Projectコンテキスト（全文Project JSONの縮小）
- Node単位のAI差分表示
- 固定制作ガイドの追加

これらはM13B-2、M13B-3、M13B-4として追加する。契約はそれぞれ
`docs/design/19-selective-project-ai-context-v0.1.md`、
`docs/design/20-node-level-ai-diff-v0.1.md`、
`docs/design/21-fixed-guide-expansion-v0.1.md`で定義する。

## 2. 選択契約

選択単位はレコード単位とする。フィールド単位の部分送信は行わない。

```ts
interface StoryBibleContextSelection {
  entryIds: string[];
  characterIds: string[];
  sceneIds: string[];
}

interface SelectedStoryBibleContext {
  entries: StoryBibleEntry[];
  characterNotes: CharacterBibleNote[];
  sceneNotes: SceneBibleNote[];
}
```

- 既定の選択は空（何も送らない）。
- 選択IDから現行Story Bibleを参照し、存在するレコードだけを決定的にコピーする。
- 欠損IDは無視する（送信拒否にはしない）。
- 全文`StudioStoryBible`や`.studio/story-bible.json`は送らない。
- 選択状態はメモリ内のみ。会話履歴・永続化・未適用提案payloadへ載せない。

### 2.1 上限

- エントリー選択: 最大20件
- 人物補足選択: 最大20件
- シーン補足選択: 最大20件
- 選択スニペットJSON: 最大256 KiB

超過はProvider呼び出し前に拒否する。TypeScript構築とRust検証の両方で拒否する。

### 2.2 機微フィールド

次のいずれかが非空（trim後）のとき、送信前確認が必須。

- 選択した`CharacterBibleNote.secret`
- 選択した`SceneBibleNote.foreshadowing`

確認をキャンセルした場合はGateway / Providerを呼ばない。確認済みフラグは1回の送信に限り有効とし、永続化しない。

## 3. AIリクエスト契約

```ts
interface GenerateAiProposalRequest {
  provider: AiProviderConfig;
  prompt: string;
  conversation: AiConversationTurn[];
  project: Project;
  storyBibleContext?: SelectedStoryBibleContext;
}
```

- `storyBibleContext`省略、または全配列が空のとき、Provider入力にStory Bibleセクションを付けない。
- Rust `compose_user_input`は選択がある場合だけ次を追加する。

```text
PREVIOUS_CONVERSATION_JSON: ...
USER_REQUEST: ...
CURRENT_PROJECT_JSON: ...
SELECTED_STORY_BIBLE_JSON: <選択スニペットJSON>
```

- SYSTEM_PROMPTへ「選択されたStory Bibleは制作条件の補助であり、現在のProject JSONが作品状態の正」を追記する。
- 送らないもの: ローカルパス、アセット本体、APIキー、Runtime Save、未選択のStory Bible、資格情報。

Browser demo Gatewayも同じリクエスト型を受け取る。デモ応答の決定ロジックは`storyBibleContext`に依存しない。

## 4. UI構成

AI相談モードのcomposer付近に「設定資料を添える」選択UIを置く。

```text
AI相談
├─ 設定資料を添える
│  ├─ エントリー（チェックリスト）
│  ├─ 人物補足（チェックリスト）
│  └─ シーン補足（チェックリスト）
├─ 機微確認ダイアログ（必要時）
└─ 送信
```

- 制作ガイドモードでは選択UIを出さない。
- 選択件数と機微有無の要約を表示する。
- 確認文面は秘密・伏線がProviderへ送られることを明示する。

## 5. フロー

1. 利用者がAI相談で依頼を入力し、任意でStory Bibleを選ぶ。
2. 選択から`SelectedStoryBibleContext`を構築し、上限を検証する。
3. 機微フィールドがあれば確認する。キャンセルなら終了。
4. `GenerateAiProposalRequest`へスニペットを載せてGatewayへ渡す。
5. Rustが検証し、選択がある場合だけ`SELECTED_STORY_BIBLE_JSON`を組み立てる。
6. 再試行は失敗時に保持したリクエストの`storyBibleContext`を再利用する。機微確認は初回送信で済んでいる前提とし、再試行では再確認しない。

## 6. テスト方針

- TypeScript: 空選択、欠損ID無視、件数上限、サイズ上限、機微検出、決定的スニペット構築。
- Rust: 空コンテキスト非添付、選択時のセクション追加、件数・サイズ上限拒否。
- Browser Gateway: `storyBibleContext`付きでも従来どおり提案を返し、Projectを変更しない。
- UI: 選択 → 機微確認 → 送信 / キャンセル、制作ガイドではProvider非呼び出し。

## 7. 受け入れ条件

- Story Bible全体は既定でProviderに含まれない。
- 明示選択したレコードだけが`SELECTED_STORY_BIBLE_JSON`に載る。
- `secret` / `foreshadowing`非空を含む選択は確認なしに送信されない。
- 確認キャンセル・制作ガイドではGatewayを呼ばない。
- TS / Rustの組み立てが一致し、単体テストで未選択非送信・機微確認・上限を検証する。
- `pnpm check` / `pnpm test` / `pnpm build`が成功する。
- Rust変更では`cargo check --manifest-path src-tauri/Cargo.toml`が成功する。
- 実画面で選択 → 確認 → 送信 / キャンセルを確認する。
