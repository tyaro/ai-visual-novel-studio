import type { ProjectCommand } from "../domain/commands";
import type { Character, Project, Scene } from "../domain/types";
import type { AiProposal } from "../ai/types";

export type GuidedWorkflowId = "protagonist" | "openingScene" | "subCharacter";

export interface GuidedWorkflowDefinition {
  id: GuidedWorkflowId;
  label: string;
  description: string;
}

export interface GuidedWorkflowState {
  id: GuidedWorkflowId;
  step: number;
  answers: string[];
  targetEntityId: string;
}

export interface GuidedPrompt {
  message: string;
  progressLabel: string;
  inputLabel: string;
  placeholder: string;
}

export interface GuidedWorkflowSession {
  state: GuidedWorkflowState;
  prompt: GuidedPrompt;
}

export type GuidedAdvanceResult =
  | { ok: false; error: string }
  | { ok: true; kind: "prompt"; session: GuidedWorkflowSession }
  | { ok: true; kind: "proposal"; proposal: AiProposal };

export interface GuidedRecommendation {
  workflowId: GuidedWorkflowId | null;
  message: string;
}

export const GUIDED_WORKFLOWS: readonly GuidedWorkflowDefinition[] = [
  {
    id: "protagonist",
    label: "主人公を作る",
    description: "名前・立場・性格を3つの質問で決めます。",
  },
  {
    id: "openingScene",
    label: "開始シーンを作る",
    description: "冒頭の状況と文章を3つの質問で組み立てます。",
  },
  {
    id: "subCharacter",
    label: "サブキャラクターを追加する",
    description: "名前・立場・性格を3つの質問でサポートキャラクターを作ります。",
  },
];

const MAX_SHORT_ANSWER_CHARS = 80;
const MAX_LONG_ANSWER_CHARS = 1_000;

export function startGuidedWorkflow(
  id: GuidedWorkflowId,
  project: Project,
): GuidedWorkflowSession {
  let targetEntityId: string;
  if (id === "protagonist") {
    targetEntityId =
      project.characters.find((character) => character.role === "protagonist")?.id ??
      uniqueId("character-protagonist", project.characters);
  } else if (id === "subCharacter") {
    targetEntityId = uniqueId("character-sub", project.characters);
  } else {
    targetEntityId =
      project.story.startSceneId &&
      project.story.scenes.some((scene) => scene.id === project.story.startSceneId)
        ? project.story.startSceneId
        : uniqueId("scene-opening", project.story.scenes);
  }
  const state: GuidedWorkflowState = {
    id,
    step: 0,
    answers: [],
    targetEntityId,
  };
  return { state, prompt: promptFor(state) };
}

export function advanceGuidedWorkflow(
  state: GuidedWorkflowState,
  answer: string,
  project: Project,
): GuidedAdvanceResult {
  if (
    !Number.isInteger(state.step) ||
    state.step < 0 ||
    state.step >= questionCount(state.id) ||
    state.answers.length !== state.step
  ) {
    return {
      ok: false,
      error: "固定ガイドの状態が不正です。ガイドを最初からやり直してください。",
    };
  }
  const normalized = answer.trim();
  if (!normalized) {
    return { ok: false, error: "回答を入力してください。" };
  }
  const maxCharacters = state.step === 0 ? MAX_SHORT_ANSWER_CHARS : MAX_LONG_ANSWER_CHARS;
  if (Array.from(normalized).length > maxCharacters) {
    return {
      ok: false,
      error: `この回答は${maxCharacters}文字以内で入力してください。`,
    };
  }

  const answers = [...state.answers, normalized];
  const nextState = { ...state, step: state.step + 1, answers };
  if (nextState.step < questionCount(state.id)) {
    return {
      ok: true,
      kind: "prompt",
      session: { state: nextState, prompt: promptFor(nextState) },
    };
  }

  let generatedProposal: AiProposal;
  if (state.id === "protagonist") {
    generatedProposal = protagonistProposal(state.targetEntityId, answers, project);
  } else if (state.id === "subCharacter") {
    generatedProposal = subCharacterProposal(state.targetEntityId, answers);
  } else {
    generatedProposal = openingSceneProposal(state.targetEntityId, answers, project);
  }
  return {
    ok: true,
    kind: "proposal",
    proposal: generatedProposal,
  };
}

const SUB_ROLES = new Set<string>(["supporting", "heroine", "hero"]);

export function recommendGuidedWorkflow(project: Project): GuidedRecommendation {
  if (!project.characters.some((character) => character.role === "protagonist")) {
    return {
      workflowId: "protagonist",
      message: "まず主人公を決めると、以降のシーンや会話を作りやすくなります。",
    };
  }
  if (
    !project.story.startSceneId ||
    !project.story.scenes.some((scene) => scene.id === project.story.startSceneId)
  ) {
    return {
      workflowId: "openingScene",
      message: "主人公が決まりました。次はプレイ開始地点となるシーンを作りましょう。",
    };
  }
  if (!project.characters.some((character) => SUB_ROLES.has(character.role))) {
    return {
      workflowId: "subCharacter",
      message:
        "主人公と開始シーンが揃いました。次はサブキャラクターを追加して物語を広げましょう。",
    };
  }
  return {
    workflowId: null,
    message:
      "主人公・開始シーン・サブキャラクターの土台は完成しています。キャラクターやストーリー編集を続けるか、自由なアイデアはAI相談で広げられます。",
  };
}

