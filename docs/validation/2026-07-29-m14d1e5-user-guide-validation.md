# M14D-1E5 利用者フロー・取扱説明書 統合検証記録

## 対象

- `docs/user-guide/README.md`
- `docs/user-guide/images/`
- `src/StudioApp.svelte`
- `src/lib/components/AssistantWorkspace.svelte`
- `src/lib/components/RuntimePreview.svelte`
- `docs/design/30-ai-assistant-orchestration-boundary-v0.1.md`

## 検証環境

- 実行日: 2026-07-29
- 画面: Browser Demo `http://localhost:1420/`
- 表示条件: 1600 × 1000、通常ズーム、viewport capture
- AI正常系: Browser Demoの決定的なデモ応答
- AI障害系: `?aiFallbackDemo=unavailable`
- 入力データ: 架空作品「星降る放課後」、主人公「澪」、開始シーン「星降る教室」

Browser Demoは`browser://`内の一時Projectを使用し、外部AI、OSファイルImport、Windows Buildには接続していない。これらの差は取扱説明書冒頭へ明記した。

## 利用者フロー

| シナリオ | 確認結果 |
| --- | --- |
| Studio全体 | Project、制作、Runtime、Assetsの各領域とBrowser Demo表示を確認 |
| 新規Project | 作品名と一時保存先を確認して「星降る放課後」を作成 |
| 固定制作ガイド | 主人公ガイドを1/3から3/3まで進行 |
| 変更案 | Apply前はCharacters 0、Discard後もCharacters 0 |
| Apply／Undo／Redo | ApplyでCharacters 1、Undoで0、Redoで1 |
| AI相談 | 依頼に対する変更案を表示し、Apply前はProject不変 |
| AI障害 | 依頼保持、Projectへの変更なし、retry、設定、固定ガイド引継ぎを表示 |
| offline fallback | 主人公ガイド1/3へ移動し、ProjectのCharacters 1を維持 |
| 開始シーン | 固定ガイドの2 Project Commandsを適用してScenes 1 |
| Runtime | 「星降る教室」を開始し、本文を1段階進行してHistory 1 |
| Project保存 | 保存後もScene、RUNNING、現在の文章、History 1を維持 |
| Project切替 | mode、会話、draft、proposal、failure recoveryを新規Project用に初期化 |
| 会話リセット | 会話だけを初期化し、Project名とCharacters 0／Scenes 0を維持 |
| console | 通常画面とAI障害画面でerror／warning 0件 |

## 優先確認: 保存時Runtime continuity

Project「星降る放課後」に開始シーン「星降る教室」を適用し、Runtimeを次の状態まで進めた。

```text
Scene: 星降る教室
Status: RUNNING
Current text: 窓の向こうに最初の星が光った。
History: 1
```

上部の「保存 Ctrl+S」を押し、保存前後のDOM表示を比較した。

| 観測項目 | 保存前 | 保存後 |
| --- | --- | --- |
| Scene見出し「星降る教室」 | あり | あり |
| `RUNNING` | あり | あり |
| 現在の文章 | 同一 | 同一 |
| History | 1 | 1 |
| Project保存状態 | 保存対象 | 保存済み |

4つのRuntime観測値はすべて一致した。Project保存はRuntimeをリセットせず、保存済み表示だけを更新した。

## セッション境界

### Project切替

保存後に新規Project「月影の図書室」へ切り替え、次を確認した。

- 制作ガイドtabが選択される。
- 新Project用の挨拶1件だけが表示される。
- 以前の会話、入力途中のdraft、未適用proposal、failure recoveryが残らない。
- Characters 0、Scenes 0で開始する。

### 会話リセット

別の新規Project「会話リセット検証」で固定ガイドを開始し、「会話をリセット」の確認を承認した。

- Project名「会話リセット検証」を維持する。
- ProjectのCharacters 0、Scenes 0を維持する。
- 会話を新Project用の挨拶へ戻す。
- reset後は「会話をリセット」ボタンが消える。

## 取扱説明書用capture

| ファイル | 説明 |
| --- | --- |
| `01-studio-overview.png` | Studio全体 |
| `02-new-project.png` | 新規Project作成 |
| `03-guided-workflow.png` | 固定制作ガイド2/3 |
| `04-proposal-review.png` | Apply前の変更案 |
| `05-ai-consultation.png` | AI相談の変更案 |
| `06-ai-recovery.png` | AI障害時の安全な復旧 |
| `07-runtime-preview.png` | Runtime試遊中 |
| `08-runtime-save-continuity.png` | Project保存後のRuntime継続 |

画像を目視し、対象操作、架空データ、Browser Demo／Desktop表示、変更前後の件数、Runtime状態が判読できることを確認した。ローカルの実フォルダ、資格情報、APIキー、個人情報は写っていない。

## 自動検査

2026-07-29にE5の最終差分へ実行した。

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
```

既知の500 KiB超過警告はM14D-3の対象として継続する。

Rust、Project Schema、Gateway interface、永続化形式の変更はないため、Rust／Schema生成検査は対象外とする。

## 結論

M14D-1E5の利用者フローを取扱説明書の手順として再実行し、Project Commandの明示Apply、AI障害時の無変更、Project切替／会話resetの状態境界、Project保存時のRuntime continuityを確認した。取扱説明書の説明とcaptureは同じ検証操作から作成している。
