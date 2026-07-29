export type StudioBusyAction =
  | "create"
  | "open"
  | "save"
  | "recover"
  | "import"
  | null;

export type StudioAutosaveState =
  | "idle"
  | "pending"
  | "saving"
  | "saved"
  | "error";

export function getSaveStateLabel(
  action: StudioBusyAction,
  autosave: StudioAutosaveState,
  dirty: boolean,
  hasSession: boolean,
  native: boolean,
): string {
  if (action === "save") return "保存中…";
  if (autosave === "saving") return "自動保存中…";
  if (autosave === "pending") return "自動保存待ち";
  if (autosave === "saved") return "自動保存済み";
  if (autosave === "error") return "自動保存エラー";
  if (dirty) return "未保存";
  if (hasSession) return "保存済み";
  return native ? "未保存のサンプル" : "サンプル表示中";
}
