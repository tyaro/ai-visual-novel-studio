import { describe, expect, it } from "vitest";
import { createBlankProject } from "../domain/project";
import { sampleProject } from "../domain/sample-project";
import { assertAiProposal, BrowserAiGateway } from "./gateway";

describe("BrowserAiGateway", () => {
  it("returns a deterministic, unapplied Project Command proposal", async () => {
    const gateway = new BrowserAiGateway();
    const proposal = await gateway.generateProposal({
      provider: { type: "openai", model: "gpt-5.6-sol" },
      prompt: "主人公を『奏』にして",
      conversation: [
        { role: "assistant", content: "主人公の名前を教えてください。" },
      ],
      project: structuredClone(sampleProject),
    });

    expect(proposal.provider).toBe("browser-demo");
    expect(proposal.commands).toHaveLength(1);
    expect(proposal.commands[0]).toMatchObject({
      type: "character.upsert",
      payload: { name: "奏" },
    });
    expect(sampleProject.characters.some((character) => character.name === "奏")).toBe(false);
  });

  it("asks a follow-up question before changing an underspecified blank project", async () => {
    const proposal = await new BrowserAiGateway().generateProposal({
      provider: { type: "openai", model: "gpt-5.6-sol" },
      prompt: "学園恋愛ゲームを作りたい",
      conversation: [
        { role: "assistant", content: "どんな物語を作りたいですか？" },
      ],
      project: createBlankProject("会話テスト"),
    });

    expect(proposal.commands).toEqual([]);
    expect(proposal.summary).toContain("主人公");
  });

  it("rejects asset commands and malformed envelopes at the trust boundary", () => {
    expect(() =>
      assertAiProposal({
        provider: "guided-workflow",
        model: "spoofed",
        summary: "外部応答は固定ガイドを名乗れません。",
        commands: [],
      }),
    ).toThrowError();

    expect(() =>
      assertAiProposal({
        provider: "openai",
        model: "gpt-5.6-sol",
        summary: "架空アセットを追加",
        commands: [
          {
            type: "asset.upsert",
            payload: {
              id: "asset-fake",
              type: "background",
              name: "fake",
              relativePath: "assets/backgrounds/fake.png",
            },
          },
        ],
      }),
    ).toThrow();
  });
});
