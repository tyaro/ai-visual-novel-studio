use crate::{
    domain::{is_safe_relative_path, Project},
    error::{CommandError, CommandResult},
    storage,
};
use chrono::Utc;
use serde::{Deserialize, Serialize};
use std::{
    fs,
    path::{Path, PathBuf},
};
use uuid::Uuid;

const BUILD_FORMAT_VERSION: u32 = 1;
const PROJECT_FILE_NAME: &str = "project.json";
const GAME_DIRECTORY_NAME: &str = "game";
const MAX_OUTPUT_SUFFIX: u32 = 999;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BuildWindowsGameRequest {
    pub root_path: String,
    pub output_parent: String,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BuildReceipt {
    pub output_path: String,
    pub built_at: String,
    pub asset_count: usize,
    pub scene_count: usize,
    pub executable_bytes: u64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct BuildManifest<'a> {
    format_version: u32,
    runtime_version: &'static str,
    project_id: &'a str,
    title: &'a str,
    built_at: &'a str,
    asset_count: usize,
    scene_count: usize,
}

pub fn build_windows_game(request: BuildWindowsGameRequest) -> CommandResult<BuildReceipt> {
    let executable = std::env::current_exe()
        .map_err(|error| CommandError::io("実行中のゲームランタイムを取得できません", error))?;
    build_windows_game_with_executable(request, &executable)
}

fn build_windows_game_with_executable(
    request: BuildWindowsGameRequest,
    executable: &Path,
) -> CommandResult<BuildReceipt> {
    let project_root = storage::project_root_from_input(Path::new(&request.root_path))?;
    let project = storage::read_project_file(&project_root.join(PROJECT_FILE_NAME))?;
    let output_parent = storage::canonical_directory(Path::new(&request.output_parent))?;
    let executable = executable
        .canonicalize()
        .map_err(|error| CommandError::io("ゲームランタイムを開けません", error))?;
    if !executable.is_file() {
        return Err(CommandError::new(
            "RUNTIME_NOT_FILE",
            "ゲームランタイムの実行ファイルが見つかりません。",
        ));
    }

    let final_path = unique_output_path(&output_parent, &project.title)?;
    let staging_path = output_parent.join(format!(".aivns-build-{}", Uuid::new_v4()));
    fs::create_dir(&staging_path)
        .map_err(|error| CommandError::io("ビルド一時フォルダを作成できません", error))?;

    let result = build_staging_package(
        &project_root,
        &project,
        &executable,
        &staging_path,
        &final_path,
    );
    if result.is_err() {
        let _ = fs::remove_dir_all(&staging_path);
    }
    result
}

fn build_staging_package(
    project_root: &Path,
    project: &Project,
    executable: &Path,
    staging_path: &Path,
    final_path: &Path,
) -> CommandResult<BuildReceipt> {
    let game_root = staging_path.join(GAME_DIRECTORY_NAME);
    fs::create_dir(&game_root)
        .map_err(|error| CommandError::io("ゲームデータフォルダを作成できません", error))?;

    for asset in &project.assets {
        if !is_safe_relative_path(&asset.relative_path)
            || !asset.relative_path.starts_with("assets/")
        {
            return Err(CommandError::new(
                "BUILD_ASSET_PATH",
                format!(
                    "アセット「{}」のパスはassetsフォルダ内である必要があります。",
                    asset.name
                ),
            ));
        }
        let source = project_root.join(&asset.relative_path);
        let canonical_source = source.canonicalize().map_err(|error| {
            CommandError::io(&format!("アセット「{}」を開けません", asset.name), error)
        })?;
        if !canonical_source.starts_with(project_root) || !canonical_source.is_file() {
            return Err(CommandError::new(
                "BUILD_ASSET_OUTSIDE_PROJECT",
                format!(
                    "アセット「{}」がProjectフォルダ外を参照しています。",
                    asset.name
                ),
            ));
        }
        let target = game_root.join(&asset.relative_path);
        let parent = target.parent().ok_or_else(|| {
            CommandError::new("BUILD_ASSET_PATH", "アセットの出力先を取得できません。")
        })?;
        fs::create_dir_all(parent)
            .map_err(|error| CommandError::io("アセット出力先を作成できません", error))?;
        fs::copy(&canonical_source, &target)
            .map_err(|error| CommandError::io("アセットを収集できません", error))?;
    }

    let mut packaged_project = project.clone();
    for asset in &mut packaged_project.assets {
        asset.thumbnail_relative_path = None;
    }
    write_json(&game_root.join(PROJECT_FILE_NAME), &packaged_project)?;

    let game_executable = staging_path.join("Game.exe");
    let executable_bytes = fs::copy(executable, &game_executable)
        .map_err(|error| CommandError::io("Game.exeを生成できません", error))?;

    let built_at = Utc::now().to_rfc3339();
    let manifest = BuildManifest {
        format_version: BUILD_FORMAT_VERSION,
        runtime_version: env!("CARGO_PKG_VERSION"),
        project_id: &project.id,
        title: &project.title,
        built_at: &built_at,
        asset_count: project.assets.len(),
        scene_count: project.story.scenes.len(),
    };
    write_json(&staging_path.join("build-manifest.json"), &manifest)?;
    fs::write(staging_path.join("README.txt"), readme(project))
        .map_err(|error| CommandError::io("配布用READMEを書き込めません", error))?;

    fs::rename(staging_path, final_path)
        .map_err(|error| CommandError::io("作品フォルダを確定できません", error))?;

    Ok(BuildReceipt {
        output_path: path_string(final_path),
        built_at,
        asset_count: project.assets.len(),
        scene_count: project.story.scenes.len(),
        executable_bytes,
    })
}

fn write_json(path: &Path, value: &impl Serialize) -> CommandResult<()> {
    let mut bytes = serde_json::to_vec_pretty(value).map_err(|error| {
        CommandError::new("BUILD_JSON", format!("ビルド情報を生成できません: {error}"))
    })?;
    bytes.push(b'\n');
    storage::atomic_write_bytes(path, &bytes)
}

fn unique_output_path(parent: &Path, title: &str) -> CommandResult<PathBuf> {
    let base = format!("{}-Windows", safe_output_name(title));
    let direct = parent.join(&base);
    if !direct.exists() {
        return Ok(direct);
    }
    for suffix in 2..=MAX_OUTPUT_SUFFIX {
        let candidate = parent.join(format!("{base}-{suffix}"));
        if !candidate.exists() {
            return Ok(candidate);
        }
    }
    Err(CommandError::new(
        "BUILD_OUTPUT_EXHAUSTED",
        "同名の作品フォルダが多すぎます。別の出力先を選んでください。",
    ))
}

fn safe_output_name(title: &str) -> String {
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
        "Visual-Novel".to_string()
    } else {
        result
    }
}

