import { afterEach, describe, expect, it, vi } from "vitest";
import { createBlankProject } from "../domain/project";
import { sampleProject } from "../domain/sample-project";
import { assertAiProposal, BrowserAiGateway } from "./gateway";

describe("BrowserAiGateway", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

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

  it("fails only the first request in the one-shot fallback demo", async () => {
    vi.stubGlobal("window", {
      location: { search: "?aiFallbackDemo=once" },
    });
    const gateway = new BrowserAiGateway();
    const request = {
      provider: { type: "openai" as const, model: "gpt-5.6-sol" },
      prompt: "主人公を『奏』にして",
      conversation: [],
      project: structuredClone(sampleProject),
    };

    await expect(gateway.generateProposal(request)).rejects.toEqual({
      code: "AI_PROVIDER_UNAVAILABLE",
      message: "障害デモ: 外部AI Providerへ接続できません。",
    });
    await expect(gateway.generateProposal(request)).resolves.toMatchObject({
      provider: "browser-demo",
    });
  });

    it("accepts storyBibleContext without changing demo proposal logic", async () => {
      const gateway = new BrowserAiGateway();
      const proposal = await gateway.generateProposal({
        provider: { type: "openai", model: "gpt-5.6-sol" },
        prompt: "主人公を『奏』にして",
        conversation: [],
        project: structuredClone(sampleProject),
        storyBibleContext: {
          entries: [
            {
              id: "entry-world",
              category: "world",
              name: "学園",
              summary: "舞台",
              details: "",
              tags: [],
            },
          ],
          characterNotes: [],
          sceneNotes: [],
        },
      });

      expect(proposal.provider).toBe("browser-demo");
      expect(proposal.commands[0]).toMatchObject({
        type: "character.upsert",
        payload: { name: "奏" },
      });
    });

    it("accepts projectFocus without changing demo proposal logic", async () => {
      const gateway = new BrowserAiGateway();
      const proposal = await gateway.generateProposal({
        provider: { type: "openai", model: "gpt-5.6-sol" },
        prompt: "主人公を『奏』にして",
        conversation: [],
        project: structuredClone(sampleProject),
        projectFocus: {
          sceneIds: ["scene-prologue"],
          characterIds: [],
        },
      });

      expect(proposal.provider).toBe("browser-demo");
      expect(proposal.commands[0]).toMatchObject({
        type: "character.upsert",
        payload: { name: "奏" },
      });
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
