mod ai;
mod builder;
pub mod domain;
mod error;
mod player_settings;
mod runtime;
mod storage;

use ai::{AiProposal, GenerateAiProposalRequest};
use builder::{BuildReceipt, BuildWindowsGameRequest};
use domain::Project;
use error::{CommandError, CommandResult};
use player_settings::{PlayerSettings, ReadProgressRequest};
use runtime::{
    GameProgressListRequest, GameProgressLoadRequest, GameProgressReceipt, GameProgressRequest,
    LaunchContext,
};
use storage::{
    AutosaveReceipt, ChatHistoryRequest, ChatMessage, CreateProjectRequest, ImportAssetRequest,
    ImportedAsset, ProjectSession, RuntimeLoadRequest, RuntimeSaveReceipt, RuntimeSaveRequest,
    RuntimeSaveSummary, SaveChatHistoryRequest, SaveProjectRequest, SaveStoryBibleRequest,
    StoryBibleRequest, StudioStoryBible,
};

async fn run_blocking<T, F>(operation: F) -> CommandResult<T>
where
    T: Send + 'static,
    F: FnOnce() -> CommandResult<T> + Send + 'static,
{
    tauri::async_runtime::spawn_blocking(operation)
        .await
        .map_err(|error| {
            CommandError::new(
                "TASK_FAILED",
                format!("バックグラウンド処理に失敗しました: {error}"),
            )
        })?
}

#[tauri::command]
async fn create_project(request: CreateProjectRequest) -> CommandResult<ProjectSession> {
    run_blocking(move || storage::create_project(request)).await
}

#[tauri::command]
async fn open_project(path: String) -> CommandResult<ProjectSession> {
    run_blocking(move || storage::open_project(path)).await
}

#[tauri::command]
async fn save_project(request: SaveProjectRequest) -> CommandResult<ProjectSession> {
    run_blocking(move || storage::save_project(request)).await
}

#[tauri::command]
async fn autosave_project(request: SaveProjectRequest) -> CommandResult<AutosaveReceipt> {
    run_blocking(move || storage::autosave_project(request)).await
}

#[tauri::command]
async fn recover_project(root_path: String) -> CommandResult<Project> {
    run_blocking(move || storage::recover_project(root_path)).await
}

#[tauri::command]
async fn discard_recovery(root_path: String) -> CommandResult<()> {
    run_blocking(move || storage::discard_recovery(root_path)).await
}

#[tauri::command]
async fn import_asset(request: ImportAssetRequest) -> CommandResult<ImportedAsset> {
    run_blocking(move || storage::import_asset(request)).await
}

#[tauri::command]
async fn load_asset_thumbnail(root_path: String, relative_path: String) -> CommandResult<String> {
    run_blocking(move || storage::load_asset_thumbnail(root_path, relative_path)).await
}

#[tauri::command]
async fn load_project_asset(root_path: String, relative_path: String) -> CommandResult<String> {
    run_blocking(move || storage::load_project_asset(root_path, relative_path)).await
}

#[tauri::command]
async fn save_runtime_state(request: RuntimeSaveRequest) -> CommandResult<RuntimeSaveReceipt> {
    run_blocking(move || storage::save_runtime_state(request)).await
}

#[tauri::command]
async fn load_runtime_state(request: RuntimeLoadRequest) -> CommandResult<domain::RuntimeState> {
    run_blocking(move || storage::load_runtime_state(request)).await
}

#[tauri::command]
async fn list_runtime_saves(root_path: String) -> CommandResult<Vec<RuntimeSaveSummary>> {
    run_blocking(move || storage::list_runtime_saves(root_path)).await
}

#[tauri::command]
async fn delete_runtime_state(request: RuntimeLoadRequest) -> CommandResult<()> {
    run_blocking(move || storage::delete_runtime_state(request)).await
}

#[tauri::command]
async fn load_chat_history(request: ChatHistoryRequest) -> CommandResult<Vec<ChatMessage>> {
    run_blocking(move || storage::load_chat_history(request)).await
}

#[tauri::command]
async fn save_chat_history(request: SaveChatHistoryRequest) -> CommandResult<()> {
    run_blocking(move || storage::save_chat_history(request)).await
}

#[tauri::command]
async fn clear_chat_history(request: ChatHistoryRequest) -> CommandResult<()> {
    run_blocking(move || storage::clear_chat_history(request)).await
}

#[tauri::command]
async fn load_story_bible(request: StoryBibleRequest) -> CommandResult<StudioStoryBible> {
    run_blocking(move || storage::load_story_bible(request)).await
}

