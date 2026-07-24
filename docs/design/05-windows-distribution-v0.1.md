# Windows配布設計 v0.1

## 1. 目的

M4では、保存済みProjectからWindows向けのポータブル作品フォルダを生成し、制作環境を持たないユーザーが`Game.exe`から作品を再生できるようにする。

MVPの受け入れ条件は次のとおり。

- エディターのBuild操作から出力先を選び、作品フォルダを生成できる。
- 成果物に`Game.exe`、検証済み`project.json`、登録済みアセット、ビルド情報を含む。
- `Game.exe`は編集UIを表示せず、開始、会話送り、選択肢、条件分岐、Ending、Quick Save/Loadを実行できる。
- 背景、立ち絵、BGM、VoiceをProjectの参照に従って再生できる。
- 約15分のサンプル作品をパッケージ化し、主要分岐を最後まで再生できる。
- ビルド途中の失敗で、不完全な最終成果物を残さない。

## 2. 成果物

出力先には作品タイトルから安全な名前を生成し、既存成果物を上書きしない一意なフォルダを作る。

```text
<title>-Windows/
├── Game.exe
├── README.txt
├── build-manifest.json
└── game/
    ├── project.json
    └── assets/
        ├── backgrounds/
        ├── characters/
        ├── bgm/
        └── voice/
```

同名フォルダが存在する場合は`-2`、`-3`を付ける。`.runtime`、自動保存、サムネイル、AI資格情報、編集履歴は含めない。

`build-manifest.json`にはパッケージ形式バージョン、アプリバージョン、Project ID、タイトル、生成日時、アセット件数を記録する。

## 3. ランタイム方式

Tauriアプリ本体は、実行ファイルと同じ場所に`game/project.json`がある場合にゲームモードで起動する。エディターのBuildは現在実行中の検証済みアプリ本体を`Game.exe`として複製する。この方式により、作品制作者のPCへRustやNode.jsを要求しない。

起動時にRust CoreがProjectを読み、共有ドメイン検証を通した`LaunchContext`をフロントエンドへ渡す。

```text
起動
  ├── game/project.jsonなし -> Editor
  └── game/project.jsonあり -> Game Runtime
```

ゲームモードでは次の専用IPCだけをフロントエンドから利用する。

- `get_launch_context`: 起動モードと検証済みProjectを返す。
- `load_game_asset`: `game/assets`内の安全な相対パスだけをData URLとして返す。
- `save_game_progress`: Project IDごとのアプリデータ領域へRuntime Stateを保存する。
- `load_game_progress`: 保存済みRuntime StateをProjectと照合して返す。

アセットパスは絶対パス、`..`、シンボリックリンクによる作品外参照を拒否する。ゲームのセーブデータは配布フォルダを書き換えず、OSのアプリデータ領域へ保存する。

## 4. ビルドパイプライン

```text
保存済みProject
  -> Project Model検証
  -> すべての登録アセットの存在・安全性検証
  -> 出力先内の一時フォルダへ収集
  -> project.jsonとmanifestを書き出し
  -> 現在の実行ファイルをGame.exeとして複製
  -> 最終フォルダ名へatomic rename
```

Projectに登録されたアセットは、将来の表情差分や分岐で利用されるものも含め、すべて収集する。サムネイルはエディター専用なので除外する。

最終フォルダへ移動するまでは一時フォルダだけを操作する。失敗時は一時フォルダを削除し、既存成果物には触れない。

Rustの`BuildReceipt`は次を返す。

- `outputPath`
- `builtAt`
- `assetCount`
- `sceneCount`
- `executableBytes`

## 5. エディターUI

上部のBuildボタンでBuildダイアログを開く。

1. 未保存変更をProjectへ保存する。
2. 出力先親フォルダを選択する。
3. 検証とパッケージ生成を実行する。
4. 処理中、成功、失敗を同じダイアログで表示する。
5. 成功時は出力先と収集結果を表示する。

ブラウザーデモではBuildを実行せず、デスクトップアプリが必要であることを表示する。

## 6. Game Runtime UI

Game RuntimeはProject設定の解像度とウィンドウタイトルを使用する。画面には作品名、背景、現在の立ち絵、本文、話者、選択肢、メニューだけを表示し、編集・AI・アセット管理機能は表示しない。

- Start: 開始シーンからRuntime Stateを生成する。
- Advance: narration/dialogueを進め、historyへ追加する。
- Choice: 条件を満たす選択肢だけを表示し、effects適用後に遷移する。
- Quick Save/Load: `quick`スロットを使用する。
- Restart: Endingまたはメニューから最初に戻る。
- Media: シーン切替時に背景とBGM、台詞切替時に立ち絵表情とVoiceを更新する。

## 7. サンプルE2E

`examples/spring-memory-15min/project.json`に、複数シーン、選択肢、変数効果、条件付き選択肢、複数Endingを含むサンプルを置く。

自動テストでは次を検証する。

- JSON Schemaとドメイン検証を通る。
- 開始シーンから各選択肢を辿り、少なくとも2つのEndingへ到達できる。
- 自動遷移の上限を超えない。
- 本文量が約15分の読み時間の基準を満たす。
- Builderが同Projectを安全なWindows作品フォルダへ変換できる。

手動E2Eでは生成された`Game.exe`を起動し、編集UIが表示されないこと、主要分岐、Quick Save/Load、再起動を確認する。

## 8. MVP境界

M4に含めないもの:

- Windowsコード署名
- MSI/NSISインストーラー
- WebView2固定版の同梱
- 自動アップデート
- 暗号化、難読化、DRM
- macOS/Linux向け出力

Windows 10/11のWebView2 Runtimeを前提とする。署名済みインストーラーとオフラインWebView2配布はMVP後に扱う。
