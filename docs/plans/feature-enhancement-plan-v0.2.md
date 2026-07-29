# AI Visual Novel Studio 機能面強化計画 v0.2

## 1. 目的

M0〜M10で完成した保存、Runtime、AI安全境界、Windows配布、Story Bibleを土台に、長編を安全かつ継続的に制作できる環境へ機能を強化する。

優先順位は次の基準で決める。

1. 制作中の編集や下書きを失わないか。
2. 長編で繰り返す操作を減らせるか。
3. 分岐とEndingの正しさを検証できるか。
4. 配布作品として必要な操作性と演出を補えるか。
5. AIの利用可否に依存せず制作を続けられるか。

## 2. v0.2で確定した方針

### 2.1 Undo / Redo

- Project CommandとStory Bible Commandの両方を対象にする。
- ProjectとStory Bibleを一つの編集時系列として扱う。
- Project変更に伴うStory Bibleの参照整理は、同じ履歴エントリーへ含める。
- AI変更専用Undoは共通のUndo / Redoへ統合する。
- 保存や自動保存を行っても履歴は維持し、Project切替・復旧時に履歴をリセットする。

### 2.2 Project Schema

- 現時点では外部利用者との互換性を維持する必要がない。
- Jump Nodeなど最初の破壊的な形状変更で`schemaVersion`を2へ更新する。
- v1からの移行コードは作らず、サンプル、テスト、共有Schemaを一括更新する。
- 公開互換性を宣言するまでは、必要に応じてversionを更新して破壊的変更を許容する。

### 2.3 任意地点プレビュー

- M11では選択したシーンの先頭から、変数を初期値へ戻してプレビューする。
- Node途中からの開始は、途中時点の変数と演出状態を安全に再現できないためM11へ含めない。
- Node途中開始は状態注入または前段再実行の契約を設計した後に扱う。

### 2.4 プレイヤー環境設定

- 音量、Auto、Skip、全画面などのプレイヤー設定はProjectへ保存しない。
- OSのアプリデータ領域へ保存し、作品フォルダや配布パッケージへ含めない。
- Projectの基本設定とプレイヤー個人設定を別の保存契約として扱う。

## 3. 現状

### 完了している領域

- Project、Asset、Story、RuntimeのモデルとCommand境界
- Project保存、自動保存、復旧、アセット取込
- キャラクター、シーン、変数、条件、選択肢の編集
- Runtimeプレビュー、Windows向けGame.exe
- OpenAI / Ollama、差分確認、AI障害時の固定ガイド引継ぎ
- Project別AI会話履歴
- Story Bibleによる世界、場所、人物、シーン設定管理
- Project・Story Bible・AI変更を統合した共通Undo / Redo
- Character、Variable、Story、Story Bibleの未適用下書き保護
- 立ち絵表情・Dialogue Voice割当、Asset表示名変更・安全な登録解除
- Windowsインストーラー、成果物完全性・署名検証
- Scene / Node複製、横断検索、Jumpによる通常遷移
- 選択SceneプレビューとProject基本設定
- AND / OR複合条件、条件分岐Node、Runtime・Inspector対応
- Runtime終端規則を共有するシーン分岐マップ、Ending代表経路、循環・探索上限検出
- errorを停止しwarningを明示確認するBuild前検査ゲート
- Quick Saveと手動8スロットの一覧・保存・ロード・削除
- Scene名・話者名を含むRuntime全文Backlog
- Auto、作品別既読台帳を使う安全なSkip、BGM / Voice / SE音量
- 全画面とProject外のOS Player Settings保存
- Stage Nodeによる背景・BGM・SE演出とRuntime Save version 2での演出状態復元
- 左・中央・右の複数立ち絵、立ち位置、表情変更、表示・退場
- フェード、待機、Auto / Skipと非同期演出の連携
- Story BibleとProjectの選択的AIコンテキスト
- 秘密・伏線を含む設定資料の送信前確認
- Scene内Node単位のAI差分表示
- サブキャラクター追加の固定制作ガイド

### M13完了後の次フェーズ

M11〜M13で計画した機能強化は完了した。以後は新機能の追加より、初回利用導線、可読性、保守性、利用者フローE2Eを優先する。詳細は`docs/plans/product-improvement-plan-v0.1.md`を参照する。

## 4. 強化ロードマップ

### M11A: 編集履歴と下書き保護

- ProjectとStory Bibleの共通Undo / Redo
- AI変更履歴の共通履歴への統合
- Undo / Redo後の自動保存とStory Bible保存
- 未適用フォームのApply / Discard / Stay確認
- Entity切替、制作モード切替、Project切替、ウィンドウ終了時の保護
- 新規EntityをApply前に正本へ追加しない下書き契約

