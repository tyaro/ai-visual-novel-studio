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

## 9. M12A-2 Scene終端・遷移契約

RuntimeではChoiceを選んだ時点で対象Sceneへ移動し、Endでは進行が停止する。分岐マップと経路検査がRuntimeより多い辺を表示しないよう、Sceneの実行可能範囲を次へ統一する。

- Scene内で最初に現れるChoice、Jump、Branch、Endを終端Nodeとする。
- Choice / Jump / Branchでは、その終端Nodeが持つ遷移だけをSceneの出辺とする。
- Endでは出辺を持たず、明示Endingとして扱う。
- 終端NodeがなくNode列を最後まで実行できるSceneは、Runtimeと同じ暗黙Endingとして扱う。
- 最初の終端Nodeより後ろのNodeは種類を問わず到達不能警告の対象にする。
- Command、Dialogue、Narrationは終端Nodeまで順に実行可能とする。
- 条件式の値を含む状態空間探索は行わず、Choice条件とBranchのtrue / falseは「取り得る経路」として扱う。

この契約はM12A-1の「Jump / Branch以降」をRuntime実挙動へ合わせて一般化するもので、Project JSON形状は変更しない。

## 10. 分岐分析契約

分岐分析はUIへ依存しない純粋関数とし、Scene終端・遷移抽出をInspectorと共有する。

```ts
interface BranchAnalysis {
  scenes: BranchSceneSummary[];
  transitions: SceneTransition[];
  endings: EndingRoute[];
  cycles: BranchCycle[];
  exploredSceneCount: number;
  pathLimitReached: boolean;
}
```

- Scene一覧には開始Scene、到達可否、明示／暗黙Ending、出辺を含める。
- Ending一覧にはEnding名、Scene、明示／暗黙、開始Sceneからの到達可否、最短の代表経路を含める。
- 代表経路はScene単位の幅優先探索で求める。同じSceneは最短経路を確定した後に再展開しない。
- 探索Scene数は既定1,000件を上限とし、上限到達時は分析結果へ`pathLimitReached`を立てる。
- 上限到達時に未探索のSceneとEndingは「未到達」と断定せず、到達可否が未確認であることをUIへ明示する。
- 循環は有向グラフの強連結成分で検出し、自己遷移も循環として扱う。
- 循環があっても分析全体は失敗させず、循環Scene群と上限状態を利用者へ表示する。
- 存在しない遷移先はProject Command / Rust境界で拒否済みだが、分析関数は不正入力でも例外を投げず未到達辺として保持する。

## 11. 分岐マップ・Ending一覧UI

- 制作モードへ「分岐」を追加し、Project全体の読み取り専用分析画面を表示する。
- マップは各Sceneをカードとして表示し、START、到達不能、ENDING、CYCLEの状態を区別する。
- Choice、Jump、Branch成立、Branch不成立を異なる辺ラベルで表示する。
- Sceneカードまたは遷移先を選ぶとStory Editorの対象Sceneを開く。
- Ending一覧では到達可能なEndingを先に表示し、代表経路をScene名の連なりで表示する。
- 暗黙Endingと未到達Endingを明示し、名前のないEndは「名称未設定」と表示する。
- Scene数、辺数、到達可能Ending数、循環数を概要として表示する。
- マップとEnding一覧はProjectを変更せず、Undo / Redo履歴にも追加しない。

## 12. Build前検査ゲート

Buildモーダルを開いた時点とBuild実行直前の両方で`inspectProject`を再評価する。

- `error`が1件以上ある場合、出力先が選択済みでもBuild開始を禁止する。
- `warning`だけがある場合、件数と代表項目を表示し、利用者が「注意を確認して続行」を明示した後だけBuildを許可する。
- `info`だけの場合は確認を要求しない。
- Projectが変わるかBuildモーダルを開き直した場合、warning確認状態を破棄する。
- ゲート不通過時はProject保存とRust Build Commandを呼ばない。
- 「詳しく確認」から制作アシストのProject Inspectorを開けるようにする。
- Rust側のProject・Asset検証は防御境界として従来どおりBuild開始後にも実行する。

## 13. M12A-2受け入れ条件

- Choice / Jump / Branch / EndのRuntime終端規則と同じ辺だけを分岐マップへ表示する。
- 開始Sceneから到達可能／不能なSceneと、明示／暗黙Endingを一覧できる。
- 各到達可能Endingへ最短の代表経路を表示できる。
- 自己循環と複数Scene循環を検出し、探索上限を超えてもUIが停止しない。
- SceneカードからStory Editorの対象Sceneへ移動できる。
- error findingがあるProjectでは保存・Build Commandを開始しない。
- warning findingがあるProjectでは利用者の明示確認前にBuildを開始しない。
- 問題なし、または確認済みwarningだけのProjectは従来のWindows Buildへ進める。
- TypeScript全テスト、製品ビルド、実画面確認が成功する。

## 14. M12A-2実装結果

- Scene終端と遷移抽出を純粋関数へ統一し、Choice / Jump / Branch / End後の到達不能警告をInspectorと共有した。
- 幅優先探索による最短のEnding代表経路、明示／暗黙Ending、未到達Scene、Tarjan法による循環、1,000 Sceneの探索上限と上限時の未確認状態を分析・表示できるようにした。
- 制作モードへ読み取り専用の分岐マップとEnding一覧を追加し、Sceneと遷移先からStory Editorへ移動できるようにした。
- Buildモーダルにerror停止、warning明示確認、Project変更時の確認破棄を追加し、実行直前にも再検査する二重ゲートにした。
- errorまたは未確認warningでゲートを通過しない場合は、Project保存とRust Build Commandを開始しない。
- TypeScriptの型検査、136件の単体テスト、製品ビルド、実ブラウザでのJump経路・暗黙Ending・終端後警告を確認した。
