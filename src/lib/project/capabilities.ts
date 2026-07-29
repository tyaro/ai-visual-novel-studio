export interface StudioCapabilities {
  surface: "desktop" | "browser-demo";
  surfaceLabel: string;
  surfaceDescription: string;
  projectStorageLabel: string;
  newProjectDescription: string;
  storageNotice: string;
  createSuccessMessage: string;
  saveSuccessMessage: string;
  assetImportAvailable: boolean;
  windowsBuildAvailable: boolean;
}

export function getStudioCapabilities(native: boolean): StudioCapabilities {
  if (native) {
    return {
      surface: "desktop",
      surfaceLabel: "デスクトップ",
      surfaceDescription:
        "通常フォルダへのProject保存、Asset Import、Windows Buildを利用できます。",
      projectStorageLabel: "保存先",
      newProjectDescription:
        "作品名と保存先を決めます。Project JSONとアセットは通常のフォルダとして保存されます。",
      storageNotice:
        "Project JSON、設定資料、会話履歴、登録アセットを選択したフォルダへ保存します。",
      createSuccessMessage: "新しいプロジェクトを作成しました。",
      saveSuccessMessage: "プロジェクトを保存しました。",
      assetImportAvailable: true,
      windowsBuildAvailable: true,
    };
  }

  return {
    surface: "browser-demo",
    surfaceLabel: "ブラウザーデモ",
    surfaceDescription:
      "一時保存のデモです。Import、外部AI、Windows Buildはデスクトップ版で利用できます。",
    projectStorageLabel: "デモ保存先",
    newProjectDescription:
      "ブラウザーデモ内に一時Projectを作成します。OSのProjectフォルダは作成されません。",
    storageNotice:
      "browser://はデモ内の一時保存先です。再読み込み後の保持は保証されません。",
    createSuccessMessage:
      "ブラウザーデモ内に一時Projectを作成しました。OSのフォルダは作成されません。",
    saveSuccessMessage:
      "ブラウザーデモ内に一時保存しました。OSのProjectフォルダは作成されません。",
    assetImportAvailable: false,
    windowsBuildAvailable: false,
  };
}
