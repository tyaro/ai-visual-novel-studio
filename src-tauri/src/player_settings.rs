use crate::{
    error::{CommandError, CommandResult},
    storage,
};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    collections::BTreeSet,
    fs,
    path::{Path, PathBuf},
};
use tauri::Manager;

const PLAYER_SETTINGS_VERSION: u32 = 1;
const READ_PROGRESS_VERSION: u32 = 1;
const PLAYER_SETTINGS_FILE_NAME: &str = "player-settings.json";
const READ_PROGRESS_DIRECTORY_NAME: &str = "read-progress";
const MAX_PLAYER_SETTINGS_BYTES: u64 = 64 * 1024;
const MAX_READ_PROGRESS_BYTES: u64 = 4 * 1024 * 1024;
const MAX_READ_NODE_KEYS: usize = 100_000;
const MAX_READ_NODE_KEY_CHARS: usize = 512;
const MIN_AUTO_DELAY_MS: u32 = 500;
const MAX_AUTO_DELAY_MS: u32 = 5_000;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayerSettings {
    pub bgm_volume: f64,
    pub voice_volume: f64,
    pub se_volume: f64,
    pub auto_delay_ms: u32,
    pub skip_unread: bool,
    pub fullscreen: bool,
}

impl Default for PlayerSettings {
    fn default() -> Self {
        Self {
            bgm_volume: 0.7,
            voice_volume: 1.0,
            se_volume: 1.0,
            auto_delay_ms: 1_800,
            skip_unread: false,
            fullscreen: false,
        }
    }
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PlayerSettingsEnvelope {
    version: u32,
    settings: PlayerSettings,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReadProgressRequest {
    pub project_id: String,
    pub node_keys: Vec<String>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ReadProgressEnvelope {
    version: u32,
    project_id: String,
    node_keys: Vec<String>,
}

pub fn load_player_settings(app: &tauri::AppHandle) -> CommandResult<PlayerSettings> {
    let data_root = app.path().app_data_dir().map_err(|error| {
        CommandError::new(
            "APP_DATA",
            format!("Player Settingsの保存先を取得できません: {error}"),
        )
    })?;
    Ok(load_player_settings_in(&data_root))
}

pub fn save_player_settings(
    app: &tauri::AppHandle,
    settings: PlayerSettings,
) -> CommandResult<PlayerSettings> {
    validate_player_settings(&settings)?;
    let data_root = app.path().app_data_dir().map_err(|error| {
        CommandError::new(
            "APP_DATA",
            format!("Player Settingsの保存先を取得できません: {error}"),
        )
    })?;
    save_player_settings_in(&data_root, &settings)?;
    Ok(settings)
}

pub fn load_read_progress(
    app: &tauri::AppHandle,
    project_id: String,
) -> CommandResult<Vec<String>> {
    validate_project_id(&project_id)?;
    let data_root = app.path().app_data_dir().map_err(|error| {
        CommandError::new(
            "APP_DATA",
            format!("既読台帳の保存先を取得できません: {error}"),
        )
    })?;
    Ok(load_read_progress_in(&data_root, &project_id))
}

pub fn save_read_progress(
    app: &tauri::AppHandle,
    request: ReadProgressRequest,
) -> CommandResult<Vec<String>> {
    validate_project_id(&request.project_id)?;
    let node_keys = normalize_read_node_keys(request.node_keys)?;
    let data_root = app.path().app_data_dir().map_err(|error| {
        CommandError::new(
            "APP_DATA",
            format!("既読台帳の保存先を取得できません: {error}"),
        )
    })?;
    save_read_progress_in(&data_root, &request.project_id, &node_keys)?;
    Ok(node_keys)
}

pub fn set_runtime_fullscreen(app: &tauri::AppHandle, enabled: bool) -> CommandResult<()> {
    let window = app
        .get_webview_window("main")
        .ok_or_else(|| CommandError::new("WINDOW_NOT_FOUND", "Runtime windowが見つかりません。"))?;
    window.set_fullscreen(enabled).map_err(|error| {
        CommandError::new(
            "FULLSCREEN_FAILED",
            format!("全画面を切り替えられません: {error}"),
        )
    })
}

pub(crate) fn load_player_settings_in(data_root: &Path) -> PlayerSettings {
    let path = data_root.join(PLAYER_SETTINGS_FILE_NAME);
    let Some(bytes) = read_bounded_file(&path, MAX_PLAYER_SETTINGS_BYTES) else {
        return PlayerSettings::default();
    };
    let Ok(envelope) = serde_json::from_slice::<PlayerSettingsEnvelope>(&bytes) else {
        return PlayerSettings::default();
    };
    if envelope.version != PLAYER_SETTINGS_VERSION
        || validate_player_settings(&envelope.settings).is_err()
    {
        return PlayerSettings::default();
    }
    envelope.settings
}

fn save_player_settings_in(data_root: &Path, settings: &PlayerSettings) -> CommandResult<()> {
    validate_player_settings(settings)?;
    let envelope = PlayerSettingsEnvelope {
        version: PLAYER_SETTINGS_VERSION,
        settings: settings.clone(),
    };
    let bytes = serialize_bounded(
        &envelope,
        MAX_PLAYER_SETTINGS_BYTES,
        "PLAYER_SETTINGS_TOO_LARGE",
        "Player Settingsが64 KiBの上限を超えています。",
    )?;
    storage::atomic_write_bytes(&data_root.join(PLAYER_SETTINGS_FILE_NAME), &bytes)
}

fn load_read_progress_in(data_root: &Path, project_id: &str) -> Vec<String> {
    let path = read_progress_path(data_root, project_id);
    let Some(bytes) = read_bounded_file(&path, MAX_READ_PROGRESS_BYTES) else {
        return Vec::new();
    };
    let Ok(envelope) = serde_json::from_slice::<ReadProgressEnvelope>(&bytes) else {
        return Vec::new();
    };
    if envelope.version != READ_PROGRESS_VERSION || envelope.project_id != project_id {
        return Vec::new();
    }
    normalize_read_node_keys(envelope.node_keys).unwrap_or_default()
}

fn save_read_progress_in(
    data_root: &Path,
    project_id: &str,
    node_keys: &[String],
) -> CommandResult<()> {
    validate_project_id(project_id)?;
    let normalized = normalize_read_node_keys(node_keys.to_vec())?;
    let envelope = ReadProgressEnvelope {
        version: READ_PROGRESS_VERSION,
        project_id: project_id.to_string(),
        node_keys: normalized,
    };
    let bytes = serialize_bounded(
        &envelope,
        MAX_READ_PROGRESS_BYTES,
        "READ_PROGRESS_TOO_LARGE",
        "既読台帳が4 MiBの上限を超えています。",
    )?;
    storage::atomic_write_bytes(&read_progress_path(data_root, project_id), &bytes)
}

fn validate_player_settings(settings: &PlayerSettings) -> CommandResult<()> {
    for (label, value) in [
        ("BGM", settings.bgm_volume),
        ("Voice", settings.voice_volume),
        ("SE", settings.se_volume),
    ] {
        if !value.is_finite() || !(0.0..=1.0).contains(&value) {
            return Err(CommandError::new(
                "PLAYER_SETTINGS_INVALID",
                format!("{label}音量は0以上1以下で指定してください。"),
            ));
        }
    }
    if !(MIN_AUTO_DELAY_MS..=MAX_AUTO_DELAY_MS).contains(&settings.auto_delay_ms) {
        return Err(CommandError::new(
            "PLAYER_SETTINGS_INVALID",
            "Auto待ち時間は500 ms以上5,000 ms以下で指定してください。",
        ));
    }
    Ok(())
}

fn normalize_read_node_keys(node_keys: Vec<String>) -> CommandResult<Vec<String>> {
    if node_keys.len() > MAX_READ_NODE_KEYS {
        return Err(CommandError::new(
            "READ_PROGRESS_INVALID",
            "既読台帳の件数が100,000件の上限を超えています。",
        ));
    }
    let mut normalized = BTreeSet::new();
    for node_key in node_keys {
        let key = node_key.trim();
        if key.is_empty() || key.chars().count() > MAX_READ_NODE_KEY_CHARS {
            return Err(CommandError::new(
                "READ_PROGRESS_INVALID",
                "既読Nodeキーの形式が不正です。",
            ));
        }
        normalized.insert(key.to_string());
    }
    Ok(normalized.into_iter().collect())
}

fn validate_project_id(project_id: &str) -> CommandResult<()> {
    if project_id.trim().is_empty() || project_id.chars().count() > 512 {
        return Err(CommandError::new(
            "READ_PROGRESS_PROJECT_INVALID",
            "既読台帳のProject IDが不正です。",
        ));
    }
    Ok(())
}

fn read_bounded_file(path: &Path, max_bytes: u64) -> Option<Vec<u8>> {
    let metadata = fs::metadata(path).ok()?;
    if !metadata.is_file() || metadata.len() > max_bytes {
        return None;
    }
    fs::read(path).ok()
}

fn serialize_bounded<T: Serialize>(
    value: &T,
    max_bytes: u64,
    error_code: &str,
    error_message: &str,
) -> CommandResult<Vec<u8>> {
    let mut bytes = serde_json::to_vec_pretty(value).map_err(|error| {
        CommandError::new(
            "PLAYER_DATA_JSON",
            format!("プレイヤーデータを生成できません: {error}"),
        )
    })?;
    bytes.push(b'\n');
    if bytes.len() as u64 > max_bytes {
        return Err(CommandError::new(error_code, error_message));
    }
    Ok(bytes)
}

fn read_progress_path(data_root: &Path, project_id: &str) -> PathBuf {
    let project_key = format!("{:x}", Sha256::digest(project_id.as_bytes()));
    data_root
        .join(READ_PROGRESS_DIRECTORY_NAME)
        .join(format!("{project_key}.json"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn player_settings_use_defaults_and_recover_from_invalid_data() {
        let directory = tempdir().unwrap();
        assert_eq!(
            load_player_settings_in(directory.path()),
            PlayerSettings::default()
        );

        fs::write(
            directory.path().join(PLAYER_SETTINGS_FILE_NAME),
            br#"{"version":2,"settings":{"bgmVolume":0.2,"voiceVolume":0.3,"seVolume":0.4,"autoDelayMs":1200,"skipUnread":true,"fullscreen":true}}"#,
        )
        .unwrap();
        assert_eq!(
            load_player_settings_in(directory.path()),
            PlayerSettings::default()
        );

        fs::write(
            directory.path().join(PLAYER_SETTINGS_FILE_NAME),
            br#"{"version":1,"settings":{"bgmVolume":2}}"#,
        )
        .unwrap();
        assert_eq!(
            load_player_settings_in(directory.path()),
            PlayerSettings::default()
        );
    }

    #[test]
    fn player_settings_round_trip_in_app_data() {
        let directory = tempdir().unwrap();
        let settings = PlayerSettings {
            bgm_volume: 0.25,
            voice_volume: 0.5,
            se_volume: 0.75,
            auto_delay_ms: 2_400,
            skip_unread: true,
            fullscreen: true,
        };

        save_player_settings_in(directory.path(), &settings).unwrap();

        assert_eq!(load_player_settings_in(directory.path()), settings);
    }

    #[test]
    fn read_progress_is_project_scoped_sorted_and_deduplicated() {
        let directory = tempdir().unwrap();
        save_read_progress_in(
            directory.path(),
            "project-a",
            &[
                "scene-2:node-2".to_string(),
                "scene-1:node-1".to_string(),
                "scene-2:node-2".to_string(),
            ],
        )
        .unwrap();

        assert_eq!(
            load_read_progress_in(directory.path(), "project-a"),
            vec!["scene-1:node-1", "scene-2:node-2"]
        );
        let file_name = read_progress_path(directory.path(), "project-a")
            .file_name()
            .unwrap()
            .to_string_lossy()
            .to_string();
        assert_eq!(file_name.len(), 69);
        assert!(!file_name.contains("project-a"));
        assert!(load_read_progress_in(directory.path(), "project-b").is_empty());
    }
}
