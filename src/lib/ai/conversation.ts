import type {
  AiConversationRole,
  AiConversationTurn,
  ChatMessage,
} from "./types";

export const AI_CONVERSATION_MAX_TURNS = 12;
export const AI_CONVERSATION_MAX_CHARS = 32_000;
export const CHAT_HISTORY_MAX_MESSAGES = 200;
export const CHAT_HISTORY_MAX_BYTES = 512 * 1024;
export const CHAT_MESSAGE_MAX_CHARS = 8_000;
export const CHAT_MESSAGE_LABEL_MAX_CHARS = 200;
const CHAT_HISTORY_ENVELOPE_HEADROOM_BYTES = 4 * 1024;

export function buildAiConversationContext(
  messages: readonly ChatMessage[],
): AiConversationTurn[] {
  const selected: AiConversationTurn[] = [];
  let characters = 0;

  for (let index = messages.length - 1; index >= 0; index -= 1) {
    if (selected.length >= AI_CONVERSATION_MAX_TURNS) break;
    const message = messages[index];
    const content = message.content.trim();
    if (!content) continue;
    if (characters + content.length > AI_CONVERSATION_MAX_CHARS) break;
    selected.push({ role: message.role, content });
    characters += content.length;
  }

  return selected.reverse();
}

export function createChatMessage(
  role: AiConversationRole,
  content: string,
  commandLabel?: string,
  now = new Date().toISOString(),
): ChatMessage {
  return {
    id: makeMessageId(),
    role,
    content: content.trim(),
    createdAt: now,
    ...(commandLabel ? { commandLabel } : {}),
  };
}

export function createConversationGreeting(projectTitle?: string): ChatMessage {
  return createChatMessage(
    "assistant",
    projectTitle
      ? `「${projectTitle}」を一緒に作りましょう。定型作業は制作ガイド、自由な相談や創作はAI相談を選んでください。`
      : "定型作業は制作ガイド、自由な相談や創作はAI相談から始められます。",
  );
}

export function trimChatHistory(messages: readonly ChatMessage[]): ChatMessage[] {
  const selected = structuredClone(messages.slice(-CHAT_HISTORY_MAX_MESSAGES));
  while (
    selected.length > 1 &&
    serializedBytes(selected) >
      CHAT_HISTORY_MAX_BYTES - CHAT_HISTORY_ENVELOPE_HEADROOM_BYTES
  ) {
    selected.shift();
  }
  return selected;
}

function makeMessageId(): string {
  const suffix =
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return `message-${suffix}`;
}

function serializedBytes(messages: readonly ChatMessage[]): number {
  return new TextEncoder().encode(JSON.stringify(messages)).length;
}
