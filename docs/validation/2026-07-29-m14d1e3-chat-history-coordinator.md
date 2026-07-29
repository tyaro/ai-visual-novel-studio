# M14D-1E3 Chat History Coordinator 検証記録

## 対象

- `src/lib/assistant/chat-history-coordinator.ts`
- `src/lib/assistant/chat-history-coordinator.test.ts`
- `src/StudioApp.svelte`
- `docs/design/30-ai-assistant-orchestration-boundary-v0.1.md`

## 境界確認

- 会話履歴のload、ordered save、flush、clearとgreeting保存を`ChatHistoryCoordinator`へ分離した。
- Coordinatorが依存するGateway操作を`loadChatHistory`、`saveChatHistory`、`clearChatHistory`の3つに限定した。
- saveの保存先とmessagesをqueue投入時に固定し、messagesを既存上限へtrimしてcloneする。
- saveとresetを同じ直列queueへ投入し、resetより前のsave、clear、greeting save、reset後のsaveの順序を保証する。
- Gateway失敗を判別可能な結果として返し、Coordinatorからnotificationを直接表示しない。
- load結果とreset結果はroot pathとProject IDが現在Sessionと一致する場合だけUIへ反映する。
- reset失敗時のAssistant Session snapshot復元を親に維持した。
- Project、Story Bible、Runtime Save、Gateway interface、永続化形式は変更していない。

## Unit Test

`chat-history-coordinator.test.ts`に9件を追加した。

1. 保存済み履歴のloadとclone。
2. 空履歴のProject greeting生成とseed失敗の分離。
3. load失敗時のgreeting fallback。
4. 連続saveの順序。
5. queue投入時の保存先固定、message clone、200件trim。
6. 先行save失敗後の後続save。
7. reset前save、clear、greeting save、reset後saveの順序。
8. clear／seed失敗をrejectせず返し、後続queueを継続すること。
9. root pathとProject IDによるactive Session判定。

## 自動検査

2026-07-29実行:

```text
pnpm check
  svelte-check found 0 errors and 0 warnings

pnpm test
  41 files passed
  299 tests passed
  runtime/project-revision.test.ts 9 tests passed

pnpm build
  success
  CSS 109.59 KiB
  JS 532.47 KiB

git diff --check
  success
```

既知の500 KiB超過警告はM14D-3の対象として継続する。

Rust、Project Schema、Gateway interface、永続化形式の変更はないため、Rust／Schema生成検査は対象外とした。

## Browser Demo実画面

ローカルBrowser Demoで次を確認した。

1. 新規Project「E3履歴検証」を作成すると、Project名を含むgreetingが表示される。
2. AI相談でuser messageと差分なしDemo Provider回答を追加できる。
3. 同じProjectを「開く」で再オープンすると、greeting、user message、assistant messageが復元される。
4. 「会話をリセット」の確認を承認すると、Project名を含むgreetingだけに戻る。
5. reset後もProject名、作品完成ガイド1/6、Characters 0、Scenes 0が変化しない。
6. reset成功通知が表示され、エラー通知は発生しない。

Browser DemoのGatewayはページ再読み込みでメモリ保存が消える仕様のため、履歴復元は同一ページ内のProject再オープンで確認した。save失敗、stale Session、reset順序はUnit Testで検証した。

## 結論

M14D-1E3の受け入れ条件を満たした。会話履歴の永続化順序と失敗境界を独立Coordinatorへ集約し、Project変更経路とRuntime Preview continuityを変更せず、Project切替後の古い履歴結果が現在Sessionへ混入する経路を閉じた。
