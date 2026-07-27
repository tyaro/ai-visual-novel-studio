# AI Visual Novel Studio 機能面強化計画 v0.1

## 1. 目的

M0〜M9で完成した保存、Runtime、AI安全境界、Windows配布を土台に、短編の成立確認から長編を継続制作できる環境へ機能を強化する。

優先順位は次の基準で決める。

1. 制作中の情報消失や設定矛盾を防げるか。
2. 世界観、人物、場所、シーンを一貫して管理できるか。
3. 長編で繰り返す操作を減らせるか。
4. 配布作品として必要な演出・プレイヤー機能を補えるか。
5. AIの利用可否に依存せず制作を続けられるか。

## 2. 現状評価

### 強い領域

- Project Commandを経由する変更境界
- Project、会話履歴、Runtime Saveの分離
- OpenAI / Ollamaと外部AI障害時の復旧
- 差分確認、Undo、矛盾・不足検査
- Windows向けGame.exeとリリース完全性検証

### 優先して補う領域

- 世界観、場所、用語、人物の秘密、シーン意図を管理する制作資料
- 手動編集のUndo / Redo、未適用下書き保護
- 立ち絵表情・Voiceと既存Assetの関連付け
- シーン・Nodeの複製、検索、任意地点プレビュー
- 通常のシーン遷移、複合条件、分岐網羅テスト
- 複数セーブ、Auto / Skip、音量、SE、画面演出
- 長編Projectに対するAI入力範囲とNode単位の差分確認

## 3. 強化ロードマップ

### M10: 設定資料庫・Story Bible

世界観、場所、用語、組織、人物補足、シーン制作メモをProject別に閲覧・編集する。

- 世界設定エントリーの作成、更新、削除
- 場所の親子関係、タグ、検索
- 既存キャラクターの目的、秘密、口調、成長、関係メモ
- 既存シーンの場所、時間帯、目的、伏線、登場人物、制作メモ
- 場所から使用シーンを逆引き
- Project削除・変更時の参照整合性維持
- 制作専用`.studio/story-bible.json`への保存
- Game.exeへの非同梱

### M11: 長編編集と編集安全性

- 全Project Command共通のUndo / Redo
- 未適用フォームの離脱警告
- シーン・Nodeの複製と検索
- 通常遷移用Jump Node
- 選択中シーン・Nodeからのプレビュー
- Project基本設定画面

### M12: 分岐検証とRuntime機能

- 複合条件と条件分岐Node
- シーン分岐マップ
- 全Endingと到達可能経路の検査
- 複数セーブスロット
- Auto、Skip、全文Backlog、音量、全画面設定
- Build前検査ゲート

### M13: 演出とAI制作支援の拡張

- SE、背景切替、BGM制御、フェード
- 複数立ち絵、立ち位置、表示・退場
- Story Bibleの関連情報を使うAI相談
- Node単位のAI差分表示
- 長編向けの選択的AIコンテキスト
- 固定制作ガイドの追加

## 4. M10で採用する境界

Story BibleはRuntime Projectと分離する。

```text
作品フォルダ/
├─ project.json
├─ assets/
└─ .studio/
   ├─ story-bible.json
   └─ chat-history.json
```

- `project.json`: Game.exe実行に必要な公開データ
- `story-bible.json`: 秘密、伏線、執筆意図を含む制作専用データ
- Windows向けBuildは従来どおり`project.json`と登録Assetだけを収集する
- Story BibleはAIへ自動送信しない。関連コンテキスト連携はM13で明示的に設計する

## 5. 計画の見直し

各Milestone完了時に、実画面での制作時間、操作回数、データ消失リスク、長編Projectでの性能を確認する。計画はProject Schemaや配布互換性を壊さない小さなIssueへ分割して更新する。
