use ai_visual_novel_studio_lib::domain::project_json_schema;
use std::{env, fs, path::PathBuf};

fn main() {
    let output = env::args_os()
        .nth(1)
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("../schemas/project-v2.schema.json"));
    let schema = project_json_schema();
    let mut json =
        serde_json::to_string_pretty(&schema).expect("failed to serialize Project schema");
    json.push('\n');
    if let Some(parent) = output.parent() {
        fs::create_dir_all(parent).expect("failed to create schema directory");
    }
    fs::write(&output, json).expect("failed to write Project schema");
    println!("generated {}", output.display());
}
