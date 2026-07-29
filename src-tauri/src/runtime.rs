use crate::{
    domain::{is_safe_relative_path, Project, RuntimeState},
    error::{CommandError, CommandResult},
    storage::{self, RuntimeSaveSummary},
};
use base64::{
    engine::general_purpose::{STANDARD as BASE64, URL_SAFE_NO_PAD},
    Engine as _,
};
use chrono::Utc;
use serde::{Deserialize, Serialize};
use std::{
    fs,
    path::{Path, PathBuf},
};
use tauri::Manager;

const GAME_DIRECTORY_NAME: &str = "game";
const PROJECT_FILE_NAME: &str = "project.json";
const RUNTIME_SAVE_VERSION: u32 = 2;
const MAX_GAME_ASSET_BYTES: u64 = 250 * 1024 * 1024;

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LaunchContext {
    pub mode: LaunchMode,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub project: Option<Project>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum LaunchMode {
    Editor,
    Game,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameProgressRequest {
    pub project_id: String,
    pub slot: String,
    pub state: RuntimeState,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameProgressLoadRequest {
    pub project_id: String,
    pub slot: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameProgressListRequest {
    pub project_id: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GameProgressReceipt {
    pub slot: String,
    pub saved_at: String,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RuntimeSaveEnvelope {
    version: u32,
    project_id: String,
    saved_at: String,
    state: RuntimeState,
}

#[derive(Debug, Deserialize)]
struct RuntimeSaveEnvelopeHeader {
    version: u32,
}

pub fn get_launch_context() -> CommandResult<LaunchContext> {
    let executable = std::env::current_exe()
        .map_err(|error| CommandError::io("実行ファイルの場所を取得できません", error))?;
    launch_context_for_executable(&executable)
}

pub fn load_game_asset(relative_path: String) -> CommandResult<String> {
    let executable = std::env::current_exe()
        .map_err(|error| CommandError::io("実行ファイルの場所を取得できません", error))?;
    load_game_asset_for_executable(&executable, &relative_path)
}

pub fn save_game_progress(
    app: &tauri::AppHandle,
    request: GameProgressRequest,
) -> CommandResult<GameProgressReceipt> {
    let project = require_packaged_project()?;
    if request.project_id != project.id {
        return Err(CommandError::new(
            "RUNTIME_PROJECT_MISMATCH",
            "セーブ対象が起動中の作品と一致しません。",
        ));
    }
    storage::validate_runtime_slot(&request.slot)?;
    storage::validate_runtime_state(&project, &request.state)?;
    let data_root = app.path().app_data_dir().map_err(|error| {
        CommandError::new("APP_DATA", format!("セーブ先を取得できません: {error}"))
    })?;
    save_game_progress_in(&data_root, &project, request)
}

pub fn load_game_progress(
    app: &tauri::AppHandle,
    request: GameProgressLoadRequest,
) -> CommandResult<RuntimeState> {
    let project = require_packaged_project()?;
    if request.project_id != project.id {
        return Err(CommandError::new(
            "RUNTIME_PROJECT_MISMATCH",
            "ロード対象が起動中の作品と一致しません。",
        ));
    }
    storage::validate_runtime_slot(&request.slot)?;
    let data_root = app.path().app_data_dir().map_err(|error| {
        CommandError::new("APP_DATA", format!("セーブ先を取得できません: {error}"))
    })?;
    load_game_progress_in(&data_root, &project, request)
}

pub fn list_game_progress(
    app: &tauri::AppHandle,
    request: GameProgressListRequest,
) -> CommandResult<Vec<RuntimeSaveSummary>> {
    let project = require_packaged_project()?;
    if request.project_id != project.id {
        return Err(CommandError::new(
            "RUNTIME_PROJECT_MISMATCH",
            "一覧対象が起動中の作品と一致しません。",
        ));
    }
    let data_root = app.path().app_data_dir().map_err(|error| {
        CommandError::new("APP_DATA", format!("セーブ先を取得できません: {error}"))
    })?;
    list_game_progress_in(&data_root, &project)
}

pub fn delete_game_progress(
    app: &tauri::AppHandle,
    request: GameProgressLoadRequest,
) -> CommandResult<()> {
    let project = require_packaged_project()?;
    if request.project_id != project.id {
        return Err(CommandError::new(
            "RUNTIME_PROJECT_MISMATCH",
            "削除対象が起動中の作品と一致しません。",
        ));
    }
    storage::validate_runtime_slot(&request.slot)?;
    let data_root = app.path().app_data_dir().map_err(|error| {
        CommandError::new("APP_DATA", format!("セーブ先を取得できません: {error}"))
    })?;
    delete_game_progress_in(&data_root, &project.id, &request.slot)
}

pub fn configure_main_window(app: &tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    let context = match get_launch_context() {
        Ok(context) => context,
        Err(_) => return Ok(()),
    };
    let Some(project) = context.project else {
        return Ok(());
    };
    if let Some(window) = app.get_webview_window("main") {
        window.set_title(&project.settings.window_title)?;
        let width = project.settings.game_width.clamp(640, 3_840);
        let height = project.settings.game_height.clamp(480, 2_160);
        window.set_size(tauri::LogicalSize::new(width, height))?;
        let player_settings = app
            .path()
            .app_data_dir()
            .ok()
            .map(|data_root| crate::player_settings::load_player_settings_in(&data_root))
            .unwrap_or_default();
        window.set_fullscreen(player_settings.fullscreen)?;
        if !player_settings.fullscreen {
            window.center()?;
        }
    }
    Ok(())
}

fn require_packaged_project() -> CommandResult<Project> {
    get_launch_context()?.project.ok_or_else(|| {
        CommandError::new(
            "GAME_RUNTIME_REQUIRED",
            "この操作は配布用Game.exeでのみ利用できます。",
        )
    })
}

fn launch_context_for_executable(executable: &Path) -> CommandResult<LaunchContext> {
    let Some(executable_root) = executable.parent() else {
        return Err(CommandError::new(
            "EXECUTABLE_PATH",
            "実行ファイルの親フォルダを取得できません。",
        ));
    };
    let project_path = executable_root
        .join(GAME_DIRECTORY_NAME)
        .join(PROJECT_FILE_NAME);
    if !project_path.is_file() {
        return Ok(LaunchContext {
            mode: LaunchMode::Editor,
            project: None,
        });
    }
    let project = storage::read_project_file(&project_path)?;
    Ok(LaunchContext {
        mode: LaunchMode::Game,
        project: Some(project),
    })
}

fn load_game_asset_for_executable(executable: &Path, relative_path: &str) -> CommandResult<String> {
    if !is_safe_relative_path(relative_path) || !relative_path.starts_with("assets/") {
        return Err(CommandError::new(
            "GAME_ASSET_PATH",
            "ゲームアセットにはassets内の安全な相対パスを指定してください。",
        ));
    }
    let context = launch_context_for_executable(executable)?;
    let project = context.project.ok_or_else(|| {
        CommandError::new(
            "GAME_RUNTIME_REQUIRED",
            "ゲームアセットは配布用Game.exeでのみ読み込めます。",
        )
    })?;
    if !project
        .assets
        .iter()
        .any(|asset| asset.relative_path == relative_path)
    {
        return Err(CommandError::new(
            "GAME_ASSET_UNREGISTERED",
            "Projectに登録されていないアセットは読み込めません。",
        ));
    }

    let executable_root = executable
        .parent()
        .ok_or_else(|| CommandError::new("EXECUTABLE_PATH", "実行場所を取得できません。"))?;
    let game_root = executable_root
        .join(GAME_DIRECTORY_NAME)
        .canonicalize()
        .map_err(|error| CommandError::io("ゲームデータを開けません", error))?;
    let asset_path = game_root
        .join(relative_path)
        .canonicalize()
        .map_err(|error| CommandError::io("ゲームアセットを開けません", error))?;
    if !asset_path.starts_with(&game_root) || !asset_path.is_file() {
        return Err(CommandError::new(
            "GAME_ASSET_OUTSIDE_PACKAGE",
            "ゲームアセットが作品フォルダ外を参照しています。",
        ));
    }
    let metadata = fs::metadata(&asset_path)
        .map_err(|error| CommandError::io("ゲームアセット情報を読めません", error))?;
    if metadata.len() > MAX_GAME_ASSET_BYTES {
        return Err(CommandError::new(
            "GAME_ASSET_TOO_LARGE",
            "ゲームアセットのサイズが上限を超えています。",
        ));
    }
    let bytes = fs::read(&asset_path)
        .map_err(|error| CommandError::io("ゲームアセットを読み込めません", error))?;
    let detected_media_type = infer::get(&bytes)
        .map(|kind| kind.mime_type().to_string())
        .or_else(|| {
            project
                .assets
                .iter()
                .find(|asset| asset.relative_path == relative_path)
                .and_then(|asset| asset.media_type.clone())
        })
        .unwrap_or_else(|| {
            mime_guess::from_path(relative_path)
                .first_or_octet_stream()
                .essence_str()
                .to_string()
        });
    let media_type = normalize_audio_media_type(detected_media_type);
    if !media_type.starts_with("image/") && !media_type.starts_with("audio/") {
        return Err(CommandError::new(
            "GAME_ASSET_MEDIA_TYPE",
            "画像または音声以外のゲームアセットは読み込めません。",
        ));
    }
    Ok(format!("data:{media_type};base64,{}", BASE64.encode(bytes)))
}

fn normalize_audio_media_type(media_type: String) -> String {
    match media_type.as_str() {
        "video/mp4" => "audio/mp4".to_string(),
        "application/ogg" => "audio/ogg".to_string(),
        _ => media_type,
    }
}

fn save_game_progress_in(
    data_root: &Path,
    project: &Project,
    request: GameProgressRequest,
) -> CommandResult<GameProgressReceipt> {
    let saved_at = Utc::now().to_rfc3339();
    let envelope = RuntimeSaveEnvelope {
        version: RUNTIME_SAVE_VERSION,
        project_id: project.id.clone(),
        saved_at: saved_at.clone(),
        state: request.state,
    };
    let mut bytes = serde_json::to_vec_pretty(&envelope).map_err(|error| {
        CommandError::new(
            "RUNTIME_SAVE_JSON",
            format!("Runtime Saveを生成できません: {error}"),
        )
    })?;
    bytes.push(b'\n');
    if bytes.len() as u64 > storage::MAX_RUNTIME_SAVE_BYTES {
        return Err(CommandError::new(
            "RUNTIME_SAVE_TOO_LARGE",
            "Runtime Saveが64 MiBの上限を超えています。",
        ));
    }
    storage::atomic_write_bytes(
        &game_save_path(data_root, &project.id, &request.slot),
        &bytes,
    )?;
    Ok(GameProgressReceipt {
        slot: request.slot,
        saved_at,
    })
}

fn load_game_progress_in(
    data_root: &Path,
    project: &Project,
    request: GameProgressLoadRequest,
) -> CommandResult<RuntimeState> {
    let path = game_save_path(data_root, &project.id, &request.slot);
    let metadata = fs::metadata(&path)
        .map_err(|error| CommandError::io("Runtime Saveの情報を読み取れません", error))?;
    if metadata.len() > storage::MAX_RUNTIME_SAVE_BYTES {
        return Err(CommandError::new(
            "RUNTIME_SAVE_TOO_LARGE",
            "Runtime Saveが64 MiBの上限を超えています。",
        ));
    }
    let bytes =
        fs::read(path).map_err(|error| CommandError::io("Runtime Saveを読み込めません", error))?;
    let header: RuntimeSaveEnvelopeHeader = serde_json::from_slice(&bytes).map_err(|error| {
        CommandError::new(
            "RUNTIME_SAVE_JSON",
            format!("Runtime Saveの形式が不正です: {error}"),
        )
    })?;
    if header.version != RUNTIME_SAVE_VERSION {
        return Err(CommandError::new(
            "RUNTIME_SAVE_VERSION",
            "このRuntime Saveのバージョンには対応していません。",
        ));
    }
    let envelope: RuntimeSaveEnvelope = serde_json::from_slice(&bytes).map_err(|error| {
        CommandError::new(
            "RUNTIME_SAVE_JSON",
            format!("Runtime Saveの形式が不正です: {error}"),
        )
    })?;
    if envelope.project_id != project.id {
        return Err(CommandError::new(
            "RUNTIME_PROJECT_MISMATCH",
            "Runtime Saveは別の作品のデータです。",
        ));
    }
    storage::validate_runtime_state(project, &envelope.state)?;
    Ok(envelope.state)
}

fn list_game_progress_in(
    data_root: &Path,
    project: &Project,
) -> CommandResult<Vec<RuntimeSaveSummary>> {
    let mut summaries = Vec::new();
    for slot in storage::RUNTIME_SAVE_SLOTS {
        let path = game_save_path(data_root, &project.id, slot);
        match fs::metadata(&path) {
            Ok(metadata) if metadata.is_file() => {
                summaries.push(storage::summarize_runtime_save(&path, project, slot));
            }
            Ok(_) => summaries.push(RuntimeSaveSummary {
                slot: slot.to_string(),
                status: storage::RuntimeSaveStatus::Invalid,
                saved_at: None,
                current_scene_id: None,
                history_count: None,
                error_message: Some("セーブ先が通常ファイルではありません。".to_string()),
            }),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
            Err(error) => {
                return Err(CommandError::io("Runtime Save一覧を読み取れません", error));
            }
        }
    }
    Ok(summaries)
}

fn delete_game_progress_in(data_root: &Path, project_id: &str, slot: &str) -> CommandResult<()> {
    storage::remove_file_if_exists(&game_save_path(data_root, project_id, slot))
}

fn game_save_path(data_root: &Path, project_id: &str, slot: &str) -> PathBuf {
    let encoded_project_id = URL_SAFE_NO_PAD.encode(project_id.as_bytes());
    data_root
        .join("games")
        .join(encoded_project_id)
        .join("saves")
        .join(format!("{slot}.json"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::{Asset, AssetType, RuntimePresentationState};
    use std::collections::HashMap;
    use tempfile::tempdir;

    fn packaged_game() -> (tempfile::TempDir, PathBuf, Project) {
        let directory = tempdir().unwrap();
        let executable = directory.path().join("Game.exe");
        fs::write(&executable, b"runtime").unwrap();
        let game = directory.path().join("game");
        fs::create_dir_all(game.join("assets/backgrounds")).unwrap();
        fs::write(game.join("assets/backgrounds/bg.png"), b"\x89PNG\r\n\x1a\n").unwrap();
        let mut project = Project::blank("Runtime Test");
        project.assets.push(Asset {
            id: "asset-bg".to_string(),
            asset_type: AssetType::Background,
            name: "背景".to_string(),
            relative_path: "assets/backgrounds/bg.png".to_string(),
            thumbnail_relative_path: None,
            media_type: Some("image/png".to_string()),
            width: None,
            height: None,
            duration_ms: None,
        });
        fs::write(
            game.join("project.json"),
            serde_json::to_vec_pretty(&project).unwrap(),
        )
        .unwrap();
        (directory, executable, project)
    }

    #[test]
    fn detects_editor_and_packaged_game_modes() {
        let directory = tempdir().unwrap();
        let editor = directory.path().join("studio.exe");
        fs::write(&editor, b"editor").unwrap();
        assert_eq!(
            launch_context_for_executable(&editor).unwrap().mode,
            LaunchMode::Editor
        );

        let (_directory, executable, project) = packaged_game();
        let context = launch_context_for_executable(&executable).unwrap();
        assert_eq!(context.mode, LaunchMode::Game);
        assert_eq!(context.project.unwrap().id, project.id);
    }

    #[test]
    fn loads_only_registered_packaged_assets() {
        let (_directory, executable, _) = packaged_game();
        let data =
            load_game_asset_for_executable(&executable, "assets/backgrounds/bg.png").unwrap();
        assert!(data.starts_with("data:image/png;base64,"));
        assert!(load_game_asset_for_executable(&executable, "../project.json").is_err());
        assert!(
            load_game_asset_for_executable(&executable, "assets/backgrounds/missing.png").is_err()
        );
    }

    #[test]
    fn normalizes_audio_container_types_for_the_html_audio_element() {
        assert_eq!(
            normalize_audio_media_type("video/mp4".to_string()),
            "audio/mp4"
        );
        assert_eq!(
            normalize_audio_media_type("application/ogg".to_string()),
            "audio/ogg"
        );
    }

    #[test]
    fn saves_lists_loads_and_deletes_game_progress_outside_the_package() {
        let (directory, _executable, project) = packaged_game();
        let state = RuntimeState {
            current_scene_id: String::new(),
            node_index: 0,
            variables: HashMap::new(),
            history: Vec::new(),
            presentation: RuntimePresentationState {
                portraits: Some(Vec::new()),
                ..RuntimePresentationState::default()
            },
        };
        let mut project = project;
        project.story.start_scene_id = Some("scene-start".to_string());
        project.story.scenes.push(crate::domain::Scene {
            id: "scene-start".to_string(),
            title: "Start".to_string(),
            background_asset_id: None,
            bgm_asset_id: None,
            nodes: Vec::new(),
        });
        let state = RuntimeState {
            current_scene_id: "scene-start".to_string(),
            ..state
        };
        let data_root = directory.path().join("app-data");
        save_game_progress_in(
            &data_root,
            &project,
            GameProgressRequest {
                project_id: project.id.clone(),
                slot: "quick".to_string(),
                state: state.clone(),
            },
        )
        .unwrap();
        save_game_progress_in(
            &data_root,
            &project,
            GameProgressRequest {
                project_id: project.id.clone(),
                slot: "save-1".to_string(),
                state: state.clone(),
            },
        )
        .unwrap();
        let quick_path = game_save_path(&data_root, &project.id, "quick");
        let quick_json: serde_json::Value =
            serde_json::from_slice(&fs::read(&quick_path).unwrap()).unwrap();
        assert_eq!(
            quick_json["state"]["presentation"]["portraits"],
            serde_json::json!([])
        );
        let mut invalid_presentation =
            serde_json::from_slice::<serde_json::Value>(&fs::read(&quick_path).unwrap()).unwrap();
        invalid_presentation["state"]["presentation"]["extra"] = serde_json::json!(true);
        fs::write(
            game_save_path(&data_root, &project.id, "save-2"),
            serde_json::to_vec_pretty(&invalid_presentation).unwrap(),
        )
        .unwrap();
        let mut legacy: serde_json::Value =
            serde_json::from_slice(&fs::read(&quick_path).unwrap()).unwrap();
        legacy["version"] = serde_json::json!(1);
        legacy["state"]
            .as_object_mut()
            .unwrap()
            .remove("presentation");
        fs::write(
            game_save_path(&data_root, &project.id, "save-3"),
            serde_json::to_vec_pretty(&legacy).unwrap(),
        )
        .unwrap();
        let summaries = list_game_progress_in(&data_root, &project).unwrap();
        let loaded = load_game_progress_in(
            &data_root,
            &project,
            GameProgressLoadRequest {
                project_id: project.id.clone(),
                slot: "quick".to_string(),
            },
        )
        .unwrap();

        assert_eq!(
            summaries
                .iter()
                .map(|summary| summary.slot.as_str())
                .collect::<Vec<_>>(),
            vec!["quick", "save-1", "save-2", "save-3"]
        );
        assert_eq!(summaries[0].history_count, Some(0));
        assert_eq!(summaries[2].status, storage::RuntimeSaveStatus::Invalid);
        assert_eq!(summaries[3].status, storage::RuntimeSaveStatus::Invalid);
        assert_eq!(loaded, state);
        let presentation_error = load_game_progress_in(
            &data_root,
            &project,
            GameProgressLoadRequest {
                project_id: project.id.clone(),
                slot: "save-2".to_string(),
            },
        )
        .unwrap_err();
        assert_eq!(presentation_error.code, "RUNTIME_SAVE_JSON");
        let legacy_error = load_game_progress_in(
            &data_root,
            &project,
            GameProgressLoadRequest {
                project_id: project.id.clone(),
                slot: "save-3".to_string(),
            },
        )
        .unwrap_err();
        assert_eq!(legacy_error.code, "RUNTIME_SAVE_VERSION");
        delete_game_progress_in(&data_root, &project.id, "quick").unwrap();
        assert!(!game_save_path(&data_root, &project.id, "quick").exists());
        assert!(game_save_path(&data_root, &project.id, "save-1").is_file());
    }
}
