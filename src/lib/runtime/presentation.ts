import type {
  AssetId,
  PortraitPosition,
  Project,
  RuntimeState,
} from "../domain/types";
import type { RuntimeFrame } from "./engine";

export interface ResolvedRuntimePortrait {
  characterId: string;
  characterName: string;
  expression: string;
  position: PortraitPosition;
  assetId?: AssetId;
}

export function resolveRuntimePortraits(
  project: Project,
  state: RuntimeState | null,
  frame: RuntimeFrame | null,
): ResolvedRuntimePortrait[] {
  if (!state) return [];
  if (state.presentation.portraits === undefined) {
    if (frame?.type !== "text" || !frame.characterId) return [];
    const character = project.characters.find(
      (candidate) => candidate.id === frame.characterId,
    );
    if (!character) return [];
    const portrait =
      character.portraits.find(
        (candidate) => candidate.expression === frame.expression,
      ) ?? character.portraits[0];
    return [{
      characterId: character.id,
      characterName: character.name,
      expression: portrait?.expression ?? frame.expression ?? "",
      position: "center",
      ...(portrait ? { assetId: portrait.assetId } : {}),
    }];
  }

  return state.presentation.portraits
    .map((portrait): ResolvedRuntimePortrait | null => {
      const character = project.characters.find(
        (candidate) => candidate.id === portrait.characterId,
      );
      if (!character) return null;
      const displayedExpression =
        frame?.type === "text" &&
        frame.characterId === character.id &&
        frame.expression &&
        character.portraits.some(
          (candidate) => candidate.expression === frame.expression,
        )
          ? frame.expression
          : portrait.expression;
      const registered = character.portraits.find(
        (candidate) => candidate.expression === displayedExpression,
      );
      return {
        characterId: character.id,
        characterName: character.name,
        expression: displayedExpression,
        position: portrait.position,
        ...(registered ? { assetId: registered.assetId } : {}),
      };
    })
    .filter(
      (portrait): portrait is ResolvedRuntimePortrait => portrait !== null,
    )
    .sort(
      (left, right) =>
        portraitPositionRank(left.position) -
        portraitPositionRank(right.position),
    );
}

function portraitPositionRank(position: PortraitPosition): number {
  return position === "left" ? 0 : position === "center" ? 1 : 2;
}
