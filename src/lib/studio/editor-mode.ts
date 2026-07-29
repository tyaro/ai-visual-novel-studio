export type StudioEditorMode =
  | "chat"
  | "bible"
  | "characters"
  | "story"
  | "branches"
  | "variables"
  | "settings";

export interface StudioEditorModeOption {
  id: StudioEditorMode;
  icon: string;
  label: string;
}

export const STUDIO_EDITOR_MODES: readonly StudioEditorModeOption[] = [
  { id: "chat", icon: "✦", label: "制作アシスト" },
  { id: "bible", icon: "▤", label: "設定資料" },
  { id: "characters", icon: "人", label: "キャラクター" },
  { id: "story", icon: "◇", label: "ストーリー" },
  { id: "branches", icon: "⑂", label: "分岐" },
  { id: "variables", icon: "⌘", label: "変数" },
  { id: "settings", icon: "⚙", label: "作品設定" },
];
