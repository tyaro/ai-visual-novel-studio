# キーボード操作と支援技術設計 v0.1

## 1. 目的

マウスを使わずに主要な制作、試遊、確認操作を完了でき、モーダル表示中にフォーカスを見失わないUIへ整える。

M14C-1の視認可能なfocus ringとM14C-2の表示状態を維持し、Project Command、Editor draft、Runtime Stateの契約は変更しない。

## 2. 現状監査

2026-07-29時点で次を確認した。

- New Project、Build、AI Settings、Draft Guard、Project Search、Runtime Libraryに共通focus trapがない。
- Project Search以外は初期focusが明示されていない。
- Escapeで閉じられるmodalと閉じられないmodalが混在する。
- modalを閉じた後に起点buttonへfocusを戻す共通契約がない。
- Character EditorとStory Editorに`＋`、`↑`、`↓`、`×`だけのbuttonが残っている。
- 制作mode、Asset type、entity選択の一部は選択色だけで状態を示す。

## 3. Modal focus契約

共通Svelte action `modalFocus`を導入する。

対象:

1. New Project
2. Build
3. AI Settings
4. Draft Guard
5. Project Search
6. Runtime Library
7. Game Menu

modalを開いたとき:

- `[data-modal-initial-focus]`を最優先でfocusする。
- 指定がなければ最初の有効なfocusable elementをfocusする。
- focusable elementがなければ`tabindex="-1"`を持つdialog自身をfocusする。
- 開く直前の`document.activeElement`をfocus return先として記録する。

modal表示中:

- `Tab`を最終要素から先頭へ循環させる。
- `Shift+Tab`を先頭から最終要素へ循環させる。
- programmatic focusがdialog外へ移った場合もdialog内へ戻す。
- `Escape`は各modalの既存busy制約を尊重して閉じる。
- Draft Guardの`Escape`は変更を破棄せず「編集を続ける」と同じ動作にする。

modalを閉じたとき:

- 起点elementがDOM上に残り、disabledでなければfocusを戻す。
- 起点が消えた場合は無理に別の操作へ移さない。

Player SettingsはRuntime操作に付随する非modal panelである。既存のEscape closeは維持するが、背面操作をfocus trapしない。

## 4. FormとEnter

New Projectは`form`として扱う。

- 作品名inputへ初期focusする。
- Enterは有効な場合だけProject作成をsubmitする。
- `選択`、`デモ`、`キャンセル`は`type="button"`のままとする。
- 全windowへ届くEnter handlerは使用しない。

これにより、他のbutton上のEnterが意図せずProject作成になる経路をなくす。

## 5. 選択状態

表示色だけに依存しないよう、次をDOM状態として公開する。

- 制作mode: `aria-pressed`
- Asset type: `aria-pressed`
- Story Bible type: `aria-pressed`
- Character、Scene、Node、Variableの現在選択: `aria-current="true"`
- Workspace mode、Auto、Skip: 既存`aria-pressed`を維持
- Runtime状態: 既存の`READY`、`RUNNING`文字を維持

tab semanticsを使う既存UIでは`role="tab"`と`aria-selected`を維持する。

## 6. Icon-only button

視覚上は記号を維持してよいが、次のbuttonに文脈を含む`aria-label`を付ける。

- Character追加
- Scene追加
- Node追加
- Nodeを上／下へ移動
- Choice削除
- Choice effect削除
- Command effect削除
- Game menuを閉じる

既に一意な読み上げ名を持つclose、送信、Runtime進行buttonは変更しない。

## 7. Tab順

DOMの意味順をTab順とし、正の`tabindex`は追加しない。

主要経路:

1. topbarのProject操作
2. Workspace表示toolbar
3. 制作mode
4. 現在Editorの一覧、form、Apply
5. Runtime開始、再生、記録、初期化
6. Asset type、Import、Asset管理

modal表示中はこの背面経路へTabを移さない。

## 8. 自動検査

ブラウザー実画面で次を自動収集する。

- accessible nameが空の有効button
- labelまたはARIA nameがないinput、select、textarea
- accessible nameがないdialog
- 重複ID
- modal表示中にTab操作でfocusがdialog外へ出た回数
- browser console error

重大違反を0件とし、結果を検証記録へ残す。

## 9. 実画面手順

1. `Tab`と`Enter`で制作modeを切り替える。
2. Editor draftを変更し、別modeへ移動してDraft Guardを開く。
3. `Shift+Tab`と`Tab`でfocusが循環することを確認する。
4. `Escape`で「編集を続ける」と同じ結果になり、起点へfocusが戻ることを確認する。
5. New Projectを開き、作品名へ初期focusされることを確認する。
6. `Tab`を繰り返して背面へfocusが出ないことを確認する。
7. `Escape`で閉じ、`新規`buttonへfocusが戻ることを確認する。
8. Runtimeをキーボードで開始し、SlotsまたはBacklogを開く。
9. Runtime Library内でfocusを循環し、Escape後に起点へ戻ることを確認する。

## 10. 受け入れ条件

- マウスを使わず主要な制作mode切替、Apply、Discard、Runtime開始ができる。
- 対象modal内でTab／Shift+Tabが循環し、背面へfocusが移らない。
- 対象modalを閉じた後に、DOM上に残る起点操作へfocusが戻る。
- icon-only buttonが文脈を含むaccessible nameを持つ。
- 選択状態を色以外のARIA状態または文字でも取得できる。
- 自動アクセシビリティsmoke検査で重大違反が0件である。
- `pnpm check`、`pnpm test`、`pnpm build`が成功する。
