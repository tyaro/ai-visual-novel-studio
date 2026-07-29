# M14D-1E2 Assistant Workspace境界 検証記録

## 対象

- `src/lib/components/AssistantWorkspace.svelte`
- `src/lib/assistant/assistant-workspace.ts`
- `src/StudioApp.svelte`
- `docs/design/30-ai-assistant-orchestration-boundary-v0.1.md`

## 境界確認

- 制作アシストのmode switch、message、fallback、proposal、Inspector表示、suggestion、context picker、composer markupを`AssistantWorkspace`へ移した。
- Assistant Session Coordinatorをstore propとして渡し、Componentが更新するのはdraftと2種類のcontext selectionだけとした。
- Gateway、Project transition、notification、confirmationを伴う操作は`AssistantWorkspaceActions`として親へ返す。
- ProjectとStory Bibleはread-only propsとして渡す。
- Componentとactions定義はProject Gateway、AI Gateway、Project Command、Project transitionへ依存しない。
- Inspectorの状態、Project検査、AI設定、会話reset、proposal Apply／Discardの実装は親に維持した。
- `StudioApp.svelte`は1,859行から1,703行へ減少した。
- M14D-1開始前の2,285行から累計582行減少した。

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
  JS 531.62 KiB

git diff --check
  success
```

既知の500 KiB超過警告はM14D-3の対象として継続する。

Rust、Project Schema、Gateway interface、永続化形式の変更はないため、Rust／Schema生成検査は対象外とした。

## Browser Demo実画面

ローカルBrowser Demoで次を確認した。

1. 制作アシストの初期レイアウト、message、composerに欠落・重なりがない。
2. 制作ガイド／AI相談tabの選択状態が切り替わる。
3. AI Project focus pickerを展開し、Sceneを選択するとsummaryが「シーン1」になる。
4. Shift+Enterではmessageを送信せず、入力を維持する。
5. Enterでuser messageとDemo Provider回答を追加し、入力をclearする。
6. AI suggestionからpending proposalを表示する。
7. Discard actionでproposal cardを閉じ、messageを「破棄済み」に確定する。
8. 「矛盾・不足を検査」でInspectorを開閉する。
9. AI Provider設定を開き、Escapeで閉じる。
10. 固定ガイドを開始し、Enter送信で1/3から2/3へ進む。
11. 全画面captureで親Panel、Runtime Preview、Asset Libraryとの配置が変わらない。
12. Console error／warningがない。

## Project変更境界

`AssistantWorkspace.svelte`と`assistant-workspace.ts`には次のimportがないことを確認した。

- `applyProjectCommand`
- `applyProjectTransition`
- Project Gateway
- AI Gateway

Proposal Applyはactions経由で親の既存`applyPendingProposal`へ戻り、既存`applyProjectTransition`を使う。

## 結論

M14D-1E2の受け入れ条件を満たした。制作アシストの表示責務を分離しながら、Project変更、Gateway副作用、永続化、confirmationの既存境界を親に維持した。
