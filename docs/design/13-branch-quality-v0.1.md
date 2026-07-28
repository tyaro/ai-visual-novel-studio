# M12 分岐品質設計 v0.1

## 1. 目的

M11までの単一条件、Choice、Jump、到達性検査を土台に、選択肢を増やさず条件で物語を分岐できるようにする。その後、同じ遷移グラフを分岐マップ、Ending経路検査、Build前検査ゲートへ再利用する。

M12Aは変更範囲を次の二単位へ分ける。

- M12A-1: AND / OR複合条件、条件分岐Node、Runtime、Inspector、Story Editor
- M12A-2: 分岐マップ、全Ending一覧、到達可能経路、Build前検査ゲート

データ形状とRuntime意味論をM12A-1で先に固定し、M12A-2がUI独自の遷移解釈を持たない構成にする。

## 2. M12A-1の対象

### 2.1 条件式

既存の単一条件を互換性のあるLeafとして維持し、AND / OR Groupを追加する。

```ts
interface VariableCondition {
  variableId: string;
  operator: "eq" | "neq" | "gt" | "gte" | "lt" | "lte";
  value: string | number | boolean;
}

interface ConditionGroup {
  operator: "and" | "or";
  conditions: VariableCondition[];
}

type ConditionExpression = VariableCondition | ConditionGroup;
```

- Groupの子は単一条件だけとし、Groupの入れ子はM12A-1へ含めない。
- Groupは2件以上8件以下の条件を持つ。
- AND / ORの全Leafを検証し、無効なLeafが一つでもあればRuntime開始・Project Command・OS読込を失敗させる。
- Choiceの`condition`は従来の単一条件と新しいGroupの両方を受け取る。
- 既存の単一条件JSONは形を変えずに読み込める。

### 2.2 条件分岐Node

```ts
interface BranchNode {
  id: string;
  type: "branch";
  condition: ConditionExpression;
  trueSceneId: string;
  falseSceneId: string;
}
```

- 条件成立時は`trueSceneId`、不成立時は`falseSceneId`のScene先頭へ移動する。
- BranchはCommand / Jumpと同じ自動実行Nodeで、Runtime履歴へ追加しない。
- 遷移後は対象Scene先頭のCommand / Jump / Branchを続けて安定化する。
- 自動実行上限1,000 NodeへBranchも含め、循環時は`AUTOMATIC_STEP_LIMIT`で停止する。
- true / falseの両SceneはProject内に存在する必要がある。同じSceneや自己遷移は許容するが循環保護の対象にする。
- Branch以降の同一Scene内Nodeは到達不能とする。

## 3. 編集・参照整合性

- Story EditorのNode種別へ「条件分岐」を追加する。
- Choice条件は「単一条件」と「AND / OR複合条件」を切り替え、最大8件まで編集できる。
- Branch Editorでは条件式、成立時Scene、不成立時Sceneを一画面で編集する。
- 変数がない場合は条件・Branchを新規作成できず、既存の不正参照はApplyできない。
- Scene削除はBranchのtrue / false遷移から参照されている場合も拒否する。
- Variable削除はChoiceまたはBranchの単一・複合条件から参照されている場合も拒否する。
- Scene複製では、Branchのtrue / false遷移が複製元自身を指す場合だけ複製先へ向け直す。
- Node複製では条件と遷移先をそのまま維持する。
- AI提案は従来どおり`story.scene.upsert`を通し、同じProject Command検証を受ける。

## 4. Inspector契約

- 到達可能性ではChoice、Jump、Branchのtrue / falseを遷移辺として扱う。
- Ending到達性ではBranchの両辺を「取り得る経路」として扱う。M12A-1では変数値を含む状態空間探索は行わない。
- 最初のJumpまたはBranch以降にあるNodeへ到達不能警告を出す。
- Choice / Branchの条件から参照される変数を使用中として扱う。
- Inspectorの遷移抽出はM12A-2の分岐マップとEnding経路検査で共通化できる純粋関数へ分離する。

## 5. Schema・保存契約

今回の形状は、既存の単一条件と既存Nodeをそのまま有効に保つ追加変更であるため`schemaVersion: 2`を維持する。Rust型から`schemas/project-v2.schema.json`を再生成し、TypeScriptとRustの両方で同じProjectを検証する。

- 古いv2 Projectは変更なしで読み込める。
- BranchまたはCondition Groupを含むProjectもv2として保存・再読込できる。
- Rustは条件数、変数参照、値型、比較演算子、両遷移先を検証する。
- Schema生成後に未反映差分を残さない。

## 6. M12A-1受け入れ条件

- 既存Choiceへ2〜8件のAND / OR条件を設定し、Runtimeで正しく表示可否を判定できる。
- Story EditorからBranchを追加し、成立・不成立のSceneへRuntimeが自動遷移する。
- Branch連鎖と循環をJumpと同じ上限で安全に処理する。
- 不正な条件数、変数参照、値型、比較、遷移先をProject CommandとRust読込境界の両方で拒否する。
- Scene / Node複製とScene / Variable削除でBranch・複合条件の参照整合性を維持する。
- InspectorがBranchの両辺を到達性とEnding到達性へ含め、Branch以降のNodeを警告する。
- 既存の単一条件、Choice、Jump、Quick Save / Load、Sceneプレビューを壊さない。
- TypeScript / Rustの全テスト、Schema再生成、製品ビルド、実画面確認が成功する。

## 7. M12A-2への引き継ぎ

M12A-2ではM12A-1の遷移抽出を利用し、次を実装する。

- SceneをNode、Choice / Jump / Branchを辺とする分岐マップ
- Ending名、Scene、到達可能性、代表経路の一覧
- 循環と探索上限を持つ経路探索
- Inspectorの`error`件数をBuild開始前に判定する検査ゲート
- warningを確認して続行する契約と、error時にBuildを開始しない契約

## 8. M12A-1実装結果

- TypeScript / Rustへ同じCondition ExpressionとBranch Nodeを追加した。
- Story Editorで単一条件と2〜8件のAND / OR条件を切り替え、Branchの両遷移先を編集できる。
- Runtime、Inspector、Scene / Node複製、Scene / Variable削除保護をBranchへ対応させた。
- Rust生成SchemaとOS側のProject保存・再読込をBranch / Condition Groupで検証した。
- 狭いNode設定欄でも横スクロールを発生させず条件を編集できる縦配置にした。
- 自動テスト、製品ビルド、実画面でのBranch成立経路を確認した。
