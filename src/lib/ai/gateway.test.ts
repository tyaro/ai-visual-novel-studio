import { describe, expect, it } from "vitest";
import { sampleProject } from "../domain/sample-project";
import { assertAiProposal, BrowserAiGateway } from "./gateway";

describe("BrowserAiGateway", () => {
  it("returns a deterministic, unapplied Project Command proposal", async () => {
    const gateway = new BrowserAiGateway();
    const proposal = await gateway.generateProposal({
      provider: { type: "openai", model: "gpt-5.6-sol" },
      prompt: "主人公を『奏』にして",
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

  it("rejects asset commands and malformed envelopes at the trust boundary", () => {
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
