# M14D-1E4 Assistant Request Lifecycle 検証記録

## 対象

- `src/lib/assistant/assistant-lifecycle.ts`
- `src/lib/assistant/assistant-lifecycle.test.ts`
- `src/StudioApp.svelte`
- `docs/design/30-ai-assistant-orchestration-boundary-v0.1.md`

## 実装境界

- 固定ガイドの開始、次作業推薦、回答、proposal生成を`AssistantLifecycleCoordinator`へ移した。
- AI requestの準備、begin、Gateway実行、retry、failure recovery、offline fallbackをCoordinatorへ移した。
- pending proposalのpreview、Apply準備、確定、DiscardをCoordinatorへ移した。
- sensitive contextのconfirmation、notification、会話履歴保存、Project Applyを親`StudioApp`へ維持した。
- Apply時は`label`、`nextProject`、`notification`だけを親へ返し、既存`applyProjectTransition(..., true)`からProjectを変更する。
- 履歴へ保存するmessage snapshotを各操作の結果として返し、pending proposal messageをApply／Discard前に保存しない。
- 単調増加するrequest generationとrequest IDを導入し、Project編集、Undo／Redo、Project切替、会話reset後の古いAI応答を破棄する。
- retryは失敗requestのsnapshotと最新Provider設定を使い、user messageを追加しない。
- Project Command、AI Gateway interface、Chat History形式、Runtime保存、Story Bible形式は変更していない。

## Unit Test

`assistant-lifecycle.test.ts`に13件を追加した。

1. 固定ガイド中断と中断message確定。
2. 固定ガイド完了までProject不変、pending proposal message未保存。
3. 固定ガイド回答validation。
4. sensitive requestのcloneとconfirmation前state不変。
5. 不正なcontext選択のbegin前拒否。
6. AI 0差分回答の即時確定。
7. 差分ありAI proposalのApply前Project不変とApply準備。
8. proposal Discard。
9. AI failure recoveryとuser messageを重複しないretry。
10. AI障害から固定ガイドへのoffline fallback。
11. lifecycle無効化後のstale AI応答破棄。
12. preparation再利用とbusy多重送信の防止。
13. 不正proposalのfailure recovery化とProject不変。

## 自動検査

2026-07-29実行:

```text
pnpm check
  svelte-check found 0 errors and 0 warnings

pnpm test
  42 files passed
  312 tests passed
  runtime/project-revision.test.ts 9 tests passed

pnpm build
  success
  CSS 109.59 KiB
  JS 535.85 KiB

git diff --check
  success
```

既知の500 KiB超過警告はM14D-3の対象として継続する。

Rust、Project Schema、Gateway interface、永続化形式の変更はないため、Rust／Schema生成検査は対象外とした。

## Browser Demo実画面

### 固定ガイド

1. 新規Projectで主人公ガイドを1/3から2/3へ進め、AI相談へ切り替えると中断messageが確定する。
2. ガイドを最初から再開し、3回答後に変更案を表示する。
3. 変更案表示中はCharacters 0、作品完成ガイド1/6のままでProjectが変わらない。
4. Discardでcardが閉じ、messageが「変更案・破棄済み」になる。
5. 同じガイドを再実行してApplyするとCharacters 1、作品完成ガイド2/6になる。
6. Apply messageが「1件の変更・適用済み」になり、成功通知が表示される。
7. UndoでCharacters 0、RedoでCharacters 1へ戻り、適用済みmessageを維持する。

### AI相談

1. 初回の自由相談は「AI相談・Projectへの差分なし」として即時確定し、Characters 0を維持する。
2. 次の依頼で差分ありproposalを表示し、Apply前はCharacters 0を維持する。
3. Discardでproposal cardが閉じ、「変更案・破棄済み」が確定する。

### 障害復旧

1. `aiFallbackDemo=unavailable`でAI失敗を発生させる。
2. 送信済み依頼、Projectへの変更なし表示、retry、設定確認、固定ガイドへの復旧選択肢を確認する。
3. 固定ガイドへ続行すると制作ガイドtabへ移り、主人公ガイド1/3を開始する。
4. fallback後もCharacters 0でProjectは変化しない。
5. 通常AI画面とfallback画面のconsole error／warningがない。

## 結論

M14D-1E4の受け入れ条件を満たした。AIと固定ガイドは未適用proposalまでをCoordinatorで管理し、利用者がApplyした値だけが親の既存Project transitionへ到達する。確認前無変更、履歴確定点、retry重複防止、stale応答破棄を単体テストと実画面で確認した。