fn readme(project: &Project) -> String {
    format!(
        "{}\r\n\r\nGame.exeをダブルクリックして起動してください。\r\n\
         Windows 10/11とMicrosoft Edge WebView2 Runtimeが必要です。\r\n\r\n\
         作品データを正常に読み込むため、Game.exeとgameフォルダは同じ場所に置いてください。\r\n",
        project.title
    )
}

fn path_string(path: &Path) -> String {
    path.to_string_lossy().into_owned()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::{Asset, AssetType};
    use tempfile::tempdir;

    fn prepare_project() -> (tempfile::TempDir, PathBuf, Project) {
        let directory = tempdir().unwrap();
        let root = directory.path().join("source");
        fs::create_dir_all(root.join("assets/backgrounds")).unwrap();
        fs::write(root.join("assets/backgrounds/sunset.png"), b"fake-png").unwrap();
        let mut project = Project::blank("春風 / Memories");
        project.assets.push(Asset {
            id: "asset-background".to_string(),
            asset_type: AssetType::Background,
            name: "夕焼け".to_string(),
            relative_path: "assets/backgrounds/sunset.png".to_string(),
            thumbnail_relative_path: Some("assets/.thumbnails/asset.png".to_string()),
            media_type: Some("image/png".to_string()),
            width: Some(1280),
            height: Some(720),
            duration_ms: None,
        });
        fs::write(
            root.join(PROJECT_FILE_NAME),
            format!("{}\n", serde_json::to_string_pretty(&project).unwrap()),
        )
        .unwrap();
        (directory, root, project)
    }

    #[test]
    fn builds_portable_game_package_without_editor_thumbnail() {
        let (directory, root, project) = prepare_project();
        let output = directory.path().join("output");
        fs::create_dir(&output).unwrap();
        let runtime = directory.path().join("runtime.exe");
        fs::write(&runtime, b"runtime").unwrap();

        let receipt = build_windows_game_with_executable(
            BuildWindowsGameRequest {
                root_path: path_string(&root),
                output_parent: path_string(&output),
            },
            &runtime,
        )
        .unwrap();

        let package = PathBuf::from(&receipt.output_path);
        assert!(package.join("Game.exe").is_file());
        assert!(package.join("build-manifest.json").is_file());
        assert_eq!(
            fs::read(package.join("game/assets/backgrounds/sunset.png")).unwrap(),
            b"fake-png"
        );
        let packaged: Project =
            serde_json::from_slice(&fs::read(package.join("game/project.json")).unwrap()).unwrap();
        assert_eq!(packaged.id, project.id);
        assert_eq!(packaged.assets[0].thumbnail_relative_path, None);
        assert_eq!(receipt.asset_count, 1);
        assert_eq!(receipt.executable_bytes, 7);
    }

    #[test]
    fn collects_se_assets_into_the_portable_game_package() {
        let (directory, root, mut project) = prepare_project();
        fs::create_dir_all(root.join("assets/se")).unwrap();
        fs::write(root.join("assets/se/chime.ogg"), b"fake-ogg").unwrap();
        project.assets.push(Asset {
            id: "asset-se".to_string(),
            asset_type: AssetType::Se,
            name: "チャイム".to_string(),
            relative_path: "assets/se/chime.ogg".to_string(),
            thumbnail_relative_path: None,
            media_type: Some("audio/ogg".to_string()),
            width: None,
            height: None,
            duration_ms: Some(500),
        });
        fs::write(
            root.join(PROJECT_FILE_NAME),
            format!("{}\n", serde_json::to_string_pretty(&project).unwrap()),
        )
        .unwrap();
        let output = directory.path().join("output");
        fs::create_dir(&output).unwrap();
        let runtime = directory.path().join("runtime.exe");
        fs::write(&runtime, b"runtime").unwrap();

        let receipt = build_windows_game_with_executable(
            BuildWindowsGameRequest {
                root_path: path_string(&root),
                output_parent: path_string(&output),
            },
            &runtime,
        )
        .unwrap();

        let package = PathBuf::from(&receipt.output_path);
        assert_eq!(
            fs::read(package.join("game/assets/se/chime.ogg")).unwrap(),
            b"fake-ogg"
        );
        assert_eq!(receipt.asset_count, 2);
    }

    #[test]
    fn uses_a_new_directory_instead_of_overwriting_a_previous_build() {
        let (directory, root, _) = prepare_project();
        let output = directory.path().join("output");
        fs::create_dir(&output).unwrap();
        let runtime = directory.path().join("runtime.exe");
        fs::write(&runtime, b"runtime").unwrap();
        let request = || BuildWindowsGameRequest {
            root_path: path_string(&root),
            output_parent: path_string(&output),
        };

        let first = build_windows_game_with_executable(request(), &runtime).unwrap();
        let second = build_windows_game_with_executable(request(), &runtime).unwrap();

        assert_ne!(first.output_path, second.output_path);
        assert!(Path::new(&first.output_path).is_dir());
        assert!(Path::new(&second.output_path).is_dir());
    }

    #[test]
    fn removes_staging_directory_when_an_asset_is_missing() {
        let (directory, root, _) = prepare_project();
        fs::remove_file(root.join("assets/backgrounds/sunset.png")).unwrap();
        let output = directory.path().join("output");
        fs::create_dir(&output).unwrap();
        let runtime = directory.path().join("runtime.exe");
        fs::write(&runtime, b"runtime").unwrap();

        let error = build_windows_game_with_executable(
            BuildWindowsGameRequest {
                root_path: path_string(&root),
                output_parent: path_string(&output),
            },
            &runtime,
        )
        .unwrap_err();

        assert_eq!(error.code, "IO_ERROR");
        assert_eq!(fs::read_dir(output).unwrap().count(), 0);
    }
}
