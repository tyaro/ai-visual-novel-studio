# 春風メモリーズ — 約15分E2Eサンプル

M4のWindows配布E2E検証用Projectです。

- 5シーン
- 2人のキャラクター
- 数値・真偽値変数
- 選択肢によるeffect
- 条件付きルート
- 2つのEnding

アセットを持たないため、Dialogueの表情・Voice指定も省略し、Game Runtimeのフォールバック背景と人物表示だけで最後まで再生できます。Builderのアセット収集はRust単体テストで画像を含むProjectを別途検証します。
