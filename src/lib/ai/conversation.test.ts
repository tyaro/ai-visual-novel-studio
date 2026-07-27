import { describe, expect, it } from "vitest";
import {
  AI_CONVERSATION_MAX_CHARS,
  AI_CONVERSATION_MAX_TURNS,
  CHAT_HISTORY_MAX_BYTES,
  buildAiConversationContext,
  createConversationGreeting,
  trimChatHistory,
} from "./conversation";
import type { ChatMessage } from "./types";

function message(index: number, content = `message-${index}`): ChatMessage {
  return {
    id: `id-${index}`,
    role: index % 2 === 0 ? "assistant" : "user",
    content,
    createdAt: `2026-01-01T00:00:${String(index).padStart(2, "0")}Z`,
    commandLabel: "UIだけの情報",
  };
}

describe("AI conversation context", () => {
  it("introduces both deterministic guides and AI consultation", () => {
    const greeting = createConversationGreeting("ハイブリッド作品");

    expect(greeting.content).toContain("制作ガイド");
    expect(greeting.content).toContain("AI相談");
    expect(greeting.content).toContain("ハイブリッド作品");
  });

  it("keeps the latest turns in chronological order without UI metadata", () => {
    const context = buildAiConversationContext(
      Array.from({ length: AI_CONVERSATION_MAX_TURNS + 3 }, (_, index) =>
        message(index),
      ),
    );

    expect(context).toHaveLength(AI_CONVERSATION_MAX_TURNS);
    expect(context[0].content).toBe("message-3");
    expect(context.at(-1)?.content).toBe(`message-${AI_CONVERSATION_MAX_TURNS + 2}`);
    expect(context[0]).toEqual({ role: "user", content: "message-3" });
  });

  it("omits blank messages and stops before exceeding the character budget", () => {
    const chunk = "a".repeat(AI_CONVERSATION_MAX_CHARS / 2);
    const context = buildAiConversationContext([
      message(0, "old"),
      message(1, chunk),
      message(2, "   "),
      message(3, chunk),
    ]);

    expect(context).toEqual([
      { role: "user", content: chunk },
      { role: "user", content: chunk },
    ]);
    expect(context.reduce((total, turn) => total + turn.content.length, 0)).toBe(
      AI_CONVERSATION_MAX_CHARS,
    );
  });

  it("drops the oldest messages before the persisted history exceeds its byte budget", () => {
    const history = Array.from({ length: 70 }, (_, index) =>
      message(index, "あ".repeat(3_000)),
    );
    const trimmed = trimChatHistory(history);

    expect(trimmed.length).toBeLessThan(history.length);
    expect(trimmed.at(-1)?.id).toBe("id-69");
    expect(new TextEncoder().encode(JSON.stringify(trimmed)).length).toBeLessThan(
      CHAT_HISTORY_MAX_BYTES,
    );
  });
});