const WORKFLOW_PROMPTS: Record<
  GuidedWorkflowId,
  Array<{ message: string; inputLabel: string; placeholder: string }>
> = {
  protagonist: [
    {
      message: "主人公の名前を教えてください。",
      inputLabel: "主人公の名前",
      placeholder: "例：一樹",
    },
    {
      message: "主人公の立場や境遇を教えてください。",
      inputLabel: "立場・境遇",
      placeholder: "例：卒業を控えた高校3年生",
    },
    {
      message: "主人公の性格を、読点で区切って教えてください。",
      inputLabel: "性格",
      placeholder: "例：内気、誠実、少し頑固",
    },
  ],
  openingScene: [
    {
      message: "開始シーンの名前を教えてください。",
      inputLabel: "シーン名",
      placeholder: "例：放課後の教室",
    },
    {
      message: "シーン冒頭の場所・時間・状況を教えてください。",
      inputLabel: "冒頭の状況",
      placeholder: "例：卒業式前日の夕方、誰もいない教室",
    },
    {
      message: "プレイヤーが最初に読む文章を教えてください。",
      inputLabel: "最初の文章",
      placeholder: "例：机の奥から、見覚えのある手紙が落ちた。",
    },
  ],
  subCharacter: [
    {
      message: "キャラクターの名前を教えてください。",
      inputLabel: "キャラクター名",
      placeholder: "例：さくら",
    },
    {
      message: "キャラクターの立場や境遇を教えてください。",
      inputLabel: "立場・境遇",
      placeholder: "例：主人公の幼なじみ、同じクラス",
    },
    {
      message: "キャラクターの性格を、読点で区切って教えてください。",
      inputLabel: "性格",
      placeholder: "例：明るい、おせっかい、義理堅い",
    },
  ],
};

function promptFor(state: GuidedWorkflowState): GuidedPrompt {
  const prompts = WORKFLOW_PROMPTS[state.id];
  const prompt = prompts[state.step];
  return {
    ...prompt,
    progressLabel: `固定ガイド · ${state.step + 1}/${prompts.length}`,
  };
}

function protagonistProposal(
  targetEntityId: string,
  answers: string[],
  project: Project,
): AiProposal {
  const [name, situation, personality] = answers;
  const existing = project.characters.find((character) => character.id === targetEntityId);
  const traits = personality
    .split(/[、,\n]/)
    .map((trait) => trait.trim())
    .filter(Boolean);
  const character: Character = {
    id: targetEntityId,
    name,
    role: "protagonist",
    summary: joinSentences(situation, personality),
    traits: traits.length > 0 ? traits : [personality],
    portraits: existing?.portraits ?? [],
  };
  return proposal(
    `主人公「${name}」の設定をProjectへ反映します。`,
    [{ type: "character.upsert", payload: character }],
  );
}

function subCharacterProposal(targetEntityId: string, answers: string[]): AiProposal {
  const [name, situation, personality] = answers;
  const traits = personality
    .split(/[、,\n]/)
    .map((trait) => trait.trim())
    .filter(Boolean);
  const character: Character = {
    id: targetEntityId,
    name,
    role: "supporting",
    summary: joinSentences(situation, personality),
    traits: traits.length > 0 ? traits : [personality],
    portraits: [],
  };
  return proposal(
    `サブキャラクター「${name}」の設定をProjectへ反映します。`,
    [{ type: "character.upsert", payload: character }],
  );
}

function openingSceneProposal(
  targetEntityId: string,
  answers: string[],
  project: Project,
): AiProposal {
  const [title, situation, openingText] = answers;
  const existing = project.story.scenes.find((scene) => scene.id === targetEntityId);
  const scene: Scene = {
    ...(existing ?? {}),
    id: targetEntityId,
    title,
    nodes: [
      {
        id: `${targetEntityId}-setting`,
        type: "narration",
        text: situation,
      },
      {
        id: `${targetEntityId}-opening`,
        type: "narration",
        text: openingText,
      },
      {
        id: `${targetEntityId}-end`,
        type: "end",
      },
    ],
  };
  const commands: ProjectCommand[] = [
    { type: "story.scene.upsert", payload: scene },
  ];
  if (project.story.startSceneId !== targetEntityId) {
    commands.push({ type: "story.start.set", payload: { sceneId: targetEntityId } });
  }
  return proposal(
    `開始シーン「${title}」をProjectへ反映します。`,
    commands,
  );
}

function proposal(summary: string, commands: ProjectCommand[]): AiProposal {
  return {
    provider: "guided-workflow",
    model: "deterministic-v1",
    summary,
    commands,
  };
}

function uniqueId(preferred: string, entities: readonly { id: string }[]): string {
  const ids = new Set(entities.map((entity) => entity.id));
  if (!ids.has(preferred)) return preferred;
  let suffix = 2;
  while (ids.has(`${preferred}-${suffix}`)) suffix += 1;
  return `${preferred}-${suffix}`;
}

function questionCount(id: GuidedWorkflowId): number {
  return WORKFLOW_PROMPTS[id].length;
}

function joinSentences(first: string, second: string): string {
  const normalizedFirst = /[。！？!?]$/.test(first) ? first : `${first}。`;
  return `${normalizedFirst}${second}`;
}
