export const PROJECT_SCHEMA_VERSION = 2 as const;

export type ProjectId = string;
export type CharacterId = string;
export type AssetId = string;
export type SceneId = string;
export type VariableId = string;

export interface Project {
  schemaVersion: typeof PROJECT_SCHEMA_VERSION;
  id: ProjectId;
  title: string;
  description: string;
  createdAt: string;
  updatedAt: string;
  characters: Character[];
  assets: Asset[];
  story: Story;
  variables: VariableDefinition[];
  settings: ProjectSettings;
}

export interface Character {
  id: CharacterId;
  name: string;
  role: "protagonist" | "heroine" | "hero" | "supporting" | "narrator";
  summary: string;
  traits: string[];
  portraits: CharacterPortrait[];
}

export interface CharacterPortrait {
  expression: string;
  assetId: AssetId;
}

export type AssetType = "background" | "character" | "bgm" | "voice" | "se";

export interface Asset {
  id: AssetId;
  type: AssetType;
  name: string;
  relativePath: string;
  thumbnailRelativePath?: string;
  mediaType?: string;
  width?: number;
  height?: number;
  durationMs?: number;
}

export interface Story {
  startSceneId: SceneId | null;
  scenes: Scene[];
}

export interface Scene {
  id: SceneId;
  title: string;
  backgroundAssetId?: AssetId;
  bgmAssetId?: AssetId;
  nodes: StoryNode[];
}

export type StoryNode =
  | DialogueNode
  | NarrationNode
  | ChoiceNode
  | CommandNode
  | JumpNode
  | BranchNode
  | StageNode
  | EndNode;

interface BaseStoryNode {
  id: string;
}

export interface DialogueNode extends BaseStoryNode {
  type: "dialogue";
  characterId: CharacterId;
  text: string;
  expression?: string;
  voiceAssetId?: AssetId;
}

export interface NarrationNode extends BaseStoryNode {
  type: "narration";
  text: string;
}

export interface ChoiceNode extends BaseStoryNode {
  type: "choice";
  choices: Choice[];
}

export interface Choice {
  id: string;
  label: string;
  targetSceneId: SceneId;
  condition?: ConditionExpression;
  effects?: VariableEffect[];
}

export interface CommandNode extends BaseStoryNode {
  type: "command";
  effects: VariableEffect[];
}

export interface JumpNode extends BaseStoryNode {
  type: "jump";
  targetSceneId: SceneId;
}

export interface BranchNode extends BaseStoryNode {
  type: "branch";
  condition: ConditionExpression;
  trueSceneId: SceneId;
  falseSceneId: SceneId;
}

export type StageAction =
  | { type: "background.set"; assetId: AssetId | null }
  | { type: "bgm.play"; assetId: AssetId }
  | { type: "bgm.stop" }
  | { type: "se.play"; assetId: AssetId }
  | {
      type: "portrait.show";
      characterId: CharacterId;
      expression: string;
      position: PortraitPosition;
    }
  | { type: "portrait.hide"; characterId: CharacterId }
  | {
      type: "portrait.move";
      characterId: CharacterId;
      position: PortraitPosition;
    }
  | {
      type: "portrait.expression";
      characterId: CharacterId;
      expression: string;
    }
  | { type: "fade.out"; durationMs: number }
  | { type: "fade.in"; durationMs: number }
  | { type: "wait"; durationMs: number };

/** 画面フェードの終端状態。clear省略と同等。 */
export type ScreenFadeState = "clear" | "black";

export const FADE_DURATION_MS_MIN = 0;
export const FADE_DURATION_MS_MAX = 10_000;
export const WAIT_DURATION_MS_MIN = 0;
export const WAIT_DURATION_MS_MAX = 60_000;
export const DEFAULT_FADE_DURATION_MS = 500;
export const DEFAULT_WAIT_DURATION_MS = 1_000;

export interface StageNode extends BaseStoryNode {
  type: "stage";
  action: StageAction;
}

export interface EndNode extends BaseStoryNode {
  type: "end";
  endingName?: string;
}

export type VariableValue = string | number | boolean;

export interface VariableDefinition {
  id: VariableId;
  name: string;
  type: "string" | "number" | "boolean";
  initialValue: VariableValue;
  description: string;
}

export interface VariableCondition {
  variableId: VariableId;
  operator: "eq" | "neq" | "gt" | "gte" | "lt" | "lte";
  value: VariableValue;
}

export interface ConditionGroup {
  operator: "and" | "or";
  conditions: VariableCondition[];
}

export type ConditionExpression = VariableCondition | ConditionGroup;

export interface VariableEffect {
  variableId: VariableId;
  operation: "set" | "add" | "subtract";
  value: VariableValue;
}

export interface ProjectSettings {
  locale: string;
  gameWidth: number;
  gameHeight: number;
  textSpeed: number;
  windowTitle: string;
}

export interface RuntimeState {
  currentSceneId: SceneId;
  nodeIndex: number;
  variables: Record<VariableId, VariableValue>;
  history: RuntimeHistoryEntry[];
  presentation: RuntimePresentationState;
}

export interface RuntimePresentationState {
  backgroundAssetId?: AssetId;
  bgmAssetId?: AssetId;
  portraits?: RuntimePortraitState[];
  screenFade?: ScreenFadeState;
}

export type PortraitPosition = "left" | "center" | "right";

export interface RuntimePortraitState {
  characterId: CharacterId;
  expression: string;
  position: PortraitPosition;
}

export interface RuntimeHistoryEntry {
  sceneId: SceneId;
  nodeId: string;
  characterId?: CharacterId;
  text: string;
}

export interface RuntimeSaveSummary {
  slot: string;
  status: "ready" | "invalid";
  savedAt?: string;
  currentSceneId?: SceneId;
  historyCount?: number;
  errorMessage?: string;
}
