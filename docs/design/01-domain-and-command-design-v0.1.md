# ドメインモデルとAI Command設計 v0.1

## 1. 設計目標

作品の正本を単一の `Project` として表現し、エディター、プレビュー、ランタイム、ビルダーが同じデータを読む。AIの出力を直接保存せず、型付きの `ProjectCommand` として検証してから適用する。

## 2. Project Model

```text
Project
├─ metadata: id, title, description, schemaVersion, timestamps
├─ characters: Character[]
├─ assets: Asset[]
├─ story: Story
│  ├─ startSceneId
│  └─ scenes: Scene[]
│     └─ nodes: dialogue | narration | choice | command | end
├─ variables: VariableDefinition[]
└─ settings: ProjectSettings
```

IDはプロジェクト内で安定し、表示名の変更では変えない。ファイル形式には `schemaVersion` を必須とし、将来の移行処理に利用する。

### Character

名前、役割、概要、特徴、表情と立ち絵アセットの対応を保持する。台詞ノードは表示名ではなくCharacter IDを参照する。

### Asset

背景、立ち絵、BGM、Voiceの共通メタデータを保持する。MVPではファイルをプロジェクト配下へコピーし、相対パスを保存する。バイナリ本体をProject JSONへ埋め込まない。

### Story

シーンは順序付きノードを持つ。選択肢の遷移先はScene ID、条件と副作用は変数に対する宣言的な式と操作で表す。MVPで任意コード実行は認めない。

### Runtime State

`Project` とは別に、現在のScene ID、Node位置、変数値、履歴を保持する。Projectは制作物、Runtime Stateはプレイ中の状態であり、互いに直接混在させない。

## 3. Project Command

最初のコマンド集合は次のとおり。

- `project.rename`
- `character.upsert`
- `asset.upsert`
- `story.scene.upsert`
- `story.start.set`
- `variable.upsert`
- `settings.update`
- `entity.delete`

すべてのコマンドは判別可能な `type` と `payload` を持つ。適用関数は元のProjectを変更せず、成功時に新しいProjectを返す。

- `project.rename` は `title` に加えて任意の `description` を受け取り、作品基本情報を同じコマンドで更新できる。
- UIから複数コマンドを一操作として適用するときは、作業用Projectへ全件を順に適用し、すべて成功した場合だけ結果を採用する。途中失敗時に部分更新を残さない。

## 4. 検証規則

- IDと必須文字列を空にしない。
- ゲーム画面の幅と高さは正の整数にする。
- 開始シーンは存在するScene IDだけを参照できる。
- Character、Asset、Sceneを削除するとき、Storyから参照中なら拒否する。
- 失敗は例外ではなく、機械判定可能なエラーコードと人間向けメッセージで返す。
- コマンド適用後だけ `updatedAt` を更新する。

## 5. AI Gateway境界

```text
User message
  -> Provider adapter
  -> Structured AI response
  -> ProjectCommand[] validation
  -> Command preview / user confirmation
  -> applyProjectCommand
  -> Project persistence
```

Provider固有のSDK型をドメイン層へ持ち込まない。AIから届くJSONは信頼せず、Rust側でも同じスキーマを検証する。破壊的コマンドや複数コマンドは、適用前に差分を表示し、ユーザー確認を要求する。

## 6. 永続化形式

MVPのプロジェクトディレクトリを次の形にする。

```text
my-novel/
├─ project.json
└─ assets/
   ├─ backgrounds/
   ├─ characters/
   ├─ bgm/
   └─ voice/
```

保存は一時ファイルへの書き込み後に置換する。読み込み時は `schemaVersion` を検査し、未知の新しいバージョンは上書きせず読み込みを拒否する。

## 7. Step 1の受け入れ条件

- TypeScriptで全モデルが表現されている。
- Project Commandの純粋な適用関数と主要な検証テストがある。
- エディターのモックUIが同じProject Modelを表示する。
- Svelteの型検査、単体テスト、フロントエンドビルド、Rustの `cargo check` が成功する。