#[tauri::command]
async fn save_story_bible(request: SaveStoryBibleRequest) -> CommandResult<StudioStoryBible> {
    run_blocking(move || storage::save_story_bible(request)).await
}

#[tauri::command]
async fn build_windows_game(request: BuildWindowsGameRequest) -> CommandResult<BuildReceipt> {
    run_blocking(move || builder::build_windows_game(request)).await
}

#[tauri::command]
async fn get_launch_context() -> CommandResult<LaunchContext> {
    run_blocking(runtime::get_launch_context).await
}

#[tauri::command]
async fn load_game_asset(relative_path: String) -> CommandResult<String> {
    run_blocking(move || runtime::load_game_asset(relative_path)).await
}

#[tauri::command]
async fn save_game_progress(
    app: tauri::AppHandle,
    request: GameProgressRequest,
) -> CommandResult<GameProgressReceipt> {
    run_blocking(move || runtime::save_game_progress(&app, request)).await
}

#[tauri::command]
async fn load_game_progress(
    app: tauri::AppHandle,
    request: GameProgressLoadRequest,
) -> CommandResult<domain::RuntimeState> {
    run_blocking(move || runtime::load_game_progress(&app, request)).await
}

#[tauri::command]
async fn list_game_progress(
    app: tauri::AppHandle,
    request: GameProgressListRequest,
) -> CommandResult<Vec<RuntimeSaveSummary>> {
    run_blocking(move || runtime::list_game_progress(&app, request)).await
}

#[tauri::command]
async fn delete_game_progress(
    app: tauri::AppHandle,
    request: GameProgressLoadRequest,
) -> CommandResult<()> {
    run_blocking(move || runtime::delete_game_progress(&app, request)).await
}

#[tauri::command]
async fn load_player_settings(app: tauri::AppHandle) -> CommandResult<PlayerSettings> {
    run_blocking(move || player_settings::load_player_settings(&app)).await
}

#[tauri::command]
async fn save_player_settings(
    app: tauri::AppHandle,
    settings: PlayerSettings,
) -> CommandResult<PlayerSettings> {
    run_blocking(move || player_settings::save_player_settings(&app, settings)).await
}

#[tauri::command]
async fn load_read_progress(
    app: tauri::AppHandle,
    project_id: String,
) -> CommandResult<Vec<String>> {
    run_blocking(move || player_settings::load_read_progress(&app, project_id)).await
}

#[tauri::command]
async fn save_read_progress(
    app: tauri::AppHandle,
    request: ReadProgressRequest,
) -> CommandResult<Vec<String>> {
    run_blocking(move || player_settings::save_read_progress(&app, request)).await
}

#[tauri::command]
async fn set_runtime_fullscreen(app: tauri::AppHandle, enabled: bool) -> CommandResult<()> {
    player_settings::set_runtime_fullscreen(&app, enabled)
}

#[tauri::command]
async fn generate_ai_proposal(request: GenerateAiProposalRequest) -> CommandResult<AiProposal> {
    ai::generate_ai_proposal(request).await
}

#[tauri::command]
async fn set_ai_credential(api_key: String) -> CommandResult<()> {
    run_blocking(move || ai::set_openai_credential(api_key)).await
}

#[tauri::command]
async fn has_ai_credential() -> CommandResult<bool> {
    run_blocking(ai::has_openai_credential).await
}

#[tauri::command]
async fn delete_ai_credential() -> CommandResult<()> {
    run_blocking(ai::delete_openai_credential).await
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            runtime::configure_main_window(app)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            create_project,
            open_project,
            save_project,
            autosave_project,
            recover_project,
            discard_recovery,
            import_asset,
            load_asset_thumbnail,
            load_project_asset,
            save_runtime_state,
            load_runtime_state,
            list_runtime_saves,
            delete_runtime_state,
            load_chat_history,
            save_chat_history,
            clear_chat_history,
            load_story_bible,
            save_story_bible,
            build_windows_game,
            get_launch_context,
            load_game_asset,
            save_game_progress,
            load_game_progress,
            list_game_progress,
            delete_game_progress,
            load_player_settings,
            save_player_settings,
            load_read_progress,
            save_read_progress,
            set_runtime_fullscreen,
            generate_ai_proposal,
            set_ai_credential,
            has_ai_credential,
            delete_ai_credential
        ])
        .run(tauri::generate_context!())
        .expect("failed to run AI Visual Novel Studio");
}
