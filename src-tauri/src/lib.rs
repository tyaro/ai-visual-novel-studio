mod ai;
pub mod domain;
mod error;
mod storage;

use ai::{AiProposal, GenerateAiProposalRequest};
use domain::Project;
use error::{CommandError, CommandResult};
use storage::{
    AutosaveReceipt, CreateProjectRequest, ImportAssetRequest, ImportedAsset, ProjectSession,
    RuntimeLoadRequest, RuntimeSaveReceipt, RuntimeSaveRequest, SaveProjectRequest,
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
async fn save_runtime_state(request: RuntimeSaveRequest) -> CommandResult<RuntimeSaveReceipt> {
    run_blocking(move || storage::save_runtime_state(request)).await
}

#[tauri::command]
async fn load_runtime_state(request: RuntimeLoadRequest) -> CommandResult<domain::RuntimeState> {
    run_blocking(move || storage::load_runtime_state(request)).await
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
        .invoke_handler(tauri::generate_handler![
            create_project,
            open_project,
            save_project,
            autosave_project,
            recover_project,
            discard_recovery,
            import_asset,
            load_asset_thumbnail,
            save_runtime_state,
            load_runtime_state,
            generate_ai_proposal,
            set_ai_credential,
            has_ai_credential,
            delete_ai_credential
        ])
        .run(tauri::generate_context!())
        .expect("failed to run AI Visual Novel Studio");
}
