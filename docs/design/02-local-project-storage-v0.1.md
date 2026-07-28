# ローカルプロジェクト・ストレージ設計 v0.1

## 1. 目的

M1では、作品をWindows上の通常フォルダとして新規作成、保存、再オープンできるようにする。クラウドや独自データベースへ依存せず、Project JSONとアセットだけで作品を移動・バックアップできることを優先する。

## 2. プロジェクトディレクトリ

```text
my-novel/
├─ project.json
├─ .autosave/
│  └─ project.autosave.json
└─ assets/
   ├─ .thumbnails/
   ├─ backgrounds/
   ├─ characters/
   ├─ bgm/
   └─ voice/
```

- `project.json` が作品の正本。
- アセットはプロジェクト外の絶対パスを参照せず、必ず `assets/` 配下へコピーする。
- Project JSONには `/` 区切りのプロジェクト相対パスだけを保存する。
- `.autosave/project.autosave.json` は未保存変更の復旧用であり、手動保存成功後に削除する。
- 画像サムネイルは再生成可能なキャッシュとして `assets/.thumbnails/` に置く。

## 3. 共有スキーマ

Rustの `Project` 構造体をシリアライズ契約の実装元とし、Schemarsで現行の `schemas/project-v2.schema.json` を生成する。TypeScriptは同じJSON SchemaをAjvで検証する。

Rustテストで生成結果とチェックイン済みJSON Schemaを比較し、Rust型の変更時にスキーマ更新漏れを検出する。TypeScriptの型はJSONのフィールド名、列挙値、optional/nullの扱いを共有スキーマと一致させる。

未知の `schemaVersion` は読み込みも保存も拒否し、元ファイルを上書きしない。

## 4. Rustコマンド境界

Frontendから利用できるコマンドは次に限定する。

- `create_project`: 親フォルダと作品名から新規プロジェクトを作る。
- `open_project`: `project.json` またはプロジェクトフォルダを検証して開く。
- `save_project`: Project全体を検証し、正本へ原子的に保存する。
- `autosave_project`: Project全体を検証し、復旧ファイルへ原子的に保存する。
- `recover_project`: 復旧ファイルを検証してエディターへ返す。正本はまだ変更しない。
- `discard_recovery`: 復旧ファイルを破棄する。
- `import_asset`: 選択されたファイルを検証し、プロジェクト配下へコピーしてAssetを返す。

FrontendはOSパスを直接読み書きしない。Tauri Dialogプラグインはユーザーが入力元・保存先を選択するためだけに使い、実処理は専用Rustコマンドへ渡す。

## 5. 保存と復旧

保存は同一ディレクトリの一時ファイルへUTF-8 JSONを書き、flushと同期後に正本へ置換する。途中で失敗した場合は既存の正本を維持する。

Project Command適用後にエディターをdirtyにし、最後の変更から1.2秒後にautosaveする。手動保存成功後はdirtyを解除し、復旧ファイルを削除する。

プロジェクトを開くとき、復旧ファイルが正本より新しければ復旧バナーを表示する。

- 「復旧する」: autosave内容を読み込み、dirty状態で編集を再開する。
- 「破棄する」: autosaveだけを削除し、正本を表示し続ける。

## 6. アセット検証

| 種別 | 許可形式 | 最大サイズ | 追加検証 |
|---|---|---:|---|
| 背景・立ち絵 | PNG, JPEG, WebP | 100 MiB | デコード可能、1〜16384px |
| BGM | MP3, OGG, WAV, FLAC | 250 MiB | 拡張子と実ファイル |
| Voice | MP3, OGG, WAV, FLAC, M4A | 250 MiB | 拡張子と実ファイル |

画像は320×180以内のPNGサムネイルを生成する。ファイル名は安全なASCII表現へ正規化し、衝突しないIDを付与する。対応外形式、空ファイル、サイズ超過、壊れた画像はコピー前に拒否する。

`import_asset` が返したAssetは、Frontendで `asset.upsert` Project Commandとして適用する。これにより、AI以外のUI操作でもProject変更経路を統一する。

## 7. ブラウザー開発モード

Tauri外のブラウザーではOSファイルダイアログを利用できないため、メモリ内のProject Gatewayを使う。新規作成、Project Command、dirty表示、自動保存状態のUI確認を可能にするが、実ファイル保存とは明確に区別する。

## 8. M1受け入れ条件

- 空の新規作品を任意の親フォルダ配下へ作成できる。
- 保存後にアプリを再起動して同じProject JSONを開ける。
- RustとTypeScriptが同じProject v1 JSON Schemaを検証する。
- 対応画像を取り込み、プロジェクト相対パスとサムネイルが生成される。
- 未保存変更がautosaveされ、次回オープン時に復旧または破棄できる。
- 不正JSON、未知schemaVersion、参照不整合、対応外アセットを安全に拒否する。
- TypeScript型検査、Frontendテスト、Rustテスト、Vite build、Tauri `cargo check` が成功する。
