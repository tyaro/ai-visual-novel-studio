use chrono::Utc;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use std::{collections::HashSet, path::Component, path::Path};
use uuid::Uuid;

pub const PROJECT_SCHEMA_VERSION: u32 = 2;

pub fn project_json_schema() -> serde_json::Value {
    let mut schema = serde_json::to_value(schemars::schema_for!(Project))
        .expect("Project schema must serialize to JSON");
    if let Some(version) = schema.pointer_mut("/properties/schemaVersion") {
        *version = serde_json::json!({
            "type": "integer",
            "const": PROJECT_SCHEMA_VERSION
        });
    }
    schema
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct Project {
    pub schema_version: u32,
    pub id: String,
    pub title: String,
    pub description: String,
    pub created_at: String,
    pub updated_at: String,
    pub characters: Vec<Character>,
    pub assets: Vec<Asset>,
    pub story: Story,
    pub variables: Vec<VariableDefinition>,
    pub settings: ProjectSettings,
}

impl Project {
    pub fn blank(title: impl Into<String>) -> Self {
        let title = title.into();
        let now = Utc::now().to_rfc3339();
        Self {
            schema_version: PROJECT_SCHEMA_VERSION,
            id: format!("project-{}", Uuid::new_v4()),
            description: String::new(),
            created_at: now.clone(),
            updated_at: now,
            characters: Vec::new(),
            assets: Vec::new(),
            story: Story {
                start_scene_id: None,
                scenes: Vec::new(),
            },
            variables: Vec::new(),
            settings: ProjectSettings {
                locale: "ja-JP".to_string(),
                game_width: 1280,
                game_height: 720,
                text_speed: 32.0,
                window_title: title.clone(),
            },
            title,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct Character {
    pub id: String,
    pub name: String,
    pub role: CharacterRole,
    pub summary: String,
    pub traits: Vec<String>,
    pub portraits: Vec<CharacterPortrait>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub enum CharacterRole {
    Protagonist,
    Heroine,
    Hero,
    Supporting,
    Narrator,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct CharacterPortrait {
    pub expression: String,
    pub asset_id: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub enum AssetType {
    Background,
    Character,
    Bgm,
    Se,
    Voice,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct Asset {
    pub id: String,
    #[serde(rename = "type")]
    pub asset_type: AssetType,
    pub name: String,
    pub relative_path: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub thumbnail_relative_path: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub media_type: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub width: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub height: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub duration_ms: Option<u64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct Story {
    pub start_scene_id: Option<String>,
    pub scenes: Vec<Scene>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct Scene {
    pub id: String,
    pub title: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub background_asset_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bgm_asset_id: Option<String>,
    pub nodes: Vec<StoryNode>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(
    tag = "type",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum StoryNode {
    Dialogue {
        id: String,
        character_id: String,
        text: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        expression: Option<String>,
        #[serde(skip_serializing_if = "Option::is_none")]
        voice_asset_id: Option<String>,
    },
    Narration {
        id: String,
        text: String,
    },
    Choice {
        id: String,
        choices: Vec<Choice>,
    },
    Command {
        id: String,
        effects: Vec<VariableEffect>,
    },
    Stage {
        id: String,
        action: StageAction,
    },
    Jump {
        id: String,
        target_scene_id: String,
    },
    Branch {
        id: String,
        condition: ConditionExpression,
        true_scene_id: String,
        false_scene_id: String,
    },
    End {
        id: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        ending_name: Option<String>,
    },
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(tag = "type", rename_all_fields = "camelCase", deny_unknown_fields)]
pub enum StageAction {
    #[serde(rename = "background.set")]
    BackgroundSet {
        #[schemars(required, schema_with = "nullable_string_schema")]
        #[serde(deserialize_with = "deserialize_required_nullable")]
        asset_id: Option<String>,
    },
    #[serde(rename = "bgm.play")]
    BgmPlay { asset_id: String },
    #[serde(rename = "bgm.stop")]
    BgmStop {},
    #[serde(rename = "se.play")]
    SePlay { asset_id: String },
    #[serde(rename = "portrait.show")]
    PortraitShow {
        #[schemars(length(min = 1), regex(pattern = r"\S"))]
        character_id: String,
        #[schemars(length(min = 1), regex(pattern = r"\S"))]
        expression: String,
        position: PortraitPosition,
    },
    #[serde(rename = "portrait.hide")]
    PortraitHide {
        #[schemars(length(min = 1), regex(pattern = r"\S"))]
        character_id: String,
    },
    #[serde(rename = "portrait.move")]
    PortraitMove {
        #[schemars(length(min = 1), regex(pattern = r"\S"))]
        character_id: String,
        position: PortraitPosition,
    },
    #[serde(rename = "portrait.expression")]
    PortraitExpression {
        #[schemars(length(min = 1), regex(pattern = r"\S"))]
        character_id: String,
        #[schemars(length(min = 1), regex(pattern = r"\S"))]
        expression: String,
    },
    #[serde(rename = "fade.out")]
    FadeOut {
        #[schemars(range(min = 0, max = 10_000))]
        duration_ms: u32,
    },
    #[serde(rename = "fade.in")]
    FadeIn {
        #[schemars(range(min = 0, max = 10_000))]
        duration_ms: u32,
    },
    #[serde(rename = "wait")]
    Wait {
        #[schemars(range(min = 0, max = 60_000))]
        duration_ms: u32,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub enum PortraitPosition {
    Left,
    Center,
    Right,
}

fn deserialize_required_nullable<'de, D>(deserializer: D) -> Result<Option<String>, D::Error>
where
    D: serde::Deserializer<'de>,
{
    Option::<String>::deserialize(deserializer)
}

fn nullable_string_schema(_generator: &mut schemars::SchemaGenerator) -> schemars::Schema {
    schemars::json_schema!({
        "type": ["string", "null"]
    })
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct Choice {
    pub id: String,
    pub label: String,
    pub target_scene_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub condition: Option<ConditionExpression>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub effects: Option<Vec<VariableEffect>>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(untagged)]
pub enum VariableValue {
    String(String),
    Number(f64),
    Boolean(bool),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub enum VariableType {
    String,
    Number,
    Boolean,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct VariableDefinition {
    pub id: String,
    pub name: String,
    #[serde(rename = "type")]
    pub variable_type: VariableType,
    pub initial_value: VariableValue,
    pub description: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub enum ConditionOperator {
    Eq,
    Neq,
    Gt,
    Gte,
    Lt,
    Lte,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct VariableCondition {
    pub variable_id: String,
    pub operator: ConditionOperator,
    pub value: VariableValue,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(untagged)]
pub enum ConditionExpression {
    Variable(VariableCondition),
    Group(ConditionGroup),
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct ConditionGroup {
    pub operator: LogicalOperator,
    #[schemars(length(min = 2, max = 8))]
    pub conditions: Vec<VariableCondition>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub enum LogicalOperator {
    And,
    Or,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub enum VariableOperation {
    Set,
    Add,
    Subtract,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct VariableEffect {
    pub variable_id: String,
    pub operation: VariableOperation,
    pub value: VariableValue,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct ProjectSettings {
    pub locale: String,
    pub game_width: u32,
    pub game_height: u32,
    pub text_speed: f64,
    pub window_title: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeState {
    pub current_scene_id: String,
    pub node_index: usize,
    pub variables: std::collections::HashMap<String, VariableValue>,
    pub history: Vec<RuntimeHistoryEntry>,
    pub presentation: RuntimePresentationState,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RuntimePresentationState {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub background_asset_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bgm_asset_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub portraits: Option<Vec<RuntimePortraitState>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub screen_fade: Option<ScreenFadeState>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ScreenFadeState {
    Clear,
    Black,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RuntimePortraitState {
    pub character_id: String,
    pub expression: String,
    pub position: PortraitPosition,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeHistoryEntry {
    pub scene_id: String,
    pub node_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub character_id: Option<String>,
    pub text: String,
}

pub fn validate_project(project: &Project) -> Result<(), Vec<String>> {
    let mut errors = Vec::new();

    if project.schema_version != PROJECT_SCHEMA_VERSION {
        errors.push(format!(
            "schemaVersion {} は未対応です。対応バージョンは {} です。",
            project.schema_version, PROJECT_SCHEMA_VERSION
        ));
    }
    required(&project.id, "Project.id", &mut errors);
    required(&project.title, "Project.title", &mut errors);
    required(&project.created_at, "Project.createdAt", &mut errors);
    required(&project.updated_at, "Project.updatedAt", &mut errors);
    required(
        &project.settings.window_title,
        "ProjectSettings.windowTitle",
        &mut errors,
    );
    if project.settings.game_width == 0 || project.settings.game_height == 0 {
        errors.push("ゲーム画面の幅と高さは1以上である必要があります。".to_string());
    }
    if !project.settings.text_speed.is_finite() || project.settings.text_speed < 0.0 {
        errors.push("テキスト速度は0以上の有限値である必要があります。".to_string());
    }

    let _character_ids = collect_unique_ids(
        project.characters.iter().map(|item| item.id.as_str()),
        "Character",
        &mut errors,
    );
    let _asset_ids = collect_unique_ids(
        project.assets.iter().map(|item| item.id.as_str()),
        "Asset",
        &mut errors,
    );
    let scene_ids = collect_unique_ids(
        project.story.scenes.iter().map(|item| item.id.as_str()),
        "Scene",
        &mut errors,
    );
    let variable_ids = collect_unique_ids(
        project.variables.iter().map(|item| item.id.as_str()),
        "Variable",
        &mut errors,
    );

    if let Some(start_scene_id) = &project.story.start_scene_id {
        if !scene_ids.contains(start_scene_id.as_str()) {
            errors.push(format!("開始シーン '{start_scene_id}' が存在しません。"));
        }
    }

    for character in &project.characters {
        required(&character.name, "Character.name", &mut errors);
        let mut expressions = HashSet::new();
        for portrait in &character.portraits {
            let expression = portrait.expression.trim();
            if expression.is_empty() {
                errors.push(format!(
                    "Character '{}' の立ち絵表情名は必須です。",
                    character.id
                ));
            } else if !expressions.insert(expression) {
                errors.push(format!(
                    "Character '{}' の立ち絵表情 '{}' が重複しています。",
                    character.id, expression
                ));
            }
            validate_asset_reference(
                project,
                &portrait.asset_id,
                AssetType::Character,
                &mut errors,
            );
        }
    }

    for asset in &project.assets {
        required(&asset.name, "Asset.name", &mut errors);
        if !is_safe_relative_path(&asset.relative_path) {
            errors.push(format!(
                "Asset '{}' のrelativePathが安全な相対パスではありません。",
                asset.id
            ));
        }
        if let Some(thumbnail) = &asset.thumbnail_relative_path {
            if !is_safe_relative_path(thumbnail) {
                errors.push(format!(
                    "Asset '{}' のthumbnailRelativePathが安全な相対パスではありません。",
                    asset.id
                ));
            }
        }
    }

    for variable in &project.variables {
        required(&variable.name, "Variable.name", &mut errors);
        let type_matches = matches!(
            (&variable.variable_type, &variable.initial_value),
            (VariableType::String, VariableValue::String(_))
                | (VariableType::Number, VariableValue::Number(_))
                | (VariableType::Boolean, VariableValue::Boolean(_))
        );
        if !type_matches {
            errors.push(format!(
                "Variable '{}' の型と初期値が一致しません。",
                variable.id
            ));
        }
    }

    for scene in &project.story.scenes {
        required(&scene.title, "Scene.title", &mut errors);
        if let Some(asset_id) = &scene.background_asset_id {
            validate_asset_reference(project, asset_id, AssetType::Background, &mut errors);
        }
        if let Some(asset_id) = &scene.bgm_asset_id {
            validate_asset_reference(project, asset_id, AssetType::Bgm, &mut errors);
        }

        let mut node_ids = HashSet::new();
        for node in &scene.nodes {
            let node_id = match node {
                StoryNode::Dialogue { id, .. }
                | StoryNode::Narration { id, .. }
                | StoryNode::Choice { id, .. }
                | StoryNode::Command { id, .. }
                | StoryNode::Stage { id, .. }
                | StoryNode::Jump { id, .. }
                | StoryNode::Branch { id, .. }
                | StoryNode::End { id, .. } => id,
            };
            if node_id.trim().is_empty() || !node_ids.insert(node_id.as_str()) {
                errors.push(format!(
                    "Scene '{}' に空または重複したNode IDがあります。",
                    scene.id
                ));
            }

            match node {
                StoryNode::Dialogue {
                    character_id,
                    expression,
                    voice_asset_id,
                    ..
                } => {
                    match project
                        .characters
                        .iter()
                        .find(|character| character.id == *character_id)
                    {
                        Some(character) => {
                            if let Some(expression) = expression {
                                let expression = expression.trim();
                                if expression.is_empty()
                                    || !character
                                        .portraits
                                        .iter()
                                        .any(|portrait| portrait.expression.trim() == expression)
                                {
                                    errors.push(format!(
                                        "Character '{}' に表情 '{}' が登録されていません。",
                                        character_id, expression
                                    ));
                                }
                            }
                        }
                        None => {
                            errors.push(format!("Character '{character_id}' が存在しません。"));
                        }
                    }
                    if let Some(asset_id) = voice_asset_id {
                        validate_asset_reference(project, asset_id, AssetType::Voice, &mut errors);
                    }
                }
                StoryNode::Choice { choices, .. } => {
                    for choice in choices {
                        if !scene_ids.contains(choice.target_scene_id.as_str()) {
                            errors.push(format!(
                                "Choice '{}' の遷移先Scene '{}' が存在しません。",
                                choice.id, choice.target_scene_id
                            ));
                        }
                        if let Some(condition) = &choice.condition {
                            validate_condition_expression(project, condition, &mut errors);
                        }
                        if let Some(effects) = &choice.effects {
                            for effect in effects {
                                validate_variable_reference(
                                    &variable_ids,
                                    &effect.variable_id,
                                    &mut errors,
                                );
                            }
                        }
                    }
                }
                StoryNode::Command { effects, .. } => {
                    for effect in effects {
                        validate_variable_reference(
                            &variable_ids,
                            &effect.variable_id,
                            &mut errors,
                        );
                    }
                }
                StoryNode::Stage { action, .. } => match action {
                    StageAction::BackgroundSet {
                        asset_id: Some(asset_id),
                    } => {
                        validate_asset_reference(
                            project,
                            asset_id,
                            AssetType::Background,
                            &mut errors,
                        );
                    }
                    StageAction::BgmPlay { asset_id } => {
                        validate_asset_reference(project, asset_id, AssetType::Bgm, &mut errors);
                    }
                    StageAction::SePlay { asset_id } => {
                        validate_asset_reference(project, asset_id, AssetType::Se, &mut errors);
                    }
                    StageAction::PortraitShow {
                        character_id,
                        expression,
                        ..
                    }
                    | StageAction::PortraitExpression {
                        character_id,
                        expression,
                    } => {
                        validate_stage_portrait_expression(
                            project,
                            character_id,
                            expression,
                            &mut errors,
                        );
                    }
                    StageAction::PortraitHide { character_id }
                    | StageAction::PortraitMove { character_id, .. } => {
                        validate_stage_portrait_character(project, character_id, &mut errors);
                    }
                    StageAction::FadeOut { duration_ms }
                    | StageAction::FadeIn { duration_ms } => {
                        if *duration_ms > 10_000 {
                            errors.push(
                                "フェード演出の時間は0以上10000以下で指定してください。".to_string(),
                            );
                        }
                    }
                    StageAction::Wait { duration_ms } => {
                        if *duration_ms > 60_000 {
                            errors.push(
                                "待機演出の時間は0以上60000以下で指定してください。".to_string(),
                            );
                        }
                    }
                    StageAction::BackgroundSet { asset_id: None } | StageAction::BgmStop {} => {}
                },
                StoryNode::Jump {
                    target_scene_id, ..
                } => {
                    if !scene_ids.contains(target_scene_id.as_str()) {
                        errors.push(format!(
                            "Jump Nodeの遷移先Scene '{}' が存在しません。",
                            target_scene_id
                        ));
                    }
                }
                StoryNode::Branch {
                    condition,
                    true_scene_id,
                    false_scene_id,
                    ..
                } => {
                    validate_condition_expression(project, condition, &mut errors);
                    for (label, target_scene_id) in
                        [("成立時", true_scene_id), ("不成立時", false_scene_id)]
                    {
                        if !scene_ids.contains(target_scene_id.as_str()) {
                            errors.push(format!(
                                "条件分岐Nodeの{label}遷移先Scene '{}' が存在しません。",
                                target_scene_id
                            ));
                        }
                    }
                }
                StoryNode::Narration { .. } | StoryNode::End { .. } => {}
            }
        }
    }

    if errors.is_empty() {
        Ok(())
    } else {
        Err(errors)
    }
}

fn required(value: &str, field: &str, errors: &mut Vec<String>) {
    if value.trim().is_empty() {
        errors.push(format!("{field} は必須です。"));
    }
}

fn collect_unique_ids<'a>(
    ids: impl Iterator<Item = &'a str>,
    entity_name: &str,
    errors: &mut Vec<String>,
) -> HashSet<&'a str> {
    let mut seen = HashSet::new();
    for id in ids {
        if id.trim().is_empty() {
            errors.push(format!("{entity_name} IDは必須です。"));
        } else if !seen.insert(id) {
            errors.push(format!("{entity_name} ID '{id}' が重複しています。"));
        }
    }
    seen
}

fn validate_asset_reference(
    project: &Project,
    asset_id: &str,
    expected_type: AssetType,
    errors: &mut Vec<String>,
) {
    match project.assets.iter().find(|asset| asset.id == asset_id) {
        Some(asset) if asset.asset_type == expected_type => {}
        Some(_) => errors.push(format!("Asset '{asset_id}' の種別が一致しません。")),
        None => errors.push(format!("Asset '{asset_id}' が存在しません。")),
    }
}

fn validate_stage_portrait_character(
    project: &Project,
    character_id: &str,
    errors: &mut Vec<String>,
) {
    if character_id.trim().is_empty() {
        errors.push("立ち絵StageのCharacter IDは必須です。".to_string());
    } else if !project
        .characters
        .iter()
        .any(|character| character.id == character_id)
    {
        errors.push(format!(
            "立ち絵StageのCharacter '{character_id}' が存在しません。"
        ));
    }
}

fn validate_stage_portrait_expression(
    project: &Project,
    character_id: &str,
    expression: &str,
    errors: &mut Vec<String>,
) {
    let Some(character) = project
        .characters
        .iter()
        .find(|character| character.id == character_id)
    else {
        validate_stage_portrait_character(project, character_id, errors);
        return;
    };
    if expression.trim().is_empty() || expression.trim() != expression {
        errors.push(format!(
            "Character '{}' の立ち絵Stage表情は前後空白のない必須値です。",
            character.id
        ));
        return;
    }
    let Some(portrait) = character
        .portraits
        .iter()
        .find(|portrait| portrait.expression == expression)
    else {
        errors.push(format!(
            "Character '{}' に立ち絵Stage表情 '{}' が登録されていません。",
            character.id, expression
        ));
        return;
    };
    validate_asset_reference(project, &portrait.asset_id, AssetType::Character, errors);
}

fn validate_variable_reference(
    variable_ids: &HashSet<&str>,
    variable_id: &str,
    errors: &mut Vec<String>,
) {
    if !variable_ids.contains(variable_id) {
        errors.push(format!("Variable '{variable_id}' が存在しません。"));
    }
}

fn validate_condition_expression(
    project: &Project,
    condition: &ConditionExpression,
    errors: &mut Vec<String>,
) {
    match condition {
        ConditionExpression::Variable(condition) => {
            validate_variable_condition(project, condition, errors);
        }
        ConditionExpression::Group(group) => {
            if !(2..=8).contains(&group.conditions.len()) {
                errors.push("複合条件は2件以上8件以下で指定してください。".to_string());
            }
            for condition in &group.conditions {
                validate_variable_condition(project, condition, errors);
            }
        }
    }
}

fn validate_variable_condition(
    project: &Project,
    condition: &VariableCondition,
    errors: &mut Vec<String>,
) {
    let Some(variable) = project
        .variables
        .iter()
        .find(|variable| variable.id == condition.variable_id)
    else {
        errors.push(format!(
            "Variable '{}' が存在しません。",
            condition.variable_id
        ));
        return;
    };
    if !variable_value_matches_type(&variable.variable_type, &condition.value) {
        errors.push(format!(
            "条件が参照するVariable '{}' と比較値の型が一致しません。",
            condition.variable_id
        ));
    }
    if !matches!(
        condition.operator,
        ConditionOperator::Eq | ConditionOperator::Neq
    ) && variable.variable_type != VariableType::Number
    {
        errors.push(format!(
            "Variable '{}' の大小比較はnumber型でのみ使用できます。",
            condition.variable_id
        ));
    }
}

fn variable_value_matches_type(variable_type: &VariableType, value: &VariableValue) -> bool {
    matches!(
        (variable_type, value),
        (VariableType::String, VariableValue::String(_))
            | (VariableType::Number, VariableValue::Number(_))
            | (VariableType::Boolean, VariableValue::Boolean(_))
    )
}

pub fn is_safe_relative_path(value: &str) -> bool {
    if value.trim().is_empty() || value.contains('\\') {
        return false;
    }
    let path = Path::new(value);
    !path.is_absolute()
        && path
            .components()
            .all(|component| matches!(component, Component::Normal(_)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn blank_project_is_valid() {
        let project = Project::blank("テスト作品");
        assert!(validate_project(&project).is_ok());
    }

    #[test]
    fn rejects_unknown_schema_version() {
        let mut project = Project::blank("テスト作品");
        project.schema_version = 99;
        assert!(validate_project(&project).is_err());
    }

    #[test]
    fn rejects_blank_window_title() {
        let mut project = Project::blank("テスト作品");
        project.settings.window_title = "  ".to_string();
        assert!(validate_project(&project).is_err());
    }

    #[test]
    fn validates_jump_target_scene() {
        let mut project = Project::blank("テスト作品");
        project.story.scenes.push(Scene {
            id: "scene-1".to_string(),
            title: "開始".to_string(),
            background_asset_id: None,
            bgm_asset_id: None,
            nodes: vec![StoryNode::Jump {
                id: "jump-1".to_string(),
                target_scene_id: "scene-1".to_string(),
            }],
        });

        assert!(validate_project(&project).is_ok());
        if let StoryNode::Jump {
            target_scene_id, ..
        } = &mut project.story.scenes[0].nodes[0]
        {
            *target_scene_id = "scene-missing".to_string();
        }
        assert!(validate_project(&project).is_err());
    }

    #[test]
    fn validates_branch_targets_and_compound_conditions() {
        let mut project = Project::blank("テスト作品");
        project.variables.push(VariableDefinition {
            id: "affection".to_string(),
            name: "好感度".to_string(),
            variable_type: VariableType::Number,
            initial_value: VariableValue::Number(0.0),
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
                    id: "branch-1".to_string(),
                    condition: ConditionExpression::Group(ConditionGroup {
                        operator: LogicalOperator::And,
                        conditions: vec![
                            VariableCondition {
                                variable_id: "affection".to_string(),
                                operator: ConditionOperator::Gte,
                                value: VariableValue::Number(2.0),
                            },
                            VariableCondition {
                                variable_id: "affection".to_string(),
                                operator: ConditionOperator::Lt,
                                value: VariableValue::Number(10.0),
                            },
                        ],
                    }),
                    true_scene_id: "scene-good".to_string(),
                    false_scene_id: "scene-bad".to_string(),
                }],
            },
            Scene {
                id: "scene-good".to_string(),
                title: "成功".to_string(),
                background_asset_id: None,
                bgm_asset_id: None,
                nodes: vec![],
            },
            Scene {
                id: "scene-bad".to_string(),
                title: "失敗".to_string(),
                background_asset_id: None,
                bgm_asset_id: None,
                nodes: vec![],
            },
        ];

        assert!(validate_project(&project).is_ok());
        if let StoryNode::Branch {
            condition,
            false_scene_id,
            ..
        } = &mut project.story.scenes[0].nodes[0]
        {
            *false_scene_id = "scene-missing".to_string();
            if let ConditionExpression::Group(group) = condition {
                group.conditions.truncate(1);
            }
        }
        assert!(validate_project(&project).is_err());
    }

    #[test]
    fn rejects_unsafe_asset_path() {
        let mut project = Project::blank("テスト作品");
        project.assets.push(Asset {
            id: "asset-1".to_string(),
            asset_type: AssetType::Background,
            name: "危険".to_string(),
            relative_path: "../outside.png".to_string(),
            thumbnail_relative_path: None,
            media_type: None,
            width: None,
            height: None,
            duration_ms: None,
        });
        assert!(validate_project(&project).is_err());
    }

    #[test]
    fn rejects_duplicate_portrait_expressions() {
        let mut project = Project::blank("テスト作品");
        project.assets.push(character_asset("asset-smile"));
        project.characters.push(Character {
            id: "character-1".to_string(),
            name: "あかり".to_string(),
            role: CharacterRole::Heroine,
            summary: String::new(),
            traits: Vec::new(),
            portraits: vec![
                CharacterPortrait {
                    expression: "smile".to_string(),
                    asset_id: "asset-smile".to_string(),
                },
                CharacterPortrait {
                    expression: " smile ".to_string(),
                    asset_id: "asset-smile".to_string(),
                },
            ],
        });

        assert!(validate_project(&project).is_err());
    }

    #[test]
    fn validates_dialogue_expression_against_character_portraits() {
        let mut project = Project::blank("テスト作品");
        project.assets.push(character_asset("asset-smile"));
        project.characters.push(Character {
            id: "character-1".to_string(),
            name: "あかり".to_string(),
            role: CharacterRole::Heroine,
            summary: String::new(),
            traits: Vec::new(),
            portraits: vec![CharacterPortrait {
                expression: "smile".to_string(),
                asset_id: "asset-smile".to_string(),
            }],
        });
        project.story.start_scene_id = Some("scene-1".to_string());
        project.story.scenes.push(Scene {
            id: "scene-1".to_string(),
            title: "開始".to_string(),
            background_asset_id: None,
            bgm_asset_id: None,
            nodes: vec![StoryNode::Dialogue {
                id: "node-1".to_string(),
                character_id: "character-1".to_string(),
                text: "こんにちは".to_string(),
                expression: Some("smile".to_string()),
                voice_asset_id: None,
            }],
        });

        assert!(validate_project(&project).is_ok());
        if let StoryNode::Dialogue { expression, .. } = &mut project.story.scenes[0].nodes[0] {
            *expression = Some("angry".to_string());
        }
        assert!(validate_project(&project).is_err());
    }

    #[test]
    fn validates_stage_action_asset_types_and_missing_references() {
        let mut project = Project::blank("テスト作品");
        project.assets.extend([
            asset(
                "asset-bg",
                AssetType::Background,
                "assets/backgrounds/bg.png",
            ),
            asset("asset-bgm", AssetType::Bgm, "assets/bgm/theme.ogg"),
            asset("asset-se", AssetType::Se, "assets/se/chime.ogg"),
        ]);
        project.story.start_scene_id = Some("scene-1".to_string());
        project.story.scenes.push(Scene {
            id: "scene-1".to_string(),
            title: "開始".to_string(),
            background_asset_id: None,
            bgm_asset_id: None,
            nodes: vec![
                StoryNode::Stage {
                    id: "stage-bg".to_string(),
                    action: StageAction::BackgroundSet {
                        asset_id: Some("asset-bg".to_string()),
                    },
                },
                StoryNode::Stage {
                    id: "stage-clear".to_string(),
                    action: StageAction::BackgroundSet { asset_id: None },
                },
                StoryNode::Stage {
                    id: "stage-bgm".to_string(),
                    action: StageAction::BgmPlay {
                        asset_id: "asset-bgm".to_string(),
                    },
                },
                StoryNode::Stage {
                    id: "stage-stop".to_string(),
                    action: StageAction::BgmStop {},
                },
                StoryNode::Stage {
                    id: "stage-se".to_string(),
                    action: StageAction::SePlay {
                        asset_id: "asset-se".to_string(),
                    },
                },
            ],
        });

        assert!(validate_project(&project).is_ok());

        if let StoryNode::Stage {
            action: StageAction::SePlay { asset_id },
            ..
        } = &mut project.story.scenes[0].nodes[4]
        {
            *asset_id = "asset-bgm".to_string();
        }
        assert!(validate_project(&project).is_err());

        if let StoryNode::Stage {
            action: StageAction::SePlay { asset_id },
            ..
        } = &mut project.story.scenes[0].nodes[4]
        {
            *asset_id = String::new();
        }
        assert!(validate_project(&project).is_err());
    }

    #[test]
    fn requires_background_stage_asset_id_even_when_clearing() {
        assert!(serde_json::from_value::<StageAction>(serde_json::json!({
            "type": "background.set",
            "assetId": null
        }))
        .is_ok());
        assert!(serde_json::from_value::<StageAction>(serde_json::json!({
            "type": "background.set"
        }))
        .is_err());
    }

    #[test]
    fn rejects_invalid_stage_action_shapes() {
        for action in [
            serde_json::json!({
                "type": "portrait.show",
                "characterId": "character-1",
                "expression": "smile",
                "position": "left"
            }),
            serde_json::json!({
                "type": "portrait.hide",
                "characterId": "character-1"
            }),
            serde_json::json!({
                "type": "portrait.move",
                "characterId": "character-1",
                "position": "right"
            }),
            serde_json::json!({
                "type": "portrait.expression",
                "characterId": "character-1",
                "expression": "smile"
            }),
        ] {
            assert!(serde_json::from_value::<StageAction>(action).is_ok());
        }

        assert!(serde_json::from_value::<StageAction>(serde_json::json!({
            "type": "bgm.stop",
            "assetId": "asset-bgm"
        }))
        .is_err());
        assert!(serde_json::from_value::<StageAction>(serde_json::json!({
            "type": "bgm.play"
        }))
        .is_err());
        assert!(serde_json::from_value::<StageAction>(serde_json::json!({
            "type": "se.play"
        }))
        .is_err());
        assert!(serde_json::from_value::<StageAction>(serde_json::json!({
            "type": "fade.out",
            "durationMs": 500
        }))
        .is_ok());
        assert!(serde_json::from_value::<StageAction>(serde_json::json!({
            "type": "fade.in",
            "durationMs": 0
        }))
        .is_ok());
        assert!(serde_json::from_value::<StageAction>(serde_json::json!({
            "type": "wait",
            "durationMs": 1000
        }))
        .is_ok());
        assert!(serde_json::from_value::<StageAction>(serde_json::json!({
            "type": "fade.out",
            "durationMs": -1
        }))
        .is_err());
        assert!(serde_json::from_value::<StageAction>(serde_json::json!({
            "type": "wait",
            "durationMs": 1000,
            "extra": true
        }))
        .is_err());
        assert!(serde_json::from_value::<StageAction>(serde_json::json!({
            "type": "fade.in"
        }))
        .is_err());

        for action in [
            serde_json::json!({
                "type": "portrait.show",
                "characterId": "character-1",
                "expression": "smile",
                "position": "left",
                "extra": true
            }),
            serde_json::json!({
                "type": "portrait.hide",
                "characterId": "character-1",
                "position": "left"
            }),
            serde_json::json!({
                "type": "portrait.move",
                "characterId": "character-1"
            }),
            serde_json::json!({
                "type": "portrait.expression",
                "characterId": "character-1"
            }),
            serde_json::json!({
                "type": "portrait.show",
                "characterId": "character-1",
                "expression": "smile",
                "position": "foreground"
            }),
        ] {
            assert!(serde_json::from_value::<StageAction>(action).is_err());
        }
    }

    #[test]
    fn validates_portrait_stage_actions_and_exact_expressions() {
        let mut project = Project::blank("テスト作品");
        project.assets.push(character_asset("asset-smile"));
        project.characters.push(Character {
            id: "character-1".to_string(),
            name: "あかり".to_string(),
            role: CharacterRole::Heroine,
            summary: String::new(),
            traits: Vec::new(),
            portraits: vec![CharacterPortrait {
                expression: "smile".to_string(),
                asset_id: "asset-smile".to_string(),
            }],
        });
        project.story.start_scene_id = Some("scene-1".to_string());
        project.story.scenes.push(Scene {
            id: "scene-1".to_string(),
            title: "開始".to_string(),
            background_asset_id: None,
            bgm_asset_id: None,
            nodes: vec![
                StoryNode::Stage {
                    id: "portrait-show".to_string(),
                    action: StageAction::PortraitShow {
                        character_id: "character-1".to_string(),
                        expression: "smile".to_string(),
                        position: PortraitPosition::Left,
                    },
                },
                StoryNode::Stage {
                    id: "portrait-move".to_string(),
                    action: StageAction::PortraitMove {
                        character_id: "character-1".to_string(),
                        position: PortraitPosition::Center,
                    },
                },
                StoryNode::Stage {
                    id: "portrait-expression".to_string(),
                    action: StageAction::PortraitExpression {
                        character_id: "character-1".to_string(),
                        expression: "smile".to_string(),
                    },
                },
                StoryNode::Stage {
                    id: "portrait-hide".to_string(),
                    action: StageAction::PortraitHide {
                        character_id: "character-1".to_string(),
                    },
                },
            ],
        });

        assert!(validate_project(&project).is_ok());

        if let StoryNode::Stage {
            action: StageAction::PortraitShow { expression, .. },
            ..
        } = &mut project.story.scenes[0].nodes[0]
        {
            *expression = " smile ".to_string();
        }
        assert!(validate_project(&project).is_err());

        if let StoryNode::Stage {
            action: StageAction::PortraitShow { expression, .. },
            ..
        } = &mut project.story.scenes[0].nodes[0]
        {
            *expression = "missing".to_string();
        }
        assert!(validate_project(&project).is_err());

        if let StoryNode::Stage {
            action: StageAction::PortraitShow { expression, .. },
            ..
        } = &mut project.story.scenes[0].nodes[0]
        {
            *expression = "smile".to_string();
        }
        if let StoryNode::Stage {
            action: StageAction::PortraitMove { character_id, .. },
            ..
        } = &mut project.story.scenes[0].nodes[1]
        {
            *character_id = "missing".to_string();
        }
        assert!(validate_project(&project).is_err());

        if let StoryNode::Stage {
            action: StageAction::PortraitMove { character_id, .. },
            ..
        } = &mut project.story.scenes[0].nodes[1]
        {
            *character_id = "character-1".to_string();
        }
        project.assets[0].asset_type = AssetType::Background;
        assert!(validate_project(&project).is_err());
    }

    fn asset(id: &str, asset_type: AssetType, relative_path: &str) -> Asset {
        Asset {
            id: id.to_string(),
            asset_type,
            name: id.to_string(),
            relative_path: relative_path.to_string(),
            thumbnail_relative_path: None,
            media_type: None,
            width: None,
            height: None,
            duration_ms: None,
        }
    }

    fn character_asset(id: &str) -> Asset {
        Asset {
            id: id.to_string(),
            asset_type: AssetType::Character,
            name: "立ち絵".to_string(),
            relative_path: format!("assets/characters/{id}.png"),
            thumbnail_relative_path: None,
            media_type: Some("image/png".to_string()),
            width: Some(960),
            height: Some(1440),
            duration_ms: None,
        }
    }

    #[test]
    fn checked_in_schema_matches_rust_contract() {
        let generated = project_json_schema();
        let checked_in: serde_json::Value =
            serde_json::from_str(include_str!("../../schemas/project-v2.schema.json")).unwrap();
        assert_eq!(generated, checked_in);
    }
}
