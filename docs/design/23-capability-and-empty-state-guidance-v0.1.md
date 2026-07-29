# 能力表示と空状態ガイダンス設計 v0.1

## 1. 対象

M14B-2では、ブラウザーデモとTauriデスクトップ版の能力差を操作前に理解できるようにする。

対象:

- Project新規作成と保存
- Asset Import
- Windows Build
- AI Provider
- 空Projectの次作業

## 2. 目的

- ブラウザーデモの保存をOSフォルダへの永続化と誤認させない。
- デスクトップ専用操作を、クリック後のerror通知だけに依存せず表示する。
- 無効または利用不可の理由と、利用できるサーフェスを近接表示する。
- 空Projectでは説明だけでなく、作品完成ガイドから次の行動へ移動できるようにする。

## 3. 対象外

- ブラウザーデモへの永続ストレージ追加
- ブラウザーからのファイルシステムアクセス
- Web版Build
- 外部AI APIのブラウザー直接接続
- Tauriの能力検出方式変更
- Runtime内の状態依存disabled理由の全面改修

## 4. 能力契約

能力は`gateway.native`と`aiGateway.native`から算出する。

```ts
interface StudioCapabilities {
  surface: "desktop" | "browser-demo";
  surfaceLabel: string;
  projectStorageLabel: string;
  newProjectDescription: string;
  saveSuccessMessage: string;
  createSuccessMessage: string;
  assetImportAvailable: boolean;
  windowsBuildAvailable: boolean;
}
```

- `gateway.native === true`: Tauriデスクトップ版。
- `gateway.native === false`: ブラウザーデモ。
- 能力表示のためにProjectへ値を追加しない。
- UI各所で別々の文言判定を作らず、純粋関数から同じ能力説明を取得する。

## 5. ブラウザーデモ

### 5.1 常時表示

ヘッダーのProject名付近へ「ブラウザーデモ」バッジを常時表示する。新規デモProject作成後も`browser://`パスだけに置き換えない。

バッジの説明:

> 一時保存のデモです。Import、外部AI、Windows Buildはデスクトップ版で利用できます。

### 5.2 新規Project

新規Projectモーダルでは次を表示する。

- 説明: デモ内に一時Projectを作ること
- 保存先ラベル: 「デモ保存先」
- `browser://projects`がOSフォルダではないこと
- 再読み込みやアプリ終了後の永続性を保証しないこと

「Project JSONとアセットは通常のフォルダとして保存される」というデスクトップ版の説明を表示しない。

### 5.3 保存

成功通知:

> ブラウザーデモ内に一時保存しました。OSのProjectフォルダは作成されません。

通知は現在の操作結果だけを説明し、デスクトップ版での保存成功と同じ文言を使わない。

### 5.4 Asset Import

- Asset LibraryのImport操作付近に「デスクトップ版」表示を付ける。
- ボタンのtitleで、OSファイル選択はデスクトップ版だけであることを説明する。
- 既存のクリック後通知は維持する。

### 5.5 Windows Build

- Buildボタン内または直近に「Desktop」表示を付ける。
- titleで、Windows向け作品フォルダ生成はデスクトップ版だけであることを説明する。
- 既存のクリック後通知は維持する。

### 5.6 AI Provider

- ブラウザーデモでは既存`Demo Provider`表示を維持する。
- Provider設定操作のtitleで、外部Providerへ接続しないことを説明する。
- 選択的コンテキストUIは、デモ応答の生成条件ではなく送信前確認フローの体験用である。

## 6. デスクトップ版

- ヘッダーバッジは「デスクトップ」とする。
- 新規Projectモーダルは通常フォルダへ保存する現行説明を維持する。
- 保存先ラベルは「保存先」とする。
- Import、Buildへデモ制限表示を出さない。
- 保存通知は「プロジェクトを保存しました」とする。

## 7. 空状態

M14B-1の作品完成ナビゲーターを空Projectの主導線とする。

- Character 0: 主人公ガイドを現在作業として表示する。
- Scene 0: 開始シーンガイドを後続段階として表示する。
- Asset 0: 現行の空表示に加え、ブラウザーデモではImport不可理由を近接表示する。
- 開始Sceneなし: Runtimeの説明と作品完成ナビゲーターの開始シーン段階を一致させる。

独立した空状態ごとに異なる「最初にすること」を競合表示しない。

## 8. アクセシビリティ

- 能力差を色だけで表現しない。
- `Desktop`、`ブラウザーデモ`などの文字を表示する。
- titleだけに重要情報を閉じ込めず、新規Projectモーダルと主要操作には可視テキストを置く。
- バッジへ説明可能なaccessible nameまたはtitleを付ける。

## 9. テスト

純粋関数:

- desktop能力で通常フォルダ保存、Import可、Build可を返す。
- browser demo能力で一時保存、Import不可、Build不可を返す。

実画面:

- 初期サンプルと新規デモProjectの両方で「ブラウザーデモ」が残る。
- デモ新規Projectモーダルに通常フォルダ保存の説明が出ない。
- デモ保存通知に一時保存と表示される。
- ImportとBuildを押す前にデスクトップ専用と分かる。
- デスクトップ版のProject作成・保存文言は従来どおりである。

## 10. 受け入れ条件

- 利用者がブラウザーデモを製品版の保存成功と誤認しない。
- 無効または利用不可の理由を操作前に画面上で理解できる。
- デスクトップ版ではデモ固有の案内が表示されない。
- 能力表示のためにProjectまたはSchemaを変更しない。
- `pnpm check`、`pnpm test`、`pnpm build`が成功する。
- 1280 × 720のブラウザーデモで実画面を確認する。
