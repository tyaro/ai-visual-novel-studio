use crate::{
    domain::{
        is_safe_relative_path, validate_project, Asset, AssetType, Project, RuntimeState,
        StoryNode, VariableType, VariableValue,
    },
    error::{CommandError, CommandResult},
};
use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use chrono::{DateTime, Utc};
use image::{DynamicImage, ImageFormat, ImageReader};
use serde::{Deserialize, Serialize};
use std::{
    collections::HashSet,
    fs::{self, File},
    io::{self, Cursor, Read, Write},
    path::{Path, PathBuf},
};
use tempfile::NamedTempFile;
use uuid::Uuid;

const PROJECT_FILE_NAME: &str = "project.json";
const AUTOSAVE_RELATIVE_PATH: &str = ".autosave/project.autosave.json";
const CHAT_HISTORY_RELATIVE_PATH: &str = ".studio/chat-history.json";
const CHAT_HISTORY_VERSION: u32 = 1;
const STORY_BIBLE_RELATIVE_PATH: &str = ".studio/story-bible.json";
const STORY_BIBLE_VERSION: u32 = 1;
const MAX_CHAT_MESSAGES: usize = 200;
const MAX_CHAT_MESSAGE_CHARS: usize = 8_000;
const MAX_CHAT_LABEL_CHARS: usize = 200;
const MAX_CHAT_HISTORY_BYTES: u64 = 512 * 1024;
const MAX_STORY_BIBLE_ENTRIES: usize = 500;
const MAX_STORY_BIBLE_CHARACTER_NOTES: usize = 500;
const MAX_STORY_BIBLE_SCENE_NOTES: usize = 2_000;
const MAX_STORY_BIBLE_NAME_CHARS: usize = 120;
const MAX_STORY_BIBLE_SHORT_TEXT_CHARS: usize = 1_000;
const MAX_STORY_BIBLE_LONG_TEXT_CHARS: usize = 20_000;
const MAX_STORY_BIBLE_TAGS: usize = 20;
const MAX_STORY_BIBLE_TAG_CHARS: usize = 40;
const MAX_STORY_BIBLE_BYTES: u64 = 4 * 1024 * 1024;
const RUNTIME_SAVE_VERSION: u32 = 2;
pub(crate) const MAX_RUNTIME_SAVE_BYTES: u64 = 64 * 1024 * 1024;
pub(crate) const RUNTIME_SAVE_SLOTS: [&str; 9] = [
    "quick", "save-1", "save-2", "save-3", "save-4", "save-5", "save-6", "save-7", "save-8",
];
const MAX_IMAGE_BYTES: u64 = 100 * 1024 * 1024;
const MAX_AUDIO_BYTES: u64 = 250 * 1024 * 1024;
const MAX_IMAGE_DIMENSION: u32 = 16_384;
const MAX_THUMBNAIL_BYTES: u64 = 2 * 1024 * 1024;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateProjectRequest {
    pub parent_path: String,
    pub title: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveProjectRequest {
    pub root_path: String,
    pub project: Project,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportAssetRequest {
    pub root_path: String,
    pub source_path: String,
    pub asset_type: AssetType,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecoveryInfo {
    pub saved_at: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectSession {
    pub project: Project,
    pub root_path: String,
    pub project_file_path: String,
    pub last_saved_at: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub recovery: Option<RecoveryInfo>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AutosaveReceipt {
    pub saved_at: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportedAsset {
    pub asset: Asset,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub thumbnail_data_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeSaveRequest {
    pub root_path: String,
    pub slot: String,
    pub state: RuntimeState,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeLoadRequest {
    pub root_path: String,
    pub slot: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeSaveReceipt {
    pub slot: String,
    pub saved_at: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum RuntimeSaveStatus {
    Ready,
    Invalid,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeSaveSummary {
    pub slot: String,
    pub status: RuntimeSaveStatus,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub saved_at: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub current_scene_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub history_count: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error_message: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatHistoryRequest {
    pub root_path: String,
    pub project_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveChatHistoryRequest {
    pub root_path: String,
    pub project_id: String,
    pub messages: Vec<ChatMessage>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatMessage {
    pub id: String,
    pub role: ChatRole,
    pub content: String,
    pub created_at: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub command_label: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ChatRole {
    User,
    Assistant,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ChatHistoryEnvelope {
    version: u32,
    project_id: String,
    updated_at: String,
    messages: Vec<ChatMessage>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StoryBibleRequest {
    pub root_path: String,
    pub project_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveStoryBibleRequest {
    pub root_path: String,
    pub project_id: String,
    pub bible: StudioStoryBible,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StudioStoryBible {
    pub version: u32,
    pub project_id: String,
    pub updated_at: String,
    pub entries: Vec<StoryBibleEntry>,
    pub character_notes: Vec<CharacterBibleNote>,
    pub scene_notes: Vec<SceneBibleNote>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StoryBibleEntry {
    pub id: String,
    pub category: StoryBibleEntryCategory,
    pub name: String,
    pub summary: String,
    pub details: String,
    pub tags: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub parent_entry_id: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum StoryBibleEntryCategory {
    World,
    Location,
    Organization,
    Term,
    Item,
    Event,
    Other,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CharacterBibleNote {
    pub character_id: String,
    pub background: String,
    pub goal: String,
    pub secret: String,
    pub speech_style: String,
    pub arc: String,
    pub relationship_notes: String,
    pub tags: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SceneBibleNote {
    pub scene_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub location_entry_id: Option<String>,
    pub time_of_day: String,
    pub purpose: String,
    pub foreshadowing: String,
    pub notes: String,
    pub character_ids: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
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

pub fn create_project(request: CreateProjectRequest) -> CommandResult<ProjectSession> {
    let title = request.title.trim();
    if title.is_empty() {
        return Err(CommandError::new(
            "INVALID_TITLE",
            "作品名を入力してください。",
        ));
    }

    let parent = canonical_directory(Path::new(&request.parent_path))?;
    let root = parent.join(project_directory_name(title));
    if root.exists() {
        return Err(CommandError::new(
            "PROJECT_EXISTS",
            format!(
                "同名のプロジェクトフォルダが既に存在します: {}",
                root.display()
            ),
        ));
    }

    fs::create_dir(&root)
        .map_err(|error| CommandError::io("プロジェクトフォルダを作成できません", error))?;
    let result = (|| {
        create_project_directories(&root)?;
        let project = Project::blank(title);
        write_project_file(&root.join(PROJECT_FILE_NAME), &project)?;
        session_for(root.clone(), project)
    })();

    if result.is_err() {
        let _ = fs::remove_dir_all(&root);
    }
    result
}

pub fn open_project(path: String) -> CommandResult<ProjectSession> {
    let root = project_root_from_input(Path::new(&path))?;
    let project = read_project_file(&root.join(PROJECT_FILE_NAME))?;
    session_for(root, project)
}

pub fn save_project(mut request: SaveProjectRequest) -> CommandResult<ProjectSession> {
    let root = project_root_from_input(Path::new(&request.root_path))?;
    request.project.updated_at = Utc::now().to_rfc3339();
    write_project_file(&root.join(PROJECT_FILE_NAME), &request.project)?;
    remove_file_if_exists(&root.join(AUTOSAVE_RELATIVE_PATH))?;
    session_for(root, request.project)
}

pub fn autosave_project(request: SaveProjectRequest) -> CommandResult<AutosaveReceipt> {
    let root = project_root_from_input(Path::new(&request.root_path))?;
    let autosave_path = root.join(AUTOSAVE_RELATIVE_PATH);
    if let Some(parent) = autosave_path.parent() {
        fs::create_dir_all(parent)
            .map_err(|error| CommandError::io("自動保存フォルダを作成できません", error))?;
    }
    write_project_file(&autosave_path, &request.project)?;
    Ok(AutosaveReceipt {
        saved_at: request.project.updated_at,
    })
}

pub fn recover_project(root_path: String) -> CommandResult<Project> {
    let root = project_root_from_input(Path::new(&root_path))?;
    let autosave_path = root.join(AUTOSAVE_RELATIVE_PATH);
    if !autosave_path.is_file() {
        return Err(CommandError::new(
            "RECOVERY_NOT_FOUND",
            "復旧可能な自動保存データがありません。",
        ));
    }
    read_project_file(&autosave_path)
}

pub fn discard_recovery(root_path: String) -> CommandResult<()> {
    let root = project_root_from_input(Path::new(&root_path))?;
    remove_file_if_exists(&root.join(AUTOSAVE_RELATIVE_PATH))
}

pub fn import_asset(request: ImportAssetRequest) -> CommandResult<ImportedAsset> {
    let root = project_root_from_input(Path::new(&request.root_path))?;
    let source = Path::new(&request.source_path)
        .canonicalize()
        .map_err(|error| CommandError::io("選択したアセットを開けません", error))?;
    if !source.is_file() {
        return Err(CommandError::new(
            "ASSET_NOT_FILE",
            "選択したパスはファイルではありません。",
        ));
    }

    let metadata = fs::metadata(&source)
        .map_err(|error| CommandError::io("アセット情報を読み取れません", error))?;
    if metadata.len() == 0 {
        return Err(CommandError::new(
            "ASSET_EMPTY",
            "空のファイルは取り込めません。",
        ));
    }
    let size_limit = if matches!(
        request.asset_type,
        AssetType::Background | AssetType::Character
    ) {
        MAX_IMAGE_BYTES
    } else {
        MAX_AUDIO_BYTES
    };
    if metadata.len() > size_limit {
        return Err(CommandError::new(
            "ASSET_TOO_LARGE",
            format!(
                "ファイルサイズが上限の{} MiBを超えています。",
                size_limit / 1024 / 1024
            ),
        ));
    }

    let extension = source
        .extension()
        .and_then(|value| value.to_str())
        .map(str::to_ascii_lowercase)
        .ok_or_else(|| CommandError::new("ASSET_EXTENSION", "ファイル拡張子を判定できません。"))?;
    validate_extension(request.asset_type, &extension)?;

    let inferred = infer::get_from_path(&source)
        .map_err(|error| CommandError::io("ファイル形式を判定できません", error))?
        .ok_or_else(|| {
            CommandError::new("ASSET_FORMAT", "ファイル内容から形式を判定できません。")
        })?;
    let detected_media_type = inferred.mime_type().to_string();

    let image = if matches!(
        request.asset_type,
        AssetType::Background | AssetType::Character
    ) {
        if !matches!(
            detected_media_type.as_str(),
            "image/png" | "image/jpeg" | "image/webp"
        ) {
            return Err(CommandError::new(
                "ASSET_FORMAT",
                "拡張子と画像ファイルの内容が一致しません。",
            ));
        }
        let decoded = ImageReader::open(&source)
            .map_err(|error| CommandError::io("画像を開けません", error))?
            .with_guessed_format()
            .map_err(|error| CommandError::io("画像形式を判定できません", error))?
            .decode()
            .map_err(|error| {
                CommandError::new("ASSET_DECODE", format!("画像をデコードできません: {error}"))
            })?;
        if decoded.width() == 0
            || decoded.height() == 0
            || decoded.width() > MAX_IMAGE_DIMENSION
            || decoded.height() > MAX_IMAGE_DIMENSION
        {
            return Err(CommandError::new(
                "ASSET_DIMENSIONS",
                format!("画像サイズは1〜{MAX_IMAGE_DIMENSION}pxである必要があります。"),
            ));
        }
        Some(decoded)
    } else {
        validate_audio_content(&detected_media_type)?;
        None
    };

    let asset_id = format!("asset-{}", Uuid::new_v4());
    let original_name = source
        .file_stem()
        .and_then(|value| value.to_str())
        .unwrap_or("asset")
        .to_string();
    let file_name = format!(
        "{}-{}.{}",
        safe_ascii_file_stem(&original_name),
        Uuid::new_v4().simple(),
        extension
    );
    let relative_directory = asset_directory(request.asset_type);
    let target_directory = root.join(relative_directory);
    fs::create_dir_all(&target_directory)
        .map_err(|error| CommandError::io("アセットフォルダを作成できません", error))?;
    let target = target_directory.join(&file_name);
    atomic_copy(&source, &target)?;

    let mut thumbnail_relative_path = None;
    let mut thumbnail_data_url = None;
    let (width, height) = if let Some(image) = image {
        let thumbnail_bytes = make_thumbnail(&image)?;
        let thumbnail_relative = format!("assets/.thumbnails/{asset_id}.png");
        let thumbnail_target = root.join(&thumbnail_relative);
        if let Err(error) = atomic_write_bytes(&thumbnail_target, &thumbnail_bytes) {
            let _ = fs::remove_file(&target);
            return Err(error);
        }
        thumbnail_data_url = Some(format!(
            "data:image/png;base64,{}",
            BASE64.encode(&thumbnail_bytes)
        ));
        thumbnail_relative_path = Some(thumbnail_relative);
        (Some(image.width()), Some(image.height()))
    } else {
        (None, None)
    };

    let asset = Asset {
        id: asset_id,
        asset_type: request.asset_type,
        name: original_name,
        relative_path: format!("{relative_directory}/{file_name}"),
        thumbnail_relative_path,
        media_type: Some(detected_media_type),
        width,
        height,
        duration_ms: None,
    };

    Ok(ImportedAsset {
        asset,
        thumbnail_data_url,
    })
}

pub fn load_asset_thumbnail(root_path: String, relative_path: String) -> CommandResult<String> {
    if !is_safe_relative_path(&relative_path)
        || !relative_path.starts_with("assets/.thumbnails/")
        || !relative_path.ends_with(".png")
    {
        return Err(CommandError::new(
            "THUMBNAIL_PATH",
            "サムネイルパスが不正です。",
        ));
    }

    let root = project_root_from_input(Path::new(&root_path))?;
    let root_canonical = root
        .canonicalize()
        .map_err(|error| CommandError::io("プロジェクトパスを確認できません", error))?;
    let thumbnail = root.join(&relative_path);
    let thumbnail_canonical = thumbnail
        .canonicalize()
        .map_err(|error| CommandError::io("サムネイルを開けません", error))?;
    if !thumbnail_canonical.starts_with(&root_canonical) {
        return Err(CommandError::new(
            "THUMBNAIL_PATH",
            "プロジェクト外のサムネイルは読み込めません。",
        ));
    }

    let metadata = fs::metadata(&thumbnail_canonical)
        .map_err(|error| CommandError::io("サムネイル情報を読めません", error))?;
    if metadata.len() > MAX_THUMBNAIL_BYTES {
        return Err(CommandError::new(
            "THUMBNAIL_TOO_LARGE",
            "サムネイルのサイズが上限を超えています。",
        ));
    }
    let mut bytes = Vec::with_capacity(metadata.len() as usize);
    File::open(&thumbnail_canonical)
        .and_then(|mut file| file.read_to_end(&mut bytes))
        .map_err(|error| CommandError::io("サムネイルを読み込めません", error))?;
    Ok(format!("data:image/png;base64,{}", BASE64.encode(bytes)))
}

pub fn load_project_asset(root_path: String, relative_path: String) -> CommandResult<String> {
    if !is_safe_relative_path(&relative_path) || !relative_path.starts_with("assets/") {
        return Err(CommandError::new(
            "PROJECT_ASSET_PATH",
            "Project Assetにはassets内の安全な相対パスを指定してください。",
        ));
    }

    let root = project_root_from_input(Path::new(&root_path))?;
    let project = read_project_file(&root.join(PROJECT_FILE_NAME))?;
    let asset = project
        .assets
        .iter()
        .find(|asset| asset.relative_path == relative_path)
        .ok_or_else(|| {
            CommandError::new(
                "PROJECT_ASSET_UNREGISTERED",
                "Projectに登録されていないAssetは読み込めません。",
            )
        })?;
    let root_canonical = root
        .canonicalize()
        .map_err(|_| CommandError::new("PROJECT_ASSET_READ", "Project Assetを読み込めません。"))?;
    let asset_canonical = root
        .join(&relative_path)
        .canonicalize()
        .map_err(|_| CommandError::new("PROJECT_ASSET_READ", "Project Assetを読み込めません。"))?;
    if !asset_canonical.starts_with(&root_canonical) || !asset_canonical.is_file() {
        return Err(CommandError::new(
            "PROJECT_ASSET_PATH",
            "Project外のAssetは読み込めません。",
        ));
    }

    let metadata = fs::metadata(&asset_canonical)
        .map_err(|_| CommandError::new("PROJECT_ASSET_READ", "Project Assetを読み込めません。"))?;
    let size_limit = if matches!(
        asset.asset_type,
        AssetType::Background | AssetType::Character
    ) {
        MAX_IMAGE_BYTES
    } else {
        MAX_AUDIO_BYTES
    };
    if metadata.len() > size_limit {
        return Err(CommandError::new(
            "PROJECT_ASSET_TOO_LARGE",
            "Project Assetのサイズが上限を超えています。",
        ));
    }
    let bytes = fs::read(&asset_canonical)
        .map_err(|_| CommandError::new("PROJECT_ASSET_READ", "Project Assetを読み込めません。"))?;
    let detected_media_type = infer::get(&bytes)
        .map(|kind| kind.mime_type().to_string())
        .or_else(|| asset.media_type.clone())
        .unwrap_or_else(|| {
            mime_guess::from_path(&relative_path)
                .first_or_octet_stream()
                .essence_str()
                .to_string()
        });
    let media_type = normalize_browser_media_type(detected_media_type);
    if !media_type.starts_with("image/") && !media_type.starts_with("audio/") {
        return Err(CommandError::new(
            "PROJECT_ASSET_MEDIA_TYPE",
            "Project Assetの形式を読み込めません。",
        ));
    }

    Ok(format!("data:{media_type};base64,{}", BASE64.encode(bytes)))
}

pub fn save_runtime_state(request: RuntimeSaveRequest) -> CommandResult<RuntimeSaveReceipt> {
    validate_runtime_slot(&request.slot)?;
    let root = project_root_from_input(Path::new(&request.root_path))?;
    let project = read_project_file(&root.join(PROJECT_FILE_NAME))?;
    validate_runtime_state(&project, &request.state)?;
    let saved_at = Utc::now().to_rfc3339();
    let envelope = RuntimeSaveEnvelope {
        version: RUNTIME_SAVE_VERSION,
        project_id: project.id,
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
    if bytes.len() as u64 > MAX_RUNTIME_SAVE_BYTES {
        return Err(CommandError::new(
            "RUNTIME_SAVE_TOO_LARGE",
            "Runtime Saveが64 MiBの上限を超えています。",
        ));
    }
    atomic_write_bytes(&runtime_save_path(&root, &request.slot), &bytes)?;
    Ok(RuntimeSaveReceipt {
        slot: request.slot,
        saved_at,
    })
}

pub fn load_runtime_state(request: RuntimeLoadRequest) -> CommandResult<RuntimeState> {
    validate_runtime_slot(&request.slot)?;
    let root = project_root_from_input(Path::new(&request.root_path))?;
    let project = read_project_file(&root.join(PROJECT_FILE_NAME))?;
    let path = runtime_save_path(&root, &request.slot);
    let metadata = fs::metadata(&path)
        .map_err(|error| CommandError::io("Runtime Saveの情報を読み取れません", error))?;
    if metadata.len() > MAX_RUNTIME_SAVE_BYTES {
        return Err(CommandError::new(
            "RUNTIME_SAVE_TOO_LARGE",
            "Runtime Saveが64 MiBの上限を超えています。",
        ));
    }
    let bytes =
        fs::read(&path).map_err(|error| CommandError::io("Runtime Saveを読み込めません", error))?;
    let header: RuntimeSaveEnvelopeHeader = serde_json::from_slice(&bytes).map_err(|error| {
        CommandError::new(
            "RUNTIME_SAVE_JSON",
            format!("Runtime Saveの形式が不正です: {error}"),
        )
    })?;
    if header.version != RUNTIME_SAVE_VERSION {
        return Err(CommandError::new(
            "RUNTIME_SAVE_VERSION",
            format!("Runtime Save version {} は未対応です。", header.version),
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
            "Runtime Saveは別のProjectのデータです。",
        ));
    }
    validate_runtime_state(&project, &envelope.state)?;
    Ok(envelope.state)
}

pub fn list_runtime_saves(root_path: String) -> CommandResult<Vec<RuntimeSaveSummary>> {
    let root = project_root_from_input(Path::new(&root_path))?;
    let project = read_project_file(&root.join(PROJECT_FILE_NAME))?;
    let mut summaries = Vec::new();
    for slot in RUNTIME_SAVE_SLOTS {
        let path = runtime_save_path(&root, slot);
        match fs::metadata(&path) {
            Ok(metadata) if metadata.is_file() => {
                summaries.push(summarize_runtime_save(&path, &project, slot));
            }
            Ok(_) => summaries.push(RuntimeSaveSummary {
                slot: slot.to_string(),
                status: RuntimeSaveStatus::Invalid,
                saved_at: None,
                current_scene_id: None,
                history_count: None,
                error_message: Some("セーブ先が通常ファイルではありません。".to_string()),
            }),
            Err(error) if error.kind() == io::ErrorKind::NotFound => {}
            Err(error) => {
                return Err(CommandError::io("Runtime Save一覧を読み取れません", error));
            }
        }
    }
    Ok(summaries)
}

pub fn delete_runtime_state(request: RuntimeLoadRequest) -> CommandResult<()> {
    validate_runtime_slot(&request.slot)?;
    let root = project_root_from_input(Path::new(&request.root_path))?;
    remove_file_if_exists(&runtime_save_path(&root, &request.slot))
}

pub(crate) fn summarize_runtime_save(
    path: &Path,
    project: &Project,
    slot: &str,
) -> RuntimeSaveSummary {
    let ready = (|| -> CommandResult<RuntimeSaveSummary> {
        let metadata = fs::metadata(path).map_err(|_| {
            CommandError::new("RUNTIME_SAVE_READ", "セーブデータを読み込めません。")
        })?;
        if metadata.len() > MAX_RUNTIME_SAVE_BYTES {
            return Err(CommandError::new(
                "RUNTIME_SAVE_TOO_LARGE",
                "セーブデータが64 MiBの上限を超えています。",
            ));
        }
        let bytes = fs::read(path).map_err(|_| {
            CommandError::new("RUNTIME_SAVE_READ", "セーブデータを読み込めません。")
        })?;
        let header: RuntimeSaveEnvelopeHeader = serde_json::from_slice(&bytes).map_err(|_| {
            CommandError::new("RUNTIME_SAVE_JSON", "セーブデータの形式が不正です。")
        })?;
        if header.version != RUNTIME_SAVE_VERSION {
            return Err(CommandError::new(
                "RUNTIME_SAVE_VERSION",
                "未対応のセーブデータです。",
            ));
        }
        let envelope: RuntimeSaveEnvelope = serde_json::from_slice(&bytes).map_err(|_| {
            CommandError::new("RUNTIME_SAVE_JSON", "セーブデータの形式が不正です。")
        })?;
        if envelope.project_id != project.id {
            return Err(CommandError::new(
                "RUNTIME_PROJECT_MISMATCH",
                "別の作品のセーブデータです。",
            ));
        }
        DateTime::parse_from_rfc3339(&envelope.saved_at)
            .map_err(|_| CommandError::new("RUNTIME_SAVE_DATE", "セーブ日時の形式が不正です。"))?;
        validate_runtime_state(project, &envelope.state).map_err(|_| {
            CommandError::new(
                "RUNTIME_SAVE_STATE",
                "現在の作品と互換性がないセーブデータです。",
            )
        })?;
        Ok(RuntimeSaveSummary {
            slot: slot.to_string(),
            status: RuntimeSaveStatus::Ready,
            saved_at: Some(envelope.saved_at),
            current_scene_id: Some(envelope.state.current_scene_id),
            history_count: Some(envelope.state.history.len()),
            error_message: None,
        })
    })();

    ready.unwrap_or_else(|error| RuntimeSaveSummary {
        slot: slot.to_string(),
        status: RuntimeSaveStatus::Invalid,
        saved_at: None,
        current_scene_id: None,
        history_count: None,
        error_message: Some(error.message),
    })
}

pub fn load_chat_history(request: ChatHistoryRequest) -> CommandResult<Vec<ChatMessage>> {
    let root = chat_project_root(&request)?;
    let path = root.join(CHAT_HISTORY_RELATIVE_PATH);
    let metadata = match fs::metadata(&path) {
        Ok(metadata) => metadata,
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(error) => return Err(CommandError::io("AI会話履歴の情報を読み取れません", error)),
    };
    if metadata.len() > MAX_CHAT_HISTORY_BYTES {
        return Err(CommandError::new(
            "CHAT_HISTORY_TOO_LARGE",
            "AI会話履歴が512 KiBの上限を超えています。",
        ));
    }
    let bytes =
        fs::read(&path).map_err(|error| CommandError::io("AI会話履歴を読み込めません", error))?;
    let envelope: ChatHistoryEnvelope = serde_json::from_slice(&bytes).map_err(|error| {
        CommandError::new(
            "CHAT_HISTORY_JSON",
            format!("AI会話履歴の形式が不正です: {error}"),
        )
    })?;
    if envelope.version != CHAT_HISTORY_VERSION {
        return Err(CommandError::new(
            "CHAT_HISTORY_VERSION",
            format!("AI会話履歴version {} は未対応です。", envelope.version),
        ));
    }
    if envelope.project_id != request.project_id {
        return Err(CommandError::new(
            "CHAT_PROJECT_MISMATCH",
            "AI会話履歴は別のProjectのデータです。",
        ));
    }
    validate_chat_messages(&envelope.messages)?;
    Ok(envelope.messages)
}

pub fn save_chat_history(request: SaveChatHistoryRequest) -> CommandResult<()> {
    let root = chat_project_root(&ChatHistoryRequest {
        root_path: request.root_path,
        project_id: request.project_id.clone(),
    })?;
    validate_chat_messages(&request.messages)?;
    let envelope = ChatHistoryEnvelope {
        version: CHAT_HISTORY_VERSION,
        project_id: request.project_id,
        updated_at: Utc::now().to_rfc3339(),
        messages: request.messages,
    };
    let mut bytes = serde_json::to_vec_pretty(&envelope).map_err(|error| {
        CommandError::new(
            "CHAT_HISTORY_JSON",
            format!("AI会話履歴を生成できません: {error}"),
        )
    })?;
    bytes.push(b'\n');
    if bytes.len() as u64 > MAX_CHAT_HISTORY_BYTES {
        return Err(CommandError::new(
            "CHAT_HISTORY_TOO_LARGE",
            "AI会話履歴が512 KiBの上限を超えています。",
        ));
    }
    atomic_write_bytes(&root.join(CHAT_HISTORY_RELATIVE_PATH), &bytes)
}

pub fn clear_chat_history(request: ChatHistoryRequest) -> CommandResult<()> {
    let root = chat_project_root(&request)?;
    let path = root.join(CHAT_HISTORY_RELATIVE_PATH);
    match fs::remove_file(path) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(CommandError::io("AI会話履歴を削除できません", error)),
    }
}

pub fn load_story_bible(request: StoryBibleRequest) -> CommandResult<StudioStoryBible> {
    let root = story_bible_project_root(&request)?;
    let path = root.join(STORY_BIBLE_RELATIVE_PATH);
    let metadata = match fs::metadata(&path) {
        Ok(metadata) => metadata,
        Err(error) if error.kind() == io::ErrorKind::NotFound => {
            return Ok(empty_story_bible(request.project_id));
        }
        Err(error) => return Err(CommandError::io("設定資料の情報を読み取れません", error)),
    };
    if metadata.len() > MAX_STORY_BIBLE_BYTES {
        return Err(CommandError::new(
            "STORY_BIBLE_TOO_LARGE",
            "設定資料が4 MiBの上限を超えています。",
        ));
    }
    let bytes =
        fs::read(&path).map_err(|error| CommandError::io("設定資料を読み込めません", error))?;
    let bible: StudioStoryBible = serde_json::from_slice(&bytes).map_err(|error| {
        CommandError::new(
            "STORY_BIBLE_JSON",
            format!("設定資料の形式が不正です: {error}"),
        )
    })?;
    if bible.version != STORY_BIBLE_VERSION {
        return Err(CommandError::new(
            "STORY_BIBLE_VERSION",
            format!("Story Bible version {} は未対応です。", bible.version),
        ));
    }
    if bible.project_id != request.project_id {
        return Err(CommandError::new(
            "STORY_BIBLE_PROJECT_MISMATCH",
            "設定資料は別のProjectのデータです。",
        ));
    }
    validate_story_bible(&bible)?;
    Ok(bible)
}

pub fn save_story_bible(request: SaveStoryBibleRequest) -> CommandResult<StudioStoryBible> {
    let root = story_bible_project_root(&StoryBibleRequest {
        root_path: request.root_path,
        project_id: request.project_id.clone(),
    })?;
    if request.bible.project_id != request.project_id {
        return Err(CommandError::new(
            "STORY_BIBLE_PROJECT_MISMATCH",
            "設定資料のProject IDが一致しません。",
        ));
    }
    let mut bible = request.bible;
    bible.updated_at = Utc::now().to_rfc3339();
    validate_story_bible(&bible)?;
    let mut bytes = serde_json::to_vec_pretty(&bible).map_err(|error| {
        CommandError::new(
            "STORY_BIBLE_JSON",
            format!("設定資料を生成できません: {error}"),
        )
    })?;
    bytes.push(b'\n');
    if bytes.len() as u64 > MAX_STORY_BIBLE_BYTES {
        return Err(CommandError::new(
            "STORY_BIBLE_TOO_LARGE",
            "設定資料が4 MiBの上限を超えています。",
        ));
    }
    atomic_write_bytes(&root.join(STORY_BIBLE_RELATIVE_PATH), &bytes)?;
    Ok(bible)
}

fn empty_story_bible(project_id: String) -> StudioStoryBible {
    StudioStoryBible {
        version: STORY_BIBLE_VERSION,
        project_id,
        updated_at: Utc::now().to_rfc3339(),
        entries: Vec::new(),
        character_notes: Vec::new(),
        scene_notes: Vec::new(),
    }
}

fn story_bible_project_root(request: &StoryBibleRequest) -> CommandResult<PathBuf> {
    let root = project_root_from_input(Path::new(&request.root_path))?;
    let project = read_project_file(&root.join(PROJECT_FILE_NAME))?;
    if project.id != request.project_id {
        return Err(CommandError::new(
            "STORY_BIBLE_PROJECT_MISMATCH",
            "設定資料のProject IDが一致しません。",
        ));
    }
    Ok(root)
}

fn validate_story_bible(bible: &StudioStoryBible) -> CommandResult<()> {
    if bible.version != STORY_BIBLE_VERSION {
        return Err(CommandError::new(
            "STORY_BIBLE_VERSION",
            format!("Story Bible version {} は未対応です。", bible.version),
        ));
    }
    if bible.project_id.trim().is_empty()
        || DateTime::parse_from_rfc3339(&bible.updated_at).is_err()
    {
        return Err(CommandError::new(
            "STORY_BIBLE_VALUE",
            "設定資料のProject IDまたは更新日時が不正です。",
        ));
    }
    if bible.entries.len() > MAX_STORY_BIBLE_ENTRIES
        || bible.character_notes.len() > MAX_STORY_BIBLE_CHARACTER_NOTES
        || bible.scene_notes.len() > MAX_STORY_BIBLE_SCENE_NOTES
    {
        return Err(CommandError::new(
            "STORY_BIBLE_LIMIT",
            "設定資料の登録件数が上限を超えています。",
        ));
    }

    let mut entry_ids = std::collections::HashSet::new();
    for entry in &bible.entries {
        if entry.id.trim().is_empty()
            || !entry_ids.insert(entry.id.as_str())
            || entry.name.trim().is_empty()
            || entry.name.chars().count() > MAX_STORY_BIBLE_NAME_CHARS
            || entry.summary.chars().count() > MAX_STORY_BIBLE_SHORT_TEXT_CHARS
            || entry.details.chars().count() > MAX_STORY_BIBLE_LONG_TEXT_CHARS
        {
            return Err(CommandError::new(
                "STORY_BIBLE_ENTRY",
                "設定資料のID、名前、または本文が不正です。",
            ));
        }
        validate_story_bible_tags(&entry.tags)?;
    }
    let entries_by_id = bible
        .entries
        .iter()
        .map(|entry| (entry.id.as_str(), entry))
        .collect::<std::collections::HashMap<_, _>>();
    for entry in &bible.entries {
        if let Some(parent_id) = entry.parent_entry_id.as_deref() {
            let parent = entries_by_id.get(parent_id);
            if entry.category != StoryBibleEntryCategory::Location
                || parent.is_none_or(|value| {
                    value.category != StoryBibleEntryCategory::Location || value.id == entry.id
                })
            {
                return Err(CommandError::new(
                    "STORY_BIBLE_REFERENCE",
                    "場所の親場所参照が不正です。",
                ));
            }
        }
    }
    if story_bible_has_parent_cycle(&bible.entries) {
        return Err(CommandError::new(
            "STORY_BIBLE_REFERENCE",
            "場所の親子関係が循環しています。",
        ));
    }

    let mut character_note_ids = std::collections::HashSet::new();
    for note in &bible.character_notes {
        if note.character_id.trim().is_empty()
            || !character_note_ids.insert(note.character_id.as_str())
        {
            return Err(CommandError::new(
                "STORY_BIBLE_CHARACTER_NOTE",
                "人物補足のCharacter IDは必須で、重複できません。",
            ));
        }
        for value in [
            &note.background,
            &note.goal,
            &note.secret,
            &note.speech_style,
            &note.arc,
            &note.relationship_notes,
        ] {
            if value.chars().count() > MAX_STORY_BIBLE_LONG_TEXT_CHARS {
                return Err(CommandError::new(
                    "STORY_BIBLE_CHARACTER_NOTE",
                    "人物補足は各項目20,000文字以内で指定してください。",
                ));
            }
        }
        validate_story_bible_tags(&note.tags)?;
    }

    let location_ids = bible
        .entries
        .iter()
        .filter(|entry| entry.category == StoryBibleEntryCategory::Location)
        .map(|entry| entry.id.as_str())
        .collect::<std::collections::HashSet<_>>();
    let mut scene_note_ids = std::collections::HashSet::new();
    for note in &bible.scene_notes {
        if note.scene_id.trim().is_empty() || !scene_note_ids.insert(note.scene_id.as_str()) {
            return Err(CommandError::new(
                "STORY_BIBLE_SCENE_NOTE",
                "シーン補足のScene IDは必須で、重複できません。",
            ));
        }
        if note
            .location_entry_id
            .as_deref()
            .is_some_and(|id| !location_ids.contains(id))
        {
            return Err(CommandError::new(
                "STORY_BIBLE_REFERENCE",
                "シーン補足の場所参照が不正です。",
            ));
        }
        if note.time_of_day.chars().count() > MAX_STORY_BIBLE_SHORT_TEXT_CHARS
            || [&note.purpose, &note.foreshadowing, &note.notes]
                .iter()
                .any(|value| value.chars().count() > MAX_STORY_BIBLE_LONG_TEXT_CHARS)
        {
            return Err(CommandError::new(
                "STORY_BIBLE_SCENE_NOTE",
                "シーン補足の本文が上限を超えています。",
            ));
        }
        let unique_character_ids = note
            .character_ids
            .iter()
            .collect::<std::collections::HashSet<_>>();
        if unique_character_ids.len() != note.character_ids.len()
            || note.character_ids.iter().any(|id| id.trim().is_empty())
        {
            return Err(CommandError::new(
                "STORY_BIBLE_REFERENCE",
                "シーン補足の登場人物参照が不正です。",
            ));
        }
    }
    Ok(())
}

fn validate_story_bible_tags(tags: &[String]) -> CommandResult<()> {
    let unique = tags.iter().collect::<std::collections::HashSet<_>>();
    if tags.len() > MAX_STORY_BIBLE_TAGS
        || unique.len() != tags.len()
        || tags
            .iter()
            .any(|tag| tag.trim().is_empty() || tag.chars().count() > MAX_STORY_BIBLE_TAG_CHARS)
    {
        return Err(CommandError::new(
            "STORY_BIBLE_TAG",
            "タグは重複なしで20件、各40文字以内で指定してください。",
        ));
    }
    Ok(())
}

fn story_bible_has_parent_cycle(entries: &[StoryBibleEntry]) -> bool {
    let parents = entries
        .iter()
        .filter_map(|entry| {
            entry
                .parent_entry_id
                .as_deref()
                .map(|parent_id| (entry.id.as_str(), parent_id))
        })
        .collect::<std::collections::HashMap<_, _>>();
    entries.iter().any(|entry| {
        let mut visited = std::collections::HashSet::new();
        let mut current = Some(entry.id.as_str());
        while let Some(id) = current {
            if !visited.insert(id) {
                return true;
            }
            current = parents.get(id).copied();
        }
        false
    })
}

fn chat_project_root(request: &ChatHistoryRequest) -> CommandResult<PathBuf> {
    let root = project_root_from_input(Path::new(&request.root_path))?;
    let project = read_project_file(&root.join(PROJECT_FILE_NAME))?;
    if project.id != request.project_id {
        return Err(CommandError::new(
            "CHAT_PROJECT_MISMATCH",
            "AI会話履歴のProject IDが一致しません。",
        ));
    }
    Ok(root)
}

fn validate_chat_messages(messages: &[ChatMessage]) -> CommandResult<()> {
    if messages.len() > MAX_CHAT_MESSAGES {
        return Err(CommandError::new(
            "CHAT_HISTORY_LIMIT",
            format!("AI会話履歴は{MAX_CHAT_MESSAGES}件以内で保存してください。"),
        ));
    }
    let mut ids = std::collections::HashSet::new();
    for message in messages {
        if message.id.trim().is_empty() || !ids.insert(message.id.as_str()) {
            return Err(CommandError::new(
                "CHAT_HISTORY_MESSAGE",
                "AI会話履歴のMessage IDは必須で、重複できません。",
            ));
        }
        if message.content.trim().is_empty()
            || message.content.chars().count() > MAX_CHAT_MESSAGE_CHARS
        {
            return Err(CommandError::new(
                "CHAT_HISTORY_MESSAGE",
                format!("AI会話メッセージは1〜{MAX_CHAT_MESSAGE_CHARS}文字で指定してください。"),
            ));
        }
        if DateTime::parse_from_rfc3339(&message.created_at).is_err() {
            return Err(CommandError::new(
                "CHAT_HISTORY_MESSAGE",
                "AI会話メッセージの作成日時が不正です。",
            ));
        }
        if message.command_label.as_ref().is_some_and(|label| {
            label.trim().is_empty() || label.chars().count() > MAX_CHAT_LABEL_CHARS
        }) {
            return Err(CommandError::new(
                "CHAT_HISTORY_MESSAGE",
                format!(
                    "AI会話メッセージの状態表示は1〜{MAX_CHAT_LABEL_CHARS}文字で指定してください。"
                ),
            ));
        }
    }
    Ok(())
}

fn session_for(root: PathBuf, project: Project) -> CommandResult<ProjectSession> {
    let project_file = root.join(PROJECT_FILE_NAME);
    let recovery = recovery_info(&root, &project)?;
    Ok(ProjectSession {
        last_saved_at: project.updated_at.clone(),
        project,
        root_path: path_string(&root),
        project_file_path: path_string(&project_file),
        recovery,
    })
}

fn recovery_info(root: &Path, saved_project: &Project) -> CommandResult<Option<RecoveryInfo>> {
    let autosave_path = root.join(AUTOSAVE_RELATIVE_PATH);
    if !autosave_path.is_file() {
        return Ok(None);
    }
    let autosave = read_project_file(&autosave_path)?;
    let autosave_time = DateTime::parse_from_rfc3339(&autosave.updated_at).ok();
    let saved_time = DateTime::parse_from_rfc3339(&saved_project.updated_at).ok();
    let is_newer = match (autosave_time, saved_time) {
        (Some(autosave), Some(saved)) => autosave > saved,
        _ => autosave.updated_at != saved_project.updated_at,
    };
    Ok(is_newer.then(|| RecoveryInfo {
        saved_at: autosave.updated_at,
    }))
}

fn create_project_directories(root: &Path) -> CommandResult<()> {
    for relative in [
        ".autosave",
        ".runtime/saves",
        ".studio",
        "assets/.thumbnails",
        "assets/backgrounds",
        "assets/characters",
        "assets/bgm",
        "assets/se",
        "assets/voice",
    ] {
        fs::create_dir_all(root.join(relative))
            .map_err(|error| CommandError::io("プロジェクト構造を作成できません", error))?;
    }
    Ok(())
}

fn runtime_save_path(root: &Path, slot: &str) -> PathBuf {
    root.join(".runtime")
        .join("saves")
        .join(format!("{slot}.json"))
}

pub(crate) fn validate_runtime_slot(slot: &str) -> CommandResult<()> {
    if slot.is_empty()
        || slot.len() > 32
        || !slot
            .bytes()
            .all(|value| value.is_ascii_alphanumeric() || matches!(value, b'-' | b'_'))
    {
        return Err(CommandError::new(
            "RUNTIME_SLOT",
            "セーブスロットは英数字、-、_の1〜32文字で指定してください。",
        ));
    }
    Ok(())
}

pub(crate) fn validate_runtime_state(project: &Project, state: &RuntimeState) -> CommandResult<()> {
    let scene = project
        .story
        .scenes
        .iter()
        .find(|scene| scene.id == state.current_scene_id)
        .ok_or_else(|| {
            CommandError::new(
                "RUNTIME_SCENE",
                "Runtime Stateの現在シーンがProjectに存在しません。",
            )
        })?;
    if state.node_index > scene.nodes.len() {
        return Err(CommandError::new(
            "RUNTIME_NODE",
            "Runtime StateのNode位置がシーン範囲外です。",
        ));
    }
    if matches!(
        scene.nodes.get(state.node_index),
        Some(StoryNode::Stage { .. })
    ) {
        return Err(CommandError::new(
            "RUNTIME_STAGE_PENDING",
            "未処理の演出Nodeを指すRuntime Stateは保存できません。",
        ));
    }
    if let Some(asset_id) = &state.presentation.background_asset_id {
        validate_runtime_asset_reference(project, asset_id, AssetType::Background)?;
    }
    if let Some(asset_id) = &state.presentation.bgm_asset_id {
        validate_runtime_asset_reference(project, asset_id, AssetType::Bgm)?;
    }
    if let Some(portraits) = &state.presentation.portraits {
        validate_runtime_portraits(project, portraits)?;
    }
    if let Some(screen_fade) = state.presentation.screen_fade {
        match screen_fade {
            crate::domain::ScreenFadeState::Clear
            | crate::domain::ScreenFadeState::Black => {}
        }
    }
    if state.variables.len() != project.variables.len() {
        return Err(CommandError::new(
            "RUNTIME_VARIABLES",
            "Runtime Stateの変数集合がProjectと一致しません。",
        ));
    }
    for definition in &project.variables {
        let value = state.variables.get(&definition.id).ok_or_else(|| {
            CommandError::new(
                "RUNTIME_VARIABLES",
                format!("Runtime Stateに変数 '{}' がありません。", definition.id),
            )
        })?;
        let type_matches = matches!(
            (&definition.variable_type, value),
            (VariableType::String, VariableValue::String(_))
                | (VariableType::Number, VariableValue::Number(_))
                | (VariableType::Boolean, VariableValue::Boolean(_))
        );
        if !type_matches {
            return Err(CommandError::new(
                "RUNTIME_VARIABLES",
                format!(
                    "Runtime Stateの変数 '{}' の型が一致しません。",
                    definition.id
                ),
            ));
        }
    }
    for entry in &state.history {
        let history_scene = project
            .story
            .scenes
            .iter()
            .find(|candidate| candidate.id == entry.scene_id)
            .ok_or_else(|| {
                CommandError::new(
                    "RUNTIME_HISTORY",
                    "Runtime履歴が存在しないシーンを参照しています。",
                )
            })?;
        let node_exists = history_scene.nodes.iter().any(|node| {
            let id = match node {
                StoryNode::Dialogue { id, .. }
                | StoryNode::Narration { id, .. }
                | StoryNode::Choice { id, .. }
                | StoryNode::Command { id, .. }
                | StoryNode::Stage { id, .. }
                | StoryNode::Jump { id, .. }
                | StoryNode::Branch { id, .. }
                | StoryNode::End { id, .. } => id,
            };
            id == &entry.node_id
        });
        if !node_exists {
            return Err(CommandError::new(
                "RUNTIME_HISTORY",
                "Runtime履歴が存在しないNodeを参照しています。",
            ));
        }
        if let Some(character_id) = &entry.character_id {
            if !project
                .characters
                .iter()
                .any(|character| &character.id == character_id)
            {
                return Err(CommandError::new(
                    "RUNTIME_HISTORY",
                    "Runtime履歴が存在しないCharacterを参照しています。",
                ));
            }
        }
    }
    Ok(())
}

fn validate_runtime_portraits(
    project: &Project,
    portraits: &[crate::domain::RuntimePortraitState],
) -> CommandResult<()> {
    if portraits.len() > 3 {
        return Err(CommandError::new(
            "RUNTIME_PRESENTATION",
            "Runtime演出状態の立ち絵は3人までです。",
        ));
    }
    let mut character_ids = HashSet::new();
    let mut positions = HashSet::new();
    for portrait in portraits {
        if portrait.character_id.trim().is_empty()
            || !character_ids.insert(portrait.character_id.as_str())
        {
            return Err(CommandError::new(
                "RUNTIME_PRESENTATION",
                "Runtime演出状態の立ち絵Characterが空または重複しています。",
            ));
        }
        if !positions.insert(portrait.position) {
            return Err(CommandError::new(
                "RUNTIME_PRESENTATION",
                "Runtime演出状態の立ち絵位置が重複しています。",
            ));
        }
        let character = project
            .characters
            .iter()
            .find(|character| character.id == portrait.character_id)
            .ok_or_else(|| {
                CommandError::new(
                    "RUNTIME_PRESENTATION",
                    "Runtime演出状態の立ち絵Characterが存在しません。",
                )
            })?;
        if portrait.expression.trim().is_empty()
            || portrait.expression.trim() != portrait.expression
        {
            return Err(CommandError::new(
                "RUNTIME_PRESENTATION",
                "Runtime演出状態の立ち絵表情は前後空白のない必須値です。",
            ));
        }
        let registered_portrait = character
            .portraits
            .iter()
            .find(|candidate| candidate.expression == portrait.expression)
            .ok_or_else(|| {
                CommandError::new(
                    "RUNTIME_PRESENTATION",
                    "Runtime演出状態の立ち絵表情がCharacterに登録されていません。",
                )
            })?;
        validate_runtime_asset_reference(
            project,
            &registered_portrait.asset_id,
            AssetType::Character,
        )?;
    }
    Ok(())
}

fn validate_runtime_asset_reference(
    project: &Project,
    asset_id: &str,
    expected_type: AssetType,
) -> CommandResult<()> {
    if asset_id.trim().is_empty() {
        return Err(CommandError::new(
            "RUNTIME_PRESENTATION",
            "Runtime演出状態のAsset IDが空です。",
        ));
    }
    match project.assets.iter().find(|asset| asset.id == asset_id) {
        Some(asset) if asset.asset_type == expected_type => Ok(()),
        Some(_) => Err(CommandError::new(
            "RUNTIME_PRESENTATION",
            "Runtime演出状態のAsset種別が一致しません。",
        )),
        None => Err(CommandError::new(
            "RUNTIME_PRESENTATION",
            "Runtime演出状態が存在しないAssetを参照しています。",
        )),
    }
}

pub(crate) fn project_root_from_input(input: &Path) -> CommandResult<PathBuf> {
    let canonical = input
        .canonicalize()
        .map_err(|error| CommandError::io("プロジェクトパスを開けません", error))?;
    let root = if canonical.is_file() {
        if canonical.file_name().and_then(|value| value.to_str()) != Some(PROJECT_FILE_NAME) {
            return Err(CommandError::new(
                "PROJECT_FILE_NAME",
                "project.jsonを選択してください。",
            ));
        }
        canonical
            .parent()
            .map(Path::to_path_buf)
            .ok_or_else(|| CommandError::new("PROJECT_PATH", "親フォルダを取得できません。"))?
    } else if canonical.is_dir() {
        canonical
    } else {
        return Err(CommandError::new(
            "PROJECT_PATH",
            "プロジェクトパスが見つかりません。",
        ));
    };
    if !root.join(PROJECT_FILE_NAME).is_file() {
        return Err(CommandError::new(
            "PROJECT_NOT_FOUND",
            "選択したフォルダにproject.jsonがありません。",
        ));
    }
    Ok(root)
}

pub(crate) fn canonical_directory(path: &Path) -> CommandResult<PathBuf> {
    let canonical = path
        .canonicalize()
        .map_err(|error| CommandError::io("保存先フォルダを開けません", error))?;
    if canonical.is_dir() {
        Ok(canonical)
    } else {
        Err(CommandError::new(
            "PARENT_NOT_DIRECTORY",
            "保存先にはフォルダを指定してください。",
        ))
    }
}

pub(crate) fn read_project_file(path: &Path) -> CommandResult<Project> {
    let bytes =
        fs::read(path).map_err(|error| CommandError::io("Project JSONを読み込めません", error))?;
    let value: serde_json::Value = serde_json::from_slice(&bytes).map_err(|error| {
        CommandError::new(
            "PROJECT_JSON",
            format!("Project JSONの形式が不正です（{}行目）。", error.line()),
        )
    })?;
    let schema_version = value
        .get("schemaVersion")
        .and_then(serde_json::Value::as_u64)
        .ok_or_else(|| CommandError::invalid("schemaVersionがありません。"))?;
    if schema_version != crate::domain::PROJECT_SCHEMA_VERSION as u64 {
        return Err(CommandError::new(
            "UNSUPPORTED_SCHEMA_VERSION",
            format!(
                "schemaVersion {schema_version} はこのアプリでは開けません。対応バージョンは {} です。",
                crate::domain::PROJECT_SCHEMA_VERSION
            ),
        ));
    }
    let project: Project = serde_json::from_value(value).map_err(|error| {
        CommandError::new(
            "PROJECT_JSON",
            format!("Project JSONを解釈できません: {error}"),
        )
    })?;
    validate_or_error(&project)?;
    Ok(project)
}

fn write_project_file(path: &Path, project: &Project) -> CommandResult<()> {
    validate_or_error(project)?;
    let mut json = serde_json::to_vec_pretty(project).map_err(|error| {
        CommandError::new(
            "PROJECT_JSON",
            format!("Project JSONを生成できません: {error}"),
        )
    })?;
    json.push(b'\n');
    atomic_write_bytes(path, &json)
}

fn validate_or_error(project: &Project) -> CommandResult<()> {
    validate_project(project).map_err(|errors| {
        CommandError::invalid(format!(
            "Projectの検証に失敗しました: {}",
            errors.join(" / ")
        ))
    })
}

pub(crate) fn atomic_write_bytes(path: &Path, bytes: &[u8]) -> CommandResult<()> {
    let parent = path
        .parent()
        .ok_or_else(|| CommandError::new("WRITE_PATH", "保存先フォルダを取得できません。"))?;
    fs::create_dir_all(parent)
        .map_err(|error| CommandError::io("保存先フォルダを作成できません", error))?;
    let mut temporary = NamedTempFile::new_in(parent)
        .map_err(|error| CommandError::io("一時ファイルを作成できません", error))?;
    temporary
        .write_all(bytes)
        .and_then(|_| temporary.flush())
        .and_then(|_| temporary.as_file().sync_all())
        .map_err(|error| CommandError::io("一時ファイルを書き込めません", error))?;
    temporary
        .persist(path)
        .map_err(|error| CommandError::io("保存ファイルを置換できません", error.error))?;
    Ok(())
}

fn atomic_copy(source: &Path, target: &Path) -> CommandResult<()> {
    let parent = target
        .parent()
        .ok_or_else(|| CommandError::new("ASSET_PATH", "アセット保存先を取得できません。"))?;
    let mut input =
        File::open(source).map_err(|error| CommandError::io("アセットを開けません", error))?;
    let mut temporary = NamedTempFile::new_in(parent)
        .map_err(|error| CommandError::io("アセット一時ファイルを作成できません", error))?;
    io::copy(&mut input, &mut temporary)
        .and_then(|_| temporary.flush())
        .and_then(|_| temporary.as_file().sync_all())
        .map_err(|error| CommandError::io("アセットをコピーできません", error))?;
    temporary
        .persist(target)
        .map_err(|error| CommandError::io("アセットを保存できません", error.error))?;
    Ok(())
}

fn make_thumbnail(image: &DynamicImage) -> CommandResult<Vec<u8>> {
    let thumbnail = image.thumbnail(320, 180);
    let mut bytes = Vec::new();
    thumbnail
        .write_to(&mut Cursor::new(&mut bytes), ImageFormat::Png)
        .map_err(|error| {
            CommandError::new("THUMBNAIL", format!("サムネイルを生成できません: {error}"))
        })?;
    Ok(bytes)
}

fn validate_extension(asset_type: AssetType, extension: &str) -> CommandResult<()> {
    let supported = match asset_type {
        AssetType::Background | AssetType::Character => ["png", "jpg", "jpeg", "webp"].as_slice(),
        AssetType::Bgm => ["mp3", "ogg", "wav", "flac"].as_slice(),
        AssetType::Se => ["mp3", "ogg", "wav", "flac", "m4a"].as_slice(),
        AssetType::Voice => ["mp3", "ogg", "wav", "flac", "m4a"].as_slice(),
    };
    if supported.contains(&extension) {
        Ok(())
    } else {
        Err(CommandError::new(
            "ASSET_EXTENSION",
            format!(".{extension} は選択したアセット種別では使用できません。"),
        ))
    }
}

fn validate_audio_content(media_type: &str) -> CommandResult<()> {
    let supported = matches!(
        media_type,
        "audio/mpeg"
            | "audio/ogg"
            | "audio/wav"
            | "audio/x-wav"
            | "audio/flac"
            | "audio/x-flac"
            | "audio/mp4"
            | "video/mp4"
            | "application/ogg"
    );
    if supported {
        Ok(())
    } else {
        Err(CommandError::new(
            "ASSET_FORMAT",
            "拡張子と音声ファイルの内容が一致しません。",
        ))
    }
}

fn normalize_browser_media_type(media_type: String) -> String {
    match media_type.as_str() {
        "video/mp4" => "audio/mp4".to_string(),
        "application/ogg" => "audio/ogg".to_string(),
        _ => media_type,
    }
}

fn asset_directory(asset_type: AssetType) -> &'static str {
    match asset_type {
        AssetType::Background => "assets/backgrounds",
        AssetType::Character => "assets/characters",
        AssetType::Bgm => "assets/bgm",
        AssetType::Se => "assets/se",
        AssetType::Voice => "assets/voice",
    }
}

fn safe_ascii_file_stem(value: &str) -> String {
    let mut result = String::new();
    let mut separator_pending = false;
    for character in value.chars() {
        if character.is_ascii_alphanumeric() {
            if separator_pending && !result.is_empty() {
                result.push('-');
            }
            separator_pending = false;
            result.push(character.to_ascii_lowercase());
        } else {
            separator_pending = true;
        }
        if result.len() >= 40 {
            break;
        }
    }
    if result.is_empty() {
        "asset".to_string()
    } else {
        result
    }
}

fn project_directory_name(title: &str) -> String {
    let mut result = String::new();
    let mut separator_pending = false;
    for character in title.trim().chars() {
        if character.is_alphanumeric() || matches!(character, '-' | '_') {
            if separator_pending && !result.is_empty() {
                result.push('-');
            }
            separator_pending = false;
            result.push(character);
        } else {
            separator_pending = true;
        }
        if result.chars().count() >= 48 {
            break;
        }
    }
    if result.is_empty() {
        format!("visual-novel-{}", &Uuid::new_v4().simple().to_string()[..8])
    } else {
        result
    }
}

pub(crate) fn remove_file_if_exists(path: &Path) -> CommandResult<()> {
    match fs::remove_file(path) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(CommandError::io("復旧ファイルを削除できません", error)),
    }
}

fn path_string(path: &Path) -> String {
    path.to_string_lossy().into_owned()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::{
        Character, CharacterPortrait, CharacterRole, ConditionExpression, ConditionGroup,
        ConditionOperator, LogicalOperator, PortraitPosition, RuntimePortraitState,
        RuntimePresentationState, Scene, VariableCondition, VariableDefinition,
    };
    use image::RgbaImage;
    use tempfile::tempdir;

    #[test]
    fn creates_saves_and_opens_project() {
        let parent = tempdir().unwrap();
        let created = create_project(CreateProjectRequest {
            parent_path: path_string(parent.path()),
            title: "M1 Test".to_string(),
        })
        .unwrap();

        assert!(Path::new(&created.project_file_path).is_file());
        let mut project = created.project;
        project.description = "保存テスト".to_string();
        let saved = save_project(SaveProjectRequest {
            root_path: created.root_path.clone(),
            project,
        })
        .unwrap();
        let opened = open_project(saved.root_path.clone()).unwrap();
        assert_eq!(opened.project.description, "保存テスト");
        assert!(opened.recovery.is_none());
    }

    #[test]
    fn saves_and_opens_branch_with_compound_condition() {
        let parent = tempdir().unwrap();
        let created = create_project(CreateProjectRequest {
            parent_path: path_string(parent.path()),
            title: "Branch Persistence Test".to_string(),
        })
        .unwrap();
        let mut project = created.project;
        project.variables.push(VariableDefinition {
            id: "flag".to_string(),
            name: "分岐フラグ".to_string(),
            variable_type: VariableType::Boolean,
            initial_value: VariableValue::Boolean(true),
            description: String::new(),
        });
        project.story.start_scene_id = Some("scene-start".to_string());
        project.story.scenes = vec![
            Scene {
                id: "scene-start".to_string(),
                title: "開始".to_string(),
                background_asset_id: None,
                bgm_asset_id: None,
                nodes: vec![StoryNode::Branch {
                    id: "branch-route".to_string(),
                    condition: ConditionExpression::Group(ConditionGroup {
                        operator: LogicalOperator::And,
                        conditions: vec![
                            VariableCondition {
                                variable_id: "flag".to_string(),
                                operator: ConditionOperator::Eq,
                                value: VariableValue::Boolean(true),
                            },
                            VariableCondition {
                                variable_id: "flag".to_string(),
                                operator: ConditionOperator::Neq,
                                value: VariableValue::Boolean(false),
                            },
                        ],
                    }),
                    true_scene_id: "scene-end".to_string(),
                    false_scene_id: "scene-end".to_string(),
                }],
            },
            Scene {
                id: "scene-end".to_string(),
                title: "終了".to_string(),
                background_asset_id: None,
                bgm_asset_id: None,
                nodes: vec![StoryNode::End {
                    id: "end".to_string(),
                    ending_name: Some("END".to_string()),
                }],
            },
        ];

        save_project(SaveProjectRequest {
            root_path: created.root_path.clone(),
            project: project.clone(),
        })
        .unwrap();
        let opened = open_project(created.root_path).unwrap();

        assert_eq!(opened.project.story, project.story);
        assert_eq!(opened.project.variables, project.variables);
    }

    #[test]
    fn rejects_v1_project_without_overwriting_it() {
        let directory = tempdir().unwrap();
        let path = directory.path().join(PROJECT_FILE_NAME);
        let mut value = serde_json::to_value(Project::blank("旧Project")).unwrap();
        value["schemaVersion"] = serde_json::json!(1);
        let original = serde_json::to_vec_pretty(&value).unwrap();
        fs::write(&path, &original).unwrap();

        let error = read_project_file(&path).unwrap_err();

        assert_eq!(error.code, "UNSUPPORTED_SCHEMA_VERSION");
        assert!(error.message.contains("schemaVersion 1"));
        assert!(error.message.contains("2"));
        assert_eq!(fs::read(path).unwrap(), original);
    }

    #[test]
    fn reports_newer_autosave_for_recovery() {
        let parent = tempdir().unwrap();
        let created = create_project(CreateProjectRequest {
            parent_path: path_string(parent.path()),
            title: "Recovery Test".to_string(),
        })
        .unwrap();
        let mut autosave = created.project.clone();
        autosave.updated_at = "2099-01-01T00:00:00Z".to_string();
        autosave.description = "未保存".to_string();
        autosave_project(SaveProjectRequest {
            root_path: created.root_path.clone(),
            project: autosave,
        })
        .unwrap();

        let opened = open_project(created.root_path.clone()).unwrap();
        assert!(opened.recovery.is_some());
        let recovered = recover_project(created.root_path).unwrap();
        assert_eq!(recovered.description, "未保存");
    }

    #[test]
    fn imports_image_and_generates_thumbnail() {
        let parent = tempdir().unwrap();
        let created = create_project(CreateProjectRequest {
            parent_path: path_string(parent.path()),
            title: "Asset Test".to_string(),
        })
        .unwrap();
        let source = parent.path().join("source.png");
        RgbaImage::new(64, 32).save(&source).unwrap();

        let imported = import_asset(ImportAssetRequest {
            root_path: created.root_path.clone(),
            source_path: path_string(&source),
            asset_type: AssetType::Background,
        })
        .unwrap();

        assert_eq!(imported.asset.width, Some(64));
        assert_eq!(imported.asset.height, Some(32));
        assert!(imported
            .thumbnail_data_url
            .unwrap()
            .starts_with("data:image/png;base64,"));
        assert!(Path::new(&created.root_path)
            .join(imported.asset.relative_path)
            .is_file());
        assert!(Path::new(&created.root_path)
            .join(imported.asset.thumbnail_relative_path.unwrap())
            .is_file());
    }

    #[test]
    fn loads_only_registered_project_assets_as_data_urls() {
        let parent = tempdir().unwrap();
        let created = create_project(CreateProjectRequest {
            parent_path: path_string(parent.path()),
            title: "Project Asset Test".to_string(),
        })
        .unwrap();
        let relative_path = "assets/se/chime.ogg";
        fs::write(
            Path::new(&created.root_path).join(relative_path),
            b"OggS\0\0\0\0",
        )
        .unwrap();
        let mut project = created.project;
        project.assets.push(Asset {
            id: "asset-se".to_string(),
            asset_type: AssetType::Se,
            name: "チャイム".to_string(),
            relative_path: relative_path.to_string(),
            thumbnail_relative_path: None,
            media_type: Some("audio/ogg".to_string()),
            width: None,
            height: None,
            duration_ms: None,
        });
        save_project(SaveProjectRequest {
            root_path: created.root_path.clone(),
            project,
        })
        .unwrap();

        let data_url =
            load_project_asset(created.root_path.clone(), relative_path.to_string()).unwrap();
        assert!(data_url.starts_with("data:audio/ogg;base64,"));
        assert_eq!(
            load_project_asset(created.root_path.clone(), "../project.json".to_string())
                .unwrap_err()
                .code,
            "PROJECT_ASSET_PATH"
        );
        assert_eq!(
            load_project_asset(created.root_path, "assets/se/unregistered.ogg".to_string())
                .unwrap_err()
                .code,
            "PROJECT_ASSET_UNREGISTERED"
        );
    }

    #[test]
    fn rejects_wrong_extension_for_asset_type() {
        assert!(validate_extension(AssetType::Background, "mp3").is_err());
        assert!(validate_extension(AssetType::Se, "m4a").is_ok());
        assert!(validate_extension(AssetType::Voice, "m4a").is_ok());
    }

    #[test]
    fn saves_lists_loads_and_deletes_runtime_state() {
        let parent = tempdir().unwrap();
        let created = create_project(CreateProjectRequest {
            parent_path: path_string(parent.path()),
            title: "Runtime Test".to_string(),
        })
        .unwrap();
        let state = RuntimeState {
            current_scene_id: "scene-start".to_string(),
            node_index: 0,
            variables: std::collections::HashMap::new(),
            history: Vec::new(),
            presentation: RuntimePresentationState::default(),
        };
        let mut project = created.project;
        project.story.start_scene_id = Some("scene-start".to_string());
        project.story.scenes.push(crate::domain::Scene {
            id: "scene-start".to_string(),
            title: "開始".to_string(),
            background_asset_id: None,
            bgm_asset_id: None,
            nodes: vec![StoryNode::End {
                id: "end".to_string(),
                ending_name: None,
            }],
        });
        save_project(SaveProjectRequest {
            root_path: created.root_path.clone(),
            project,
        })
        .unwrap();

        let receipt = save_runtime_state(RuntimeSaveRequest {
            root_path: created.root_path.clone(),
            slot: "quick".to_string(),
            state: state.clone(),
        })
        .unwrap();
        let loaded = load_runtime_state(RuntimeLoadRequest {
            root_path: created.root_path.clone(),
            slot: "quick".to_string(),
        })
        .unwrap();
        save_runtime_state(RuntimeSaveRequest {
            root_path: created.root_path.clone(),
            slot: "save-1".to_string(),
            state: state.clone(),
        })
        .unwrap();
        fs::write(
            Path::new(&created.root_path).join(".runtime/saves/save-2.json"),
            b"invalid",
        )
        .unwrap();
        let quick_path = Path::new(&created.root_path).join(".runtime/saves/quick.json");
        let mut legacy: serde_json::Value =
            serde_json::from_slice(&fs::read(&quick_path).unwrap()).unwrap();
        legacy["version"] = serde_json::json!(1);
        legacy["state"]
            .as_object_mut()
            .unwrap()
            .remove("presentation");
        fs::write(
            Path::new(&created.root_path).join(".runtime/saves/save-3.json"),
            serde_json::to_vec_pretty(&legacy).unwrap(),
        )
        .unwrap();
        let summaries = list_runtime_saves(created.root_path.clone()).unwrap();

        assert_eq!(receipt.slot, "quick");
        assert_eq!(loaded, state);
        assert_eq!(
            summaries
                .iter()
                .map(|summary| summary.slot.as_str())
                .collect::<Vec<_>>(),
            vec!["quick", "save-1", "save-2", "save-3"]
        );
        assert_eq!(summaries[0].status, RuntimeSaveStatus::Ready);
        assert_eq!(
            summaries[0].current_scene_id.as_deref(),
            Some("scene-start")
        );
        assert_eq!(summaries[0].history_count, Some(0));
        assert_eq!(summaries[2].status, RuntimeSaveStatus::Invalid);
        assert!(summaries[2].error_message.is_some());
        assert_eq!(summaries[3].status, RuntimeSaveStatus::Invalid);
        let legacy_error = load_runtime_state(RuntimeLoadRequest {
            root_path: created.root_path.clone(),
            slot: "save-3".to_string(),
        })
        .unwrap_err();
        assert_eq!(legacy_error.code, "RUNTIME_SAVE_VERSION");
        assert!(Path::new(&created.root_path)
            .join(".runtime/saves/quick.json")
            .is_file());
        delete_runtime_state(RuntimeLoadRequest {
            root_path: created.root_path.clone(),
            slot: "quick".to_string(),
        })
        .unwrap();
        assert!(!Path::new(&created.root_path)
            .join(".runtime/saves/quick.json")
            .exists());
        assert!(Path::new(&created.root_path)
            .join(".runtime/saves/save-1.json")
            .is_file());
    }

    #[test]
    fn validates_runtime_presentation_asset_references() {
        let mut project = Project::blank("Runtime Presentation");
        project.assets.extend([
            Asset {
                id: "asset-bg".to_string(),
                asset_type: AssetType::Background,
                name: "背景".to_string(),
                relative_path: "assets/backgrounds/bg.png".to_string(),
                thumbnail_relative_path: None,
                media_type: Some("image/png".to_string()),
                width: None,
                height: None,
                duration_ms: None,
            },
            Asset {
                id: "asset-bgm".to_string(),
                asset_type: AssetType::Bgm,
                name: "BGM".to_string(),
                relative_path: "assets/bgm/theme.ogg".to_string(),
                thumbnail_relative_path: None,
                media_type: Some("audio/ogg".to_string()),
                width: None,
                height: None,
                duration_ms: None,
            },
        ]);
        project.story.start_scene_id = Some("scene-start".to_string());
        project.story.scenes.push(Scene {
            id: "scene-start".to_string(),
            title: "開始".to_string(),
            background_asset_id: None,
            bgm_asset_id: None,
            nodes: Vec::new(),
        });
        let mut state = RuntimeState {
            current_scene_id: "scene-start".to_string(),
            node_index: 0,
            variables: std::collections::HashMap::new(),
            history: Vec::new(),
            presentation: RuntimePresentationState {
                background_asset_id: Some("asset-bg".to_string()),
                bgm_asset_id: Some("asset-bgm".to_string()),
                portraits: None,
                screen_fade: None,
            },
        };

        assert!(validate_runtime_state(&project, &state).is_ok());

        state.presentation.background_asset_id = Some("asset-bgm".to_string());
        assert_eq!(
            validate_runtime_state(&project, &state).unwrap_err().code,
            "RUNTIME_PRESENTATION"
        );

        state.presentation.background_asset_id = Some(String::new());
        assert_eq!(
            validate_runtime_state(&project, &state).unwrap_err().code,
            "RUNTIME_PRESENTATION"
        );

        state.presentation.background_asset_id = None;
        state.presentation.bgm_asset_id = Some("asset-missing".to_string());
        assert_eq!(
            validate_runtime_state(&project, &state).unwrap_err().code,
            "RUNTIME_PRESENTATION"
        );
    }

    fn project_with_runtime_portraits() -> Project {
        let mut project = Project::blank("Runtime Portraits");
        for (index, position_name) in ["left", "center", "right"].iter().enumerate() {
            let asset_id = format!("asset-{position_name}");
            let character_id = format!("character-{position_name}");
            project.assets.push(Asset {
                id: asset_id.clone(),
                asset_type: AssetType::Character,
                name: position_name.to_string(),
                relative_path: format!("assets/characters/{position_name}.png"),
                thumbnail_relative_path: None,
                media_type: Some("image/png".to_string()),
                width: None,
                height: None,
                duration_ms: None,
            });
            project.characters.push(Character {
                id: character_id,
                name: format!("Character {index}"),
                role: CharacterRole::Supporting,
                summary: String::new(),
                traits: Vec::new(),
                portraits: vec![CharacterPortrait {
                    expression: "smile".to_string(),
                    asset_id,
                }],
            });
        }
        project.story.start_scene_id = Some("scene-start".to_string());
        project.story.scenes.push(Scene {
            id: "scene-start".to_string(),
            title: "開始".to_string(),
            background_asset_id: None,
            bgm_asset_id: None,
            nodes: vec![StoryNode::End {
                id: "end".to_string(),
                ending_name: None,
            }],
        });
        project
    }

    fn runtime_state_with_portraits(portraits: Option<Vec<RuntimePortraitState>>) -> RuntimeState {
        RuntimeState {
            current_scene_id: "scene-start".to_string(),
            node_index: 0,
            variables: std::collections::HashMap::new(),
            history: Vec::new(),
            presentation: RuntimePresentationState {
                background_asset_id: None,
                bgm_asset_id: None,
                portraits,
                screen_fade: None,
            },
        }
    }

    #[test]
    fn validates_runtime_portrait_state_references_and_uniqueness() {
        let mut project = project_with_runtime_portraits();
        let left = RuntimePortraitState {
            character_id: "character-left".to_string(),
            expression: "smile".to_string(),
            position: PortraitPosition::Left,
        };
        let center = RuntimePortraitState {
            character_id: "character-center".to_string(),
            expression: "smile".to_string(),
            position: PortraitPosition::Center,
        };
        let state = runtime_state_with_portraits(Some(vec![left.clone(), center.clone()]));
        assert!(validate_runtime_state(&project, &state).is_ok());
        assert!(
            validate_runtime_state(&project, &runtime_state_with_portraits(Some(vec![]))).is_ok()
        );

        let duplicate_character = runtime_state_with_portraits(Some(vec![
            left.clone(),
            RuntimePortraitState {
                position: PortraitPosition::Center,
                ..left.clone()
            },
        ]));
        assert_eq!(
            validate_runtime_state(&project, &duplicate_character)
                .unwrap_err()
                .code,
            "RUNTIME_PRESENTATION"
        );

        let duplicate_position = runtime_state_with_portraits(Some(vec![
            left.clone(),
            RuntimePortraitState {
                position: PortraitPosition::Left,
                ..center.clone()
            },
        ]));
        assert_eq!(
            validate_runtime_state(&project, &duplicate_position)
                .unwrap_err()
                .code,
            "RUNTIME_PRESENTATION"
        );

        let too_many = runtime_state_with_portraits(Some(vec![
            left.clone(),
            center.clone(),
            RuntimePortraitState {
                character_id: "character-right".to_string(),
                expression: "smile".to_string(),
                position: PortraitPosition::Right,
            },
            left.clone(),
        ]));
        assert_eq!(
            validate_runtime_state(&project, &too_many)
                .unwrap_err()
                .code,
            "RUNTIME_PRESENTATION"
        );

        for expression in ["missing", " smile "] {
            let invalid_expression =
                runtime_state_with_portraits(Some(vec![RuntimePortraitState {
                    expression: expression.to_string(),
                    ..left.clone()
                }]));
            assert_eq!(
                validate_runtime_state(&project, &invalid_expression)
                    .unwrap_err()
                    .code,
                "RUNTIME_PRESENTATION"
            );
        }

        let missing_character = runtime_state_with_portraits(Some(vec![RuntimePortraitState {
            character_id: "character-missing".to_string(),
            ..left.clone()
        }]));
        assert_eq!(
            validate_runtime_state(&project, &missing_character)
                .unwrap_err()
                .code,
            "RUNTIME_PRESENTATION"
        );

        project.assets[0].asset_type = AssetType::Background;
        assert_eq!(
            validate_runtime_state(&project, &state).unwrap_err().code,
            "RUNTIME_PRESENTATION"
        );
    }

    #[test]
    fn preserves_missing_and_explicit_empty_runtime_portraits_in_v2_saves() {
        let parent = tempdir().unwrap();
        let created = create_project(CreateProjectRequest {
            parent_path: path_string(parent.path()),
            title: "Runtime Portrait Save".to_string(),
        })
        .unwrap();
        let mut project = project_with_runtime_portraits();
        project.id = created.project.id;
        save_project(SaveProjectRequest {
            root_path: created.root_path.clone(),
            project,
        })
        .unwrap();

        let legacy_mode = runtime_state_with_portraits(None);
        save_runtime_state(RuntimeSaveRequest {
            root_path: created.root_path.clone(),
            slot: "quick".to_string(),
            state: legacy_mode.clone(),
        })
        .unwrap();
        let quick_json: serde_json::Value = serde_json::from_slice(
            &fs::read(Path::new(&created.root_path).join(".runtime/saves/quick.json")).unwrap(),
        )
        .unwrap();
        assert!(quick_json["state"]["presentation"]
            .as_object()
            .unwrap()
            .get("portraits")
            .is_none());
        assert_eq!(
            load_runtime_state(RuntimeLoadRequest {
                root_path: created.root_path.clone(),
                slot: "quick".to_string(),
            })
            .unwrap(),
            legacy_mode
        );

        let explicit_empty = runtime_state_with_portraits(Some(Vec::new()));
        save_runtime_state(RuntimeSaveRequest {
            root_path: created.root_path.clone(),
            slot: "save-1".to_string(),
            state: explicit_empty.clone(),
        })
        .unwrap();
        let explicit_json: serde_json::Value = serde_json::from_slice(
            &fs::read(Path::new(&created.root_path).join(".runtime/saves/save-1.json")).unwrap(),
        )
        .unwrap();
        assert_eq!(
            explicit_json["state"]["presentation"]["portraits"],
            serde_json::json!([])
        );
        assert_eq!(
            load_runtime_state(RuntimeLoadRequest {
                root_path: created.root_path,
                slot: "save-1".to_string(),
            })
            .unwrap(),
            explicit_empty
        );
    }

    #[test]
    fn rejects_invalid_runtime_portrait_json_shapes() {
        assert!(
            serde_json::from_value::<RuntimePortraitState>(serde_json::json!({
                "characterId": "character-left",
                "expression": "smile",
                "position": "left",
                "extra": true
            }))
            .is_err()
        );
        assert!(
            serde_json::from_value::<RuntimePortraitState>(serde_json::json!({
                "characterId": "character-left",
                "expression": "smile"
            }))
            .is_err()
        );
        assert!(
            serde_json::from_value::<RuntimePortraitState>(serde_json::json!({
                "characterId": "character-left",
                "expression": "smile",
                "position": "foreground"
            }))
            .is_err()
        );
    }

    #[test]
    fn rejects_runtime_state_that_points_to_an_unprocessed_stage_node() {
        let mut project = Project::blank("Runtime Stage");
        project.story.start_scene_id = Some("scene-start".to_string());
        project.story.scenes.push(Scene {
            id: "scene-start".to_string(),
            title: "開始".to_string(),
            background_asset_id: None,
            bgm_asset_id: None,
            nodes: vec![
                StoryNode::Stage {
                    id: "stage-clear".to_string(),
                    action: crate::domain::StageAction::BackgroundSet { asset_id: None },
                },
                StoryNode::End {
                    id: "end".to_string(),
                    ending_name: None,
                },
            ],
        });
        let mut state = RuntimeState {
            current_scene_id: "scene-start".to_string(),
            node_index: 0,
            variables: std::collections::HashMap::new(),
            history: Vec::new(),
            presentation: RuntimePresentationState::default(),
        };

        assert_eq!(
            validate_runtime_state(&project, &state).unwrap_err().code,
            "RUNTIME_STAGE_PENDING"
        );

        state.node_index = 1;
        assert!(validate_runtime_state(&project, &state).is_ok());
        state.node_index = 2;
        assert!(validate_runtime_state(&project, &state).is_ok());
    }

    #[test]
    fn saves_loads_and_clears_chat_history() {
        let parent = tempdir().unwrap();
        let created = create_project(CreateProjectRequest {
            parent_path: path_string(parent.path()),
            title: "Chat History Test".to_string(),
        })
        .unwrap();
        let request = ChatHistoryRequest {
            root_path: created.root_path.clone(),
            project_id: created.project.id.clone(),
        };
        let messages = vec![
            ChatMessage {
                id: "message-1".to_string(),
                role: ChatRole::Assistant,
                content: "どんな主人公にしますか？".to_string(),
                created_at: "2026-01-01T00:00:00Z".to_string(),
                command_label: None,
            },
            ChatMessage {
                id: "message-2".to_string(),
                role: ChatRole::User,
                content: "内気な高校生です。".to_string(),
                created_at: "2026-01-01T00:01:00Z".to_string(),
                command_label: Some("回答".to_string()),
            },
        ];

        fs::remove_dir_all(Path::new(&request.root_path).join(".studio")).unwrap();
        assert!(load_chat_history(request.clone()).unwrap().is_empty());
        save_chat_history(SaveChatHistoryRequest {
            root_path: request.root_path.clone(),
            project_id: request.project_id.clone(),
            messages: messages.clone(),
        })
        .unwrap();
        assert_eq!(load_chat_history(request.clone()).unwrap(), messages);
        assert!(Path::new(&request.root_path)
            .join(CHAT_HISTORY_RELATIVE_PATH)
            .is_file());

        clear_chat_history(request.clone()).unwrap();
        assert!(load_chat_history(request).unwrap().is_empty());
    }

    #[test]
    fn rejects_chat_history_for_another_project_and_invalid_messages() {
        let parent = tempdir().unwrap();
        let created = create_project(CreateProjectRequest {
            parent_path: path_string(parent.path()),
            title: "Chat Validation Test".to_string(),
        })
        .unwrap();
        let mismatch = load_chat_history(ChatHistoryRequest {
            root_path: created.root_path.clone(),
            project_id: "another-project".to_string(),
        })
        .unwrap_err();
        assert_eq!(mismatch.code, "CHAT_PROJECT_MISMATCH");

        let root_path = created.root_path;
        let project_id = created.project.id;
        let invalid = save_chat_history(SaveChatHistoryRequest {
            root_path: root_path.clone(),
            project_id: project_id.clone(),
            messages: vec![ChatMessage {
                id: "message-empty".to_string(),
                role: ChatRole::User,
                content: " ".to_string(),
                created_at: "2026-01-01T00:00:00Z".to_string(),
                command_label: None,
            }],
        })
        .unwrap_err();
        assert_eq!(invalid.code, "CHAT_HISTORY_MESSAGE");

        let duplicate = ChatMessage {
            id: "message-duplicate".to_string(),
            role: ChatRole::User,
            content: "同じIDです。".to_string(),
            created_at: "2026-01-01T00:00:00Z".to_string(),
            command_label: None,
        };
        let duplicate_error = save_chat_history(SaveChatHistoryRequest {
            root_path: root_path.clone(),
            project_id: project_id.clone(),
            messages: vec![duplicate.clone(), duplicate],
        })
        .unwrap_err();
        assert_eq!(duplicate_error.code, "CHAT_HISTORY_MESSAGE");

        let too_many = (0..=MAX_CHAT_MESSAGES)
            .map(|index| ChatMessage {
                id: format!("message-{index}"),
                role: ChatRole::Assistant,
                content: "上限テスト".to_string(),
                created_at: "2026-01-01T00:00:00Z".to_string(),
                command_label: None,
            })
            .collect();
        let count_error = save_chat_history(SaveChatHistoryRequest {
            root_path: root_path.clone(),
            project_id: project_id.clone(),
            messages: too_many,
        })
        .unwrap_err();
        assert_eq!(count_error.code, "CHAT_HISTORY_LIMIT");

        let oversized = (0..MAX_CHAT_MESSAGES)
            .map(|index| ChatMessage {
                id: format!("large-message-{index}"),
                role: ChatRole::User,
                content: "あ".repeat(MAX_CHAT_MESSAGE_CHARS),
                created_at: "2026-01-01T00:00:00Z".to_string(),
                command_label: None,
            })
            .collect();
        let size_error = save_chat_history(SaveChatHistoryRequest {
            root_path,
            project_id,
            messages: oversized,
        })
        .unwrap_err();
        assert_eq!(size_error.code, "CHAT_HISTORY_TOO_LARGE");
    }

    #[test]
    fn saves_and_loads_story_bible() {
        let parent = tempdir().unwrap();
        let created = create_project(CreateProjectRequest {
            parent_path: path_string(parent.path()),
            title: "Story Bible Test".to_string(),
        })
        .unwrap();
        let request = StoryBibleRequest {
            root_path: created.root_path.clone(),
            project_id: created.project.id.clone(),
        };

        fs::remove_dir_all(Path::new(&request.root_path).join(".studio")).unwrap();
        let empty = load_story_bible(request.clone()).unwrap();
        assert_eq!(empty.project_id, request.project_id);
        assert!(empty.entries.is_empty());

        let mut bible = empty;
        bible.entries.push(StoryBibleEntry {
            id: "location-library".to_string(),
            category: StoryBibleEntryCategory::Location,
            name: "旧図書館".to_string(),
            summary: "放課後の重要な舞台".to_string(),
            details: "北棟の端にある使われていない図書館。".to_string(),
            tags: vec!["学園".to_string(), "秘密".to_string()],
            parent_entry_id: None,
        });
        let saved = save_story_bible(SaveStoryBibleRequest {
            root_path: request.root_path.clone(),
            project_id: request.project_id.clone(),
            bible,
        })
        .unwrap();
        assert_eq!(saved.entries[0].name, "旧図書館");
        assert_eq!(load_story_bible(request.clone()).unwrap(), saved);
        assert!(Path::new(&request.root_path)
            .join(STORY_BIBLE_RELATIVE_PATH)
            .is_file());
    }

    #[test]
    fn rejects_story_bible_project_mismatch_and_invalid_references() {
        let parent = tempdir().unwrap();
        let created = create_project(CreateProjectRequest {
            parent_path: path_string(parent.path()),
            title: "Story Bible Validation Test".to_string(),
        })
        .unwrap();
        let mismatch = load_story_bible(StoryBibleRequest {
            root_path: created.root_path.clone(),
            project_id: "another-project".to_string(),
        })
        .unwrap_err();
        assert_eq!(mismatch.code, "STORY_BIBLE_PROJECT_MISMATCH");

        let project_id = created.project.id;
        let mut bible = empty_story_bible(project_id.clone());
        bible.entries.push(StoryBibleEntry {
            id: "location-room".to_string(),
            category: StoryBibleEntryCategory::Location,
            name: "部屋".to_string(),
            summary: String::new(),
            details: String::new(),
            tags: Vec::new(),
            parent_entry_id: Some("missing-location".to_string()),
        });
        let invalid = save_story_bible(SaveStoryBibleRequest {
            root_path: created.root_path,
            project_id,
            bible,
        })
        .unwrap_err();
        assert_eq!(invalid.code, "STORY_BIBLE_REFERENCE");
    }

    #[test]
    fn rejects_runtime_save_from_another_project() {
        let parent = tempdir().unwrap();
        let first = create_project(CreateProjectRequest {
            parent_path: path_string(parent.path()),
            title: "Runtime Source".to_string(),
        })
        .unwrap();
        let second = create_project(CreateProjectRequest {
            parent_path: path_string(parent.path()),
            title: "Runtime Target".to_string(),
        })
        .unwrap();

        for session in [&first, &second] {
            let mut project = session.project.clone();
            project.story.start_scene_id = Some("scene-start".to_string());
            project.story.scenes.push(crate::domain::Scene {
                id: "scene-start".to_string(),
                title: "開始".to_string(),
                background_asset_id: None,
                bgm_asset_id: None,
                nodes: vec![StoryNode::End {
                    id: "end".to_string(),
                    ending_name: None,
                }],
            });
            save_project(SaveProjectRequest {
                root_path: session.root_path.clone(),
                project,
            })
            .unwrap();
        }

        save_runtime_state(RuntimeSaveRequest {
            root_path: first.root_path.clone(),
            slot: "quick".to_string(),
            state: RuntimeState {
                current_scene_id: "scene-start".to_string(),
                node_index: 0,
                variables: std::collections::HashMap::new(),
                history: Vec::new(),
                presentation: RuntimePresentationState::default(),
            },
        })
        .unwrap();
        fs::copy(
            Path::new(&first.root_path).join(".runtime/saves/quick.json"),
            Path::new(&second.root_path).join(".runtime/saves/quick.json"),
        )
        .unwrap();

        let error = load_runtime_state(RuntimeLoadRequest {
            root_path: second.root_path,
            slot: "quick".to_string(),
        })
        .unwrap_err();

        assert_eq!(error.code, "RUNTIME_PROJECT_MISMATCH");
    }

    #[test]
    fn rejects_unsafe_runtime_slot() {
        assert!(validate_runtime_slot("../quick").is_err());
        assert!(validate_runtime_slot("quick").is_ok());
    }
}
