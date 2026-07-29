# M14D-1E1 Assistant Session state 検証記録

## 対象

- `src/lib/assistant/assistant-session.ts`
- `src/lib/assistant/assistant-session.test.ts`
- `src/StudioApp.svelte`
- `docs/design/30-ai-assistant-orchestration-boundary-v0.1.md`

## 境界確認

- AI制作アシストの個別UI／session状態をSvelte readable storeへ集約した。
- pending proposal previewとassistant message IDを同一objectへまとめた。
- state更新は明示的なsetter、proposal操作、lifecycle操作だけで行う。
- `chatSaveChain`は画面状態ではなく永続化queue handleのため、設計どおりM14D-1E3まで親に残した。
- AI Gateway、Project Gateway、Project transition、制作アシストmarkupは移動していない。
- `src/lib/assistant/`は`applyProjectCommand`と`applyProjectTransition`へ依存しない。
- Proposal Applyは親の既存`applyProjectTransition(..., true)`を維持した。
- `StudioApp.svelte`は1,893行から1,859行へ減少した。

## 状態契約

Coordinatorへ集約したstate:

1. mode
2. draft
3. messages
4. guided workflow
5. inline error
6. failure recovery
7. pending proposal（previewとmessage IDをatomic化）
8. AI busy
9. chat history busy
10. Story Bible context selection
11. Project focus selection

Project切替は全stateを新しいProjectのguide-first状態へresetする。手動Project編集は既存契約どおりmodeと会話を維持しながら、古いguided workflow、proposal、failure recoveryをclearする。

## Unit test

`assistant-session.test.ts`の9テストで次を確認した。

1. Project greetingを持つguide-first初期状態
2. mode、draft、2種類のcontext selection
3. message件数上限へのtrim
4. pending previewとmessage IDのatomic stage
5. pending message確定とpreview clear
6. Project Apply用proposalの1回限りtake
7. guided transient stateのclear
8. Project切替時の全一時state reset
9. 会話reset失敗用snapshot／restore

## 自動検査

2026-07-29実行:

```text
pnpm check
  svelte-check found 0 errors and 0 warnings

pnpm test
  40 files passed
  290 tests passed

pnpm build
  success
  CSS 109.59 KiB
  JS 530.14 KiB

git diff --check
  success
```

既知の500 KiB超過警告はM14D-3の対象として継続する。

Rust、Project Schema、Gateway interface、永続化形式の変更はないため、Rust／Schema生成検査は対象外とした。

## Browser Demo実画面

ローカルBrowser Demoで次を確認した。

1. 初期状態が制作ガイドである。
2. 固定ガイド開始後の入力draftを持ったままAI相談へ切り替えると、ガイドを中断しdraftを破棄する。
3. 固定ガイドを3段階進めてpending proposalを表示する。
4. Discardでproposal cardを閉じ、messageを「破棄済み」に確定し、Projectを変更しない。
5. 別の固定ガイド提案をApplyし、messageを「適用済み」に確定する。
6. Apply後にUndoが有効となり、既存履歴labelを表示する。
7. AI相談の0差分回答を確定messageとして表示する。
8. AI相談の差分あり回答をpending proposalとして表示する。
9. 制作モードを離れて戻ってもAI入力draftを保持する。
10. 会話reset後は新しいProject greetingだけになり、古いガイド履歴を除去する。
11. pending proposalがある状態でProjectを切り替えると、proposal、AI mode、古い会話を破棄する。
12. Project切替後は新Projectのguide-first greetingを表示する。
13. Console error／warningがない。

## Runtime continuity

Project保存、autosave、Runtime Project revisionの実装は変更していない。`project-revision.test.ts` 9件を含む全Runtime testが成功した。実画面での保存前後Runtime継続はM14D-1E5の統合gateとして再確認する。

## 結論

M14D-1E1の受け入れ条件を満たした。分散stateをatomicなAssistant Sessionへ集約しながら、Project変更、会話永続化、AI Gateway、UI表示の既存境界を維持した。
