import { describe, expect, it } from "vitest";
import sampleJson from "../../../examples/spring-memory-15min/project.json";
import { assertProject } from "../domain/schema";
import type { Project, RuntimeState } from "../domain/types";
import {
  advanceRuntime,
  chooseRuntimeChoice,
  completeRuntimeStage,
  createRuntimeState,
  getRuntimeFrame,
} from "./engine";

function playToEnding(
  project: Project,
  choose: (choiceIds: string[]) => string,
): { endingName: string | undefined; state: RuntimeState } {
  const started = createRuntimeState(project);
  if (!started.ok) throw new Error(started.error.message);
  let state = started.value;

  for (let step = 0; step < 500; step += 1) {
    const frame = getRuntimeFrame(project, state);
    if (!frame.ok) throw new Error(frame.error.message);
    if (frame.value.type === "end") {
      return { endingName: frame.value.endingName, state };
    }
    if (frame.value.type === "text") {
      const advanced = advanceRuntime(project, state);
      if (!advanced.ok) throw new Error(advanced.error.message);
      state = advanced.value;
      continue;
    }
    if (frame.value.type === "stage") {
      const completed = completeRuntimeStage(project, state);
      if (!completed.ok) throw new Error(completed.error.message);
      state = completed.value;
      continue;
    }
    const selectedId = choose(frame.value.choices.map((choice) => choice.id));
    const chosen = chooseRuntimeChoice(project, state, selectedId);
    if (!chosen.ok) throw new Error(chosen.error.message);
    state = chosen.value;
  }
  throw new Error("サンプル作品が500ステップ以内にEndingへ到達しませんでした。");
}

describe("約15分サンプル作品 E2E", () => {
  const project = assertProject(sampleJson);

  it("has enough story content for the MVP sample", () => {
    const textNodes = project.story.scenes.flatMap((scene) =>
      scene.nodes.filter((node) => node.type === "dialogue" || node.type === "narration"),
    );
    const characters = textNodes.reduce((total, node) => total + node.text.length, 0);
    const estimatedMinutes = characters / 260 + textNodes.length * 0.04;

    expect(project.story.scenes).toHaveLength(5);
    expect(textNodes.length).toBeGreaterThanOrEqual(45);
    expect(estimatedMinutes).toBeGreaterThanOrEqual(12);
    expect(estimatedMinutes).toBeLessThanOrEqual(20);
  });

  it("plays the memory route through the conditional True End", () => {
    const result = playToEnding(project, (choices) => {
      if (choices.includes("choice-library")) return "choice-library";
      if (choices.includes("choice-to-rooftop")) return "choice-to-rooftop";
      return "choice-promise";
    });

    expect(result.endingName).toBe("True End — 次のページで");
    expect(result.state.variables.memory).toBe(2);
    expect(result.state.variables.promiseFound).toBe(true);
  });

  it("plays the direct route while hiding the unavailable conditional choice", () => {
    let rooftopChoices: string[] = [];
    const result = playToEnding(project, (choices) => {
      if (choices.includes("choice-rooftop")) return "choice-rooftop";
      rooftopChoices = choices;
      return "choice-truth";
    });

    expect(rooftopChoices).toEqual(["choice-truth"]);
    expect(result.endingName).toBe("Open End — 春風の向こうへ");
    expect(result.state.variables.memory).toBe(0);
  });
});