### M11B: 長編編集の反復操作

- キャラクターと立ち絵Asset・表情の割当
- 台詞NodeとVoice Assetの割当
- Assetの表示名変更と未使用Asset削除
- シーン複製とNode複製
- シーン、Node本文、キャラクター、設定資料の横断検索

### M11C: 遷移・プレビュー・基本設定

- Project Schema v2
- 選択肢を使わない通常遷移用Jump Node
- InspectorとRuntimeのJump対応
- 選択シーン先頭からの安全なプレビュー
- タイトル、説明、画面サイズ、テキスト速度、ウィンドウ名の設定UI

### M12A: 分岐品質

M12A-1（完了）:

- AND / ORを持つ複合条件
- 条件分岐Node
- Choice / BranchのRuntime評価
- Branchの両辺を含むInspector到達性検査
- Project Command、OS保存、共有Schemaの検証

M12A-2（完了）:

- シーン分岐マップ
- 全Ending一覧と到達可能経路検査
- 経路探索の上限と循環検出
- error findingを失敗条件にするBuild前検査ゲート

### M12B: Runtime操作性

M12B-1（完了）:

- セーブスロット一覧と複数セーブ
- 全文Backlog

M12B-2（完了）:

- Auto、既読Skip、未読Skip方針
- BGM、Voice、SE音量
- 全画面切替
- OSアプリデータ領域へのプレイヤー設定保存

### M13A: 演出

M13A-1（完了）:

- Stage NodeとRuntime演出状態の基盤
- SE Asset、SE再生
- 背景切替、BGM開始・停止・変更
- Runtime Save version 2での背景・BGM状態復元

M13A-2（完了）:

- 左・中央・右の複数立ち絵
- Stageによる表示、退場、移動、表情変更
- legacy Dialogue連動と明示管理の互換
- Runtime Save version 2での明示立ち絵状態復元

M13A-3（完了）:

- フェードと待機
- Auto / Skipと非同期演出の連携

### M13B: AI制作支援の拡張

M13B-1（完了）:

- Story Bibleから利用者が選んだ情報だけをAIへ渡す
- 秘密や伏線を含むコンテキスト送信前確認

M13B-2（完了）:

- 長編向けの選択的コンテキスト構築

M13B-3（完了）:

- Node単位のAI差分表示

M13B-4（完了）:

- 固定制作ガイドの追加（「サブキャラクターを追加する」ガイドを追加）

## 5. 依存関係

```text
共通Undo / Redo
├─ 下書き保護
├─ 複製・Asset割当
└─ AI変更履歴統合

Project Schema v2 + Jump Node
├─ 選択シーンプレビュー
├─ 分岐マップ
├─ Ending経路検査
└─ 条件分岐Node

OSプレイヤー設定
├─ 音量
├─ Auto / Skip
└─ 全画面

演出NodeとRuntime演出状態
└─ 複数立ち絵・画面演出
```

## 6. 実装順

1. M11A-1 共通編集履歴（完了）
2. M11A-2 下書き離脱保護（完了）
3. M11B-1 立ち絵・Voice・Asset管理（完了）
4. M11B-2 複製と横断検索（完了）
5. M11C-1 Schema v2とJump Node（完了）
6. M11C-2 選択シーンプレビューとProject基本設定（完了）
7. M12A-1 複合条件と条件分岐Node（完了）
8. M12A-2 分岐マップ・Ending経路・Build検査ゲート（完了）
9. M12B-1 複数セーブと全文Backlog（完了）
10. M12B-2 Auto・Skip・音量・全画面・プレイヤー設定（完了）
11. M13A-1 演出状態基盤・背景・BGM・SE・Runtime Save復元（完了）
12. M13A-2 複数立ち絵・位置・表情・表示・退場（完了）
13. M13A-3 フェード・待機・Auto / Skip連携（完了）
14. M13B-1 Story Bible選択的AIコンテキスト・秘密/伏線送信前確認（完了）
15. M13B-2 長編向け選択的Projectコンテキスト（完了）
16. M13B-3 Node単位AI差分表示（完了）
17. M13B-4 固定制作ガイド追加（完了）

各項目は設計、ドメイン、保存、UI、テスト、実画面確認を一つの完了単位とする。

## 7. 公開運用として分離する残件

次は機能開発ロードマップと分け、配布主体と公開先が決まった段階で扱う。

- コード署名証明書の購入・発行
- GitHub Actions / Releases
- Microsoft Store提出
- 自動アップデート
- 公開チャネルとサポート方針

## 8. 次の着手点

M13の全サブマイルストーンは実装済み。次は`docs/plans/product-improvement-plan-v0.1.md`のM14製品品質改善へ進む。
