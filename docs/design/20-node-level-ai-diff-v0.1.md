# Node単位AI差分表示設計 v0.1

## 1. 対象

M13B-3では、AI提案の試適用差分をScene丸ごとだけでなく、Scene内Nodeの追加・更新・削除まで表示する。

- 既存のProject / Character / Scene / Variable / Settings差分を維持する
- 同一Scene内のNode差分を`added` / `updated` / `deleted`で一覧する
- Node差分はProvider非依存の純粋関数として計算する
- 未適用のままProjectを変更しない既存境界を維持する

次はM13B-3に含めない。

- 固定制作ガイドの追加
- Node単位の差分からEditorへ自動ジャンプする導線
- フィールド単位の行差分や文字単位diff
- AI Command許可リストの変更
- Project Schema変更

固定ガイド追加は`docs/design/21-fixed-guide-expansion-v0.1.md`で定義する。

## 2. 差分契約

```ts
type AiDiffEntity =
  | "project"
  | "character"
  | "scene"
  | "node"
  | "variable"
  | "settings";

interface AiDiffItem {
  kind: "added" | "updated" | "deleted";
  entity: AiDiffEntity;
  id: string;
  label: string;
  sceneId?: string;
}
```

### 2.1 SceneとNodeの出し分け

- Scene追加: `entity: "scene"` の`added`のみ（内包Nodeは個別に出さない）
- Scene削除: `entity: "scene"` の`deleted`のみ
- Scene更新:
  - タイトル / 背景 / BGMなどSceneメタデータが変われば`entity: "scene"`の`updated`
  - Nodeの追加・更新・削除は`entity: "node"`として個別に出す
  - Nodeだけが変わった場合はSceneの`updated`を出さない

### 2.2 Nodeラベル

- `シーン名 · Node種別 · 要約`の形式とする
- 種別は日本語（台詞、ナレーション、選択肢、コマンド、演出、ジャンプ、分岐、エンディング）
- 要約は台詞/ナレーション本文の先頭、演出Action名、ジャンプ先など短い決定的文字列
- `sceneId`に所属Scene IDを入れる

## 3. 計算境界

- `previewAiProposal`内の`diffProjects`を拡張する
- Node比較はNode ID単位。同一IDで`JSON.stringify`が異なれば`updated`
- 順序変更のみ（内容同一）は差分に含めない
- 試適用失敗時は従来どおりバッチ全体を拒否し、差分を出さない

## 4. UI

`AiProposalCard`は`entity: "node"`を既存リストへ追加表示する。

- `node · {id}`と`sceneId`が分かる表示にする
- 適用 / 破棄 / 差分なし時の無効化は現行どおり
- 共通Undo / 下書き保護との関係は変えない

## 5. テスト方針

- TypeScript: Sceneメタ更新、Node追加、Node更新、Node削除、Scene追加、Scene削除、順序のみ変更は非差分
- 既存のCharacter / Variable差分テストが壊れないこと
- UI: Node差分がカードに表示されること（単体または既存プレビュー経路）

## 6. 受け入れ条件

- Scene内Nodeの追加・更新・削除が一覧できる
- Sceneメタデータ変更とNode変更を区別できる
- 既存のエンティティ差分サマリを維持する
- 未適用のままProjectを変更しない
- `pnpm check` / `pnpm test` / `pnpm build`が成功する
- `docs/roadmap.md`のM13B-3を完了へ更新する
