# 開発ロードマップ

## M0: 基盤

- [x] Svelte + TypeScript + Tauri v2の雛形
- [x] Project、Character、Asset、Story、Runtimeのモデル
- [x] Project Commandと単体テスト
- [x] エディター画面のモック

## M1: ローカルプロジェクト

- [x] 新規作成、開く、保存
- [x] Project JSONのRust/TypeScript共有スキーマ
- [x] アセットのコピー、検証、サムネイル
- [x] 自動保存と復旧

## M2: 制作フロー

- [x] キャラクター編集
- [x] シーンと選択肢の編集
- [x] Runtimeとプレビュー
- [x] 変数、条件分岐、セーブ/ロード

## M3: AI制作支援

- [x] Provider抽象化と安全な資格情報保存
- [x] OpenAI Provider
- [x] Ollama Provider
- [x] 構造化Project Command生成
- [x] 差分プレビュー、確認、Undo
- [x] 設定矛盾と不足アセットの検査

## M4: 配布

- [x] Windows向けゲームランタイム
- [x] アセット収集とパッケージ生成
- [x] Game.exeビルド
- [x] 約15分のサンプル作品によるE2E検証

## M5: Windowsエディターリリース

- [x] NSISインストーラー設定
- [x] versionと配布設定の自動検証
- [x] 検査、ビルド、SHA-256 manifest生成の一括実行
- [x] リリース手順と未署名版の注意事項

## M6: Windowsリリース完全性・署名準備

- [x] Authenticode状態を含むrelease manifest v2
- [x] 成果物のSHA-256、revision、署名状態の独立検証
- [x] Windows証明書ストアを使う一時署名設定
- [x] 署名必須リリースと検証ゲート

## M7: AI会話ワークフロー

- [x] プロジェクト別の会話履歴保存・復元
- [x] 直近会話を使う文脈付きAI提案
- [x] 確認質問、提案状態、履歴リセットUI

## M8: ハイブリッド制作フロー

- [x] 制作ガイドとAI相談の明示的切替
- [x] 主人公・開始シーンの固定制作ウィザード
- [x] 共通の差分プレビュー、適用、破棄、Undo
- [x] Project状態からの次作業案内

## M9: AIフォールバック復旧

- [x] 失敗したAI依頼と会話文脈の一時保持
- [x] エラー別の復旧案内と再入力なしの再試行
- [x] 依頼内容・Project状態から固定ガイドへの引き継ぎ
- [x] 外部AI障害時の安全性と実画面確認

## M10: 設定資料庫・Story Bible

- [x] 世界観・場所・用語などの設定資料ドメイン
- [x] Project別の制作専用保存と参照整合性
- [x] 世界・人物・シーン設定の閲覧編集UI
- [x] 検索、場所の使用シーン逆引き、制作状況表示

## M11: 長編編集・編集安全性

- [x] ProjectとStory Bibleの共通Undo / Redo
- [x] 未適用フォームのApply / Discard / Stay
- [x] 立ち絵表情・Voice・Asset管理
- [x] Scene / Node複製と横断検索
- [x] Project Schema v2とJump Node
- [x] 選択SceneプレビューとProject基本設定

## M12: 分岐品質・Runtime操作性

- [x] AND / OR複合条件と条件分岐Node
- [x] シーン分岐マップ
- [x] 全Ending経路検査とBuild前検査ゲート
- [x] 複数セーブと全文Backlog
- [x] Auto、Skip、音量、全画面
- [x] OSアプリデータ領域へのプレイヤー設定保存

## M13: 演出・AI拡張

- [x] Stage Node、SE、背景・BGM制御
- [x] 複数立ち絵、立ち位置、表情変更、表示・退場
- [x] フェード、待機、Auto / Skip連携
- [x] Runtime Save version 2での演出状態復元
- [x] Story Bibleの選択的AIコンテキスト（M13B-1）
- [x] 長編向け選択的Projectコンテキスト（M13B-2）
- [x] Node単位AI差分（M13B-3）
- [x] 長編向け固定制作ガイド追加（M13B-4）

## M14: 製品品質改善

詳細と受け入れ条件は[製品品質改善計画 v0.1](plans/product-improvement-plan-v0.1.md)を参照する。

- [x] ドキュメントと現在地の整合（M14A）
- [x] 初回利用導線（M14B）
- [x] 可読性とワークスペース操作性（M14C）
- [ ] 保守性と起動性能（M14D）
- [ ] 空ProjectからWindows配布までの利用者フローE2E（M14E）
