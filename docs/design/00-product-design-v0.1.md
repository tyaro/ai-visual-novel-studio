# AI Visual Novel Studio プロダクト設計 v0.1

## 1. 目的

プログラミング経験がないクリエイターでも、AIとの対話だけで作品を完成できる制作環境を提供する。

MVPの完成条件は、イラストレーターがAIとのチャットだけで約15分のノベルゲームを制作し、Windows向け実行ファイルとして配布できること。

## 2. スコープ

対象は、AI制作支援を備えたコードレスのWindowsデスクトップ向けビジュアルノベル制作環境とする。

次の機能はMVP対象外とする。

- Live2D
- Steam連携
- プラグイン
- プレゼン機能
- クラウド同期
- マルチプレイヤー

## 3. ユーザー

主対象はイラストレーター、シナリオライター、同人サークル、PC初心者。ユーザーにDSLやコードを記述させず、チャットを主要な制作インターフェースにする。

## 4. システム

```text
AI Chat -> Project Model -> Runtime -> Game.exe
                    |-- Characters
                    |-- Story
                    |-- Assets
                    |-- Variables
                    `-- Settings
```

エディターはChat、Preview、Asset Manager、Buildから構成する。Rust CoreはProject、Runtime、Builder、AI Gatewayを担当する。

## 5. AIの責務

AIはキャラクター、シーン、会話、選択肢の生成、世界観整理、設定矛盾チェック、必要アセット抽出、ビルド補助を担当する。

コンパイル、ゲームランタイム、セーブ、パッケージ生成、Project Commandの文法・整合性判定は決定的なアプリケーションコードが担当する。

## 6. 技術構成

- Frontend: Svelte、TypeScript
- Desktop: Tauri v2
- Core: Rust
- AI: OpenAI、Anthropic、Gemini、Ollamaを交換可能にするProvider抽象化

## 7. MVP機能

1. プロジェクト作成
2. AIチャット
3. キャラクター登録
4. 背景登録
5. シーン生成
6. プレビュー
7. Windows向けビルド

## 8. 開発ルール

- 設計書を先に更新する。
- Issue単位で実装する。
- MVP完成条件を満たすまでスコープ外機能を追加しない。
- AIはProject Command経由でのみProject Modelを変更する。
