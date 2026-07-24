# Windowsエディター配布設計 v0.1

## 1. 目的

M5では、M4までに完成したエディター本体をWindows 10/11へ導入できる単一のセットアップ実行ファイルとして生成する。開発者が同じ手順を繰り返し、検査済み成果物とSHA-256を得られるローカルリリース経路も用意する。

受け入れ条件は次のとおり。

- `pnpm release:verify`でバージョンとWindows配布設定を検証できる。
- `pnpm release:windows`が静的検査、テスト、共有Schema確認、NSISビルドを順に実行する。
- 成功時にインストーラーとSHA-256を含むmanifestを`artifacts/windows/<version>/`へ収集する。
- release版エディター実行ファイルが起動し、M4の作品Build機能を利用できる。
- リリース手順、成果物、未署名版の注意点を文書化する。

## 2. 配布形式

成果物はTauri v2のNSISセットアップ1種類とする。

```text
artifacts/
└── windows/
    └── 0.1.0/
        ├── AI Visual Novel Studio_0.1.0_x64-setup.exe
        └── release-manifest.json
```

NSISを選ぶ理由:

- Windows用の単一`-setup.exe`として扱える。
- 現在のユーザーだけへインストールでき、管理者権限を要求しない。
- 日本語と英語を同じインストーラーへ含められる。
- MVP後の最初の配布経路として、MSIとの重複を避けられる。

## 3. インストーラー設定

- 対象OS: Windows 10/11 x64
- install mode: `currentUser`
- languages: `Japanese`, `English`
- language selection: OSの表示言語を使用
- compression: `lzma`
- WebView2: `downloadBootstrapper`

Windows 10/11では通常WebView2 RuntimeがOSとともに提供される。未導入または修復が必要な環境ではbootstrapperを取得するため、インストール時にインターネット接続を必要とする場合がある。この選択により、約127MB増えるoffline installerをM5成果物へ含めない。

## 4. バージョンの正本

リリース前に次の3箇所が同じSemVerであることを検証する。

- `package.json`
- `src-tauri/Cargo.toml`
- `src-tauri/tauri.conf.json`

`scripts/verify-release.mjs`は、バージョンに加えてNSIS target、WebView2方式、install mode、言語、bundle metadataを検証する。設定不整合を検出した場合はビルドを開始しない。

Cargo packageにはエディター本体とSchema生成ツールの複数binaryがあるため、`default-run`を`ai-visual-novel-studio`へ固定し、NSISが必ずエディター本体を収録することも検証する。

## 5. ローカルリリースパイプライン

```text
release:verify
  -> pnpm check
  -> pnpm test
  -> cargo test
  -> Rust型から共有Schemaを再生成
  -> Schemaが無変更であることを確認
  -> tauri build --bundles nsis
  -> installerをartifactsへコピー
  -> SHA-256付きrelease-manifest.jsonを生成
```

manifestには形式バージョン、製品名、アプリバージョン、対象、生成日時、署名状態、ファイル名、サイズ、SHA-256を記録する。生成日時が含まれるため、M5の「再現可能」はビット単位で同一のバイナリではなく、同じ検査と収集手順を反復できることを意味する。

途中で失敗した場合は非0で終了し、新しいmanifestを成功成果物として書き出さない。`artifacts/`とコンパイル成果物はGit管理しない。

## 6. スモークテスト

自動検査後、`src-tauri/target/release/ai-visual-novel-studio.exe`を起動して次を確認する。

- エディター画面が表示される。
- 新規Projectまたは既存Projectを開ける。
- Buildダイアログを開ける。
- 終了後にプロセスが残らない。

セットアップ自体の対話インストールは利用者環境を変更するため、M5の自動スモークテストには含めない。生成物の存在、サイズ、SHA-256はmanifest生成時に検証する。

## 7. M5境界

M5に含めないもの:

- Windowsコード署名
- Microsoft Store配布
- MSI
- WebView2 offline installer / fixed runtime
- 自動アップデート
- macOS / Linux向けエディター配布
- GitHub Releasesへの自動公開

未署名インストーラーはブラウザーから取得した際にMicrosoft Defender SmartScreenの警告が表示される可能性がある。一般公開前にコード署名を次のリリース課題として扱う。
