# Windowsエディターのリリース手順

## 対象成果物

AI Visual Novel Studio v0.1は、Windows 10/11 x64向けのNSISセットアップ実行ファイルとして配布する。

```text
artifacts/windows/<version>/
├── AI Visual Novel Studio_<version>_x64-setup.exe
└── release-manifest.json
```

`release-manifest.json` schema v2には、対象version、Git revision、ファイルサイズ、SHA-256、アプリ本体とインストーラーの実際のAuthenticode状態を記録する。`artifacts/`はGit管理しない。

## 前提

- Node.js 22以降
- pnpm 10以降
- Rust stable
- Microsoft C++ Build Tools
- インターネット接続
- コミット済みで変更のないGit作業ツリー

WebView2がない環境では、インストーラーがMicrosoftのbootstrapperを取得する。Windows 10/11では通常、WebView2 RuntimeがOSとともに提供される。

## 設定だけを検証する

```powershell
pnpm release:verify
```

次のversionが一致すること、エディター本体がCargoの既定binaryであること、NSIS設定を検証する。

- `package.json`
- `src-tauri/Cargo.toml`
- `src-tauri/tauri.conf.json`

## インストーラーを生成する

```powershell
pnpm install --frozen-lockfile
pnpm release:windows
```

`release:windows`は次を順に実行する。

1. Git作業ツリーがクリーンであることを確認する。
2. Svelte / TypeScript検査とフロントエンドテストを実行する。
3. Rustテストを実行する。
4. 共有Schemaを再生成し、差分がないことを確認する。
5. Tauri release版とNSISインストーラーをビルドする。
6. インストーラーを`artifacts/windows/<version>/`へコピーする。
7. SHA-256付きmanifestを生成する。
8. manifestと成果物を再読込し、完全性と署名状態を検証する。

失敗時は非0で終了し、新しいmanifestは生成しない。再実行時は、同じversionのインストーラーとmanifestだけを置き換える。

## 成果物を独立検証する

```powershell
pnpm release:verify-artifacts
```

現在のソースversionとGit revision、manifest schema、ファイル名、サイズ、SHA-256、Authenticode状態を再検証する。成果物を公開先へコピーした後も、対象directoryを引数に指定して同じ検証を実行できる。

```powershell
node scripts/verify-windows-artifacts.mjs D:\path\to\release
```

ソース更新後に古い成果物が残っている場合や、インストーラーが変更・破損している場合は失敗する。

## 署名済み成果物を生成する

Windows証明書ストアへコード署名証明書を導入し、証明書発行元の案内に従ってtimestamp URLを確認する。秘密鍵、PFX、パスワードはリポジトリへ保存しない。

```powershell
$env:WINDOWS_CERTIFICATE_THUMBPRINT = "<40桁のthumbprint>"
$env:WINDOWS_TIMESTAMP_URL = "<certificate-authority-http-or-https-timestamp-url>"

pnpm release:windows:signed
pnpm release:verify-artifacts:signed
```

署名設定はtemporary Tauri configとしてビルド時だけ使用し、処理終了後に削除する。digest algorithmは`sha256`へ固定する。署名必須モードでは、アプリ本体とNSISインストーラーの両方がWindowsから`Valid`と判定されなければ失敗する。

## スモークテスト

インストーラー生成後、まず未インストールのrelease版を起動する。

```powershell
.\src-tauri\target\release\ai-visual-novel-studio.exe
```

エディター起動、新規/既存Project、Buildダイアログを確認して終了する。セットアップの対話実行はWindows環境を変更するため、自動リリース処理には含めない。

## 公開前の注意

証明書なしで実行する`release:windows`の成果物は未署名である。ブラウザーから取得した場合はMicrosoft Defender SmartScreenの警告が表示される可能性がある。一般公開用ビルドではコード署名証明書を準備し、`release:windows:signed`と`release:verify-artifacts:signed`が成功した成果物だけを配布する。

versionを上げるときは、3つのversionを同時に更新し、全検査とスモークテストを再実行する。
