# Windowsリリース完全性・署名準備設計 v0.1

## 1. 目的

M6では、M5で生成できるWindowsインストーラーについて、ファイル完全性とAuthenticode署名状態を独立して検証できるようにする。コード署名証明書を取得した後は、同じリリース経路を署名必須モードへ切り替えられるようにする。

受け入れ条件は次のとおり。

- release manifestの`signature`を固定値ではなく、Windowsが返す実際のAuthenticode状態から生成する。
- `pnpm release:verify-artifacts`でversion、Git revision、サイズ、SHA-256、署名状態を再検証できる。
- 署名が壊れている、信頼できない、またはmanifestと一致しない成果物を拒否する。
- `pnpm release:windows:signed`は署名設定または有効な署名がない場合に失敗する。
- コード署名の秘密鍵、証明書本体、パスワードをGitやmanifestへ保存しない。
- 証明書がない開発環境では、従来どおり未署名成果物を生成・検証できる。

## 2. Manifest v2

`release-manifest.json`をschema version 2へ更新する。

```json
{
  "schemaVersion": 2,
  "productName": "AI Visual Novel Studio",
  "version": "0.1.0",
  "sourceRevision": "<40桁のGit commit>",
  "signed": false,
  "signature": {
    "application": {
      "status": "NotSigned",
      "signerSubject": null,
      "signerThumbprint": null,
      "timestampSubject": null
    },
    "installer": {
      "status": "NotSigned",
      "signerSubject": null,
      "signerThumbprint": null,
      "timestampSubject": null
    }
  },
  "files": [
    {
      "name": "AI Visual Novel Studio_0.1.0_x64-setup.exe",
      "bytes": 0,
      "sha256": "<64桁hex>"
    }
  ]
}
```

`signed`はアプリ本体とインストーラーの両方が`Valid`の場合だけ`true`とする。`NotSigned`は通常モードで許可する。`HashMismatch`、`NotTrusted`、`UnknownError`などは、署名必須でない場合も成果物異常として拒否する。

署名者情報は公開証明書のsubjectとthumbprintだけを記録する。秘密鍵や資格情報は含めない。

## 3. Authenticode検査

Windows標準の`Get-AuthenticodeSignature`を非対話PowerShellから呼び出し、JSONとしてNode.jsへ返す。

検査対象:

- `src-tauri/target/release/ai-visual-novel-studio.exe`
- `src-tauri/target/release/bundle/nsis/*_<version>_x64-setup.exe`
- `artifacts/windows/<version>/*_<version>_x64-setup.exe`

manifest生成前にアプリ本体とNSISインストーラーを検査する。独立検証では配布対象のインストーラーを再検査し、manifestのinstaller状態と一致することを確認する。

## 4. 独立成果物検証

```text
release:verify-artifacts
  -> Manifest v2構造
  -> 現在のアプリversion / product metadata
  -> 現在のGit HEAD
  -> 成果物の存在と単一性
  -> byte size
  -> SHA-256
  -> Authenticode状態
```

`--require-signature`ではさらに次を要求する。

- manifestの`signed`が`true`
- アプリ本体とインストーラーの記録が`Valid`
- 配布インストーラーの現在の状態が`Valid`
- signer thumbprintが空でない
- アプリ本体とインストーラーにtimestamp署名がある

成果物を公開場所へコピーした後にも同じコマンドを実行できる。現在のGit HEADとmanifestのrevisionが違う場合は、古いソースから作られた成果物として拒否する。

## 5. 署名設定

Windows証明書ストアへコード署名証明書を導入した後、次の環境変数を設定する。

- `WINDOWS_CERTIFICATE_THUMBPRINT`: 証明書thumbprint
- `WINDOWS_TIMESTAMP_URL`: 証明書発行元が指定するHTTP(S) timestamp URL

digest algorithmは`sha256`へ固定する。値が揃った場合だけ、一時Tauri configへ次を設定する。

```json
{
  "bundle": {
    "windows": {
      "certificateThumbprint": "<thumbprint>",
      "digestAlgorithm": "sha256",
      "timestampUrl": "<timestamp URL>"
    }
  }
}
```

一時configはOSのtemporary directoryに作成し、成功・失敗にかかわらず削除する。thumbprintは空白を除去して40桁hexで検証する。timestamp URLはHTTPまたはHTTPSを許可し、資格情報をURLへ含めることは禁止する。署名後は、実際の署名者thumbprintが指定した証明書と一致することを確認する。

`pnpm release:windows:signed`は署名設定を必須とし、ビルド後のアプリ本体とインストーラーが両方`Valid`でなければmanifestを生成しない。

## 6. コマンド

```powershell
# 証明書なしで開発用成果物を生成
pnpm release:windows

# 既存成果物を完全性検証
pnpm release:verify-artifacts

# 証明書設定と有効な署名を必須にして生成
pnpm release:windows:signed

# 既存成果物へ有効な署名を要求
pnpm release:verify-artifacts:signed
```

## 7. M6境界

M6に含めないもの:

- コード署名証明書の購入・発行
- PFX、秘密鍵、パスワードの生成・保存
- Windows証明書ストアへの証明書import
- 特定の認証局やAzure signing serviceの選定
- GitHub Actions / Releases
- Microsoft Store提出
- 自動アップデート

これらは配布主体、証明書、公開先が決まった後の運用課題として扱う。
