# M10 設定資料庫・Story Bible設計 v0.1

## 1. 目的

世界観、場所、用語、人物の内面、シーンの場所・時間・意図を、作品制作中に検索、閲覧、編集できるようにする。
Runtimeに不要な秘密・伏線・制作メモは配布物へ含めず、Projectとの参照整合性を維持する。

## 2. Issueと受け入れ条件

### M10-1 Story Bibleドメイン

- `StudioStoryBible`はversion、Project ID、更新日時を持つ。
- 設定エントリーは世界、場所、組織、用語、アイテム、事件、その他を分類できる。
- 設定エントリーは名前、概要、詳細、タグ、任意の親場所を持つ。
- 人物補足は既存Character IDを参照し、背景、目的、秘密、口調、成長、関係メモ、タグを持つ。
- シーン補足は既存Scene IDを参照し、場所、時間帯、目的、伏線、制作メモ、登場Character IDを持つ。
- すべての変更は`StoryBibleCommand`を経由し、入力元を直接変更しない。
- エントリー、Character、Sceneの参照切れとID重複を拒否する。

### M10-2 Project別永続化

- デスクトップ版は`.studio/story-bible.json`へ原子的に保存する。
- ファイルが存在しないProjectは空のStory Bibleとして開く。
- EnvelopeのProject IDが異なる場合は読込・保存を拒否する。
- 不正version、不正参照、上限超過をRustとTypeScriptで拒否する。
- ブラウザー開発環境はメモリ内Gatewayで同じ保存・読込フローを再現する。
- Windows向けBuildへ`.studio/story-bible.json`を含めない。

### M10-3 設定資料UI

- 制作モードに「設定資料」を追加する。
- 「世界・場所」「人物」「シーン」を切り替えられる。
- 世界・場所では新規作成、編集、削除、カテゴリ絞り込み、名前・概要・タグ・詳細の検索ができる。
- 場所には別の場所を親として設定できる。
- 人物では既存Characterを選び、補足情報を編集できる。
- シーンでは既存Sceneを選び、場所、時間帯、目的、伏線、制作メモ、登場人物を編集できる。
- 場所の編集画面に、その場所を使用するシーンを表示する。

### M10-4 参照整合性と制作状況

- CharacterまたはSceneがProjectから削除された場合、対応する人物・シーン補足を除去する。
- 設定エントリー削除時は子場所の親参照とシーンの場所参照を解除する。
- 人物・シーン補足内のCharacter参照は現行Projectに合わせて整理する。
- 設定資料画面に、設定数、場所数、人物補足数、シーン補足数を表示する。
- 保存エラーを通知し、Project切替後に古いStory Bibleを保存しない。

## 3. データ契約

```ts
interface StudioStoryBible {
  version: 1;
  projectId: string;
  updatedAt: string;
  entries: StoryBibleEntry[];
  characterNotes: CharacterBibleNote[];
  sceneNotes: SceneBibleNote[];
}
```

エントリー:

```ts
interface StoryBibleEntry {
  id: string;
  category: "world" | "location" | "organization" | "term" | "item" | "event" | "other";
  name: string;
  summary: string;
  details: string;
  tags: string[];
  parentEntryId?: string;
}
```

人物補足:

```ts
interface CharacterBibleNote {
  characterId: string;
  background: string;
  goal: string;
  secret: string;
  speechStyle: string;
  arc: string;
  relationshipNotes: string;
  tags: string[];
}
```

シーン補足:

```ts
interface SceneBibleNote {
  sceneId: string;
  locationEntryId?: string;
  timeOfDay: string;
  purpose: string;
  foreshadowing: string;
  notes: string;
  characterIds: string[];
}
```

## 4. 上限

- 設定エントリー: 500件
- 人物補足: 500件
- シーン補足: 2,000件
- 名前: 120文字
- 概要・短文: 1,000文字
- 詳細・制作メモ: 20,000文字
- タグ: 1項目40文字、1レコード20件
- 保存JSON: 4 MiB

## 5. UI構成

```text
設定資料
├─ 世界・場所
│  ├─ 検索・カテゴリ
│  ├─ エントリー一覧
│  └─ 詳細編集・使用シーン
├─ 人物
│  ├─ Character一覧
│  └─ 目的・秘密・口調・成長・関係メモ
└─ シーン
   ├─ Scene一覧
   └─ 場所・時間帯・目的・伏線・登場人物・メモ
```

空の人物・シーン補足は保存せず、すべて空へ戻した場合は対応Noteを削除する。

## 6. 保存フロー

1. Project作成・読込後にStory Bibleを読み込む。
2. UIは`StoryBibleCommand`を親へ渡す。
3. 親は純粋関数でCommandを検証・適用する。
4. 画面状態を更新し、対象Project Sessionへ保存する。
5. Project切替時は保存チェーンを分離し、Project ID不一致をGatewayで拒否する。

## 7. テスト方針

- TypeScript domain: CRUD、入力非破壊、ID重複、親場所、参照検証、削除時の参照解除、Projectとのreconcile。
- Browser Gateway: 空Bible、保存・読込、Project分離、不正データ拒否。
- Rust storage: 往復、存在しないファイル、Project不一致、参照切れ、上限、原子的保存。
- UI: 検索、世界設定追加、場所追加、人物補足、シーンへの場所・登場人物割当、再読込。
- Build: Story Bibleが配布フォルダへ含まれない既存境界を維持する。

## 8. M10完了条件

- `pnpm test`
- `pnpm check`
- `pnpm build`
- `cargo fmt --manifest-path src-tauri/Cargo.toml --check`
- `cargo check --manifest-path src-tauri/Cargo.toml`
- `cargo test --manifest-path src-tauri/Cargo.toml`
- Project Schema再生成後に差分が残らない
- 実画面で設定資料の作成・関連付け・検索・再読込を確認
- `docs/roadmap.md`のM10項目を完了へ更新
