export interface RuntimeImageDecodeState {
  generation: number;
  failedKeys: ReadonlySet<string>;
}

export interface RuntimeImageDecodeContext {
  generation: number;
  assetId: string;
  source: string;
}

export function createRuntimeImageDecodeState(): RuntimeImageDecodeState {
  return { generation: 0, failedKeys: new Set() };
}

export function captureRuntimeImageDecode(
  state: RuntimeImageDecodeState,
  assetId: string,
  source: string,
): RuntimeImageDecodeContext {
  return { generation: state.generation, assetId, source };
}

export function hasRuntimeImageDecodeFailed(
  state: RuntimeImageDecodeState,
  context: RuntimeImageDecodeContext,
): boolean {
  return (
    context.generation === state.generation &&
    state.failedKeys.has(imageDecodeKey(context))
  );
}

export function failRuntimeImageDecode(
  state: RuntimeImageDecodeState,
  context: RuntimeImageDecodeContext,
): RuntimeImageDecodeState {
  if (
    context.generation !== state.generation ||
    state.failedKeys.has(imageDecodeKey(context))
  ) {
    return state;
  }
  return {
    ...state,
    failedKeys: new Set([...state.failedKeys, imageDecodeKey(context)]),
  };
}

export function loadRuntimeImageDecode(
  state: RuntimeImageDecodeState,
  context: RuntimeImageDecodeContext,
): RuntimeImageDecodeState {
  if (
    context.generation !== state.generation ||
    !state.failedKeys.has(imageDecodeKey(context))
  ) {
    return state;
  }
  const failedKeys = new Set(state.failedKeys);
  failedKeys.delete(imageDecodeKey(context));
  return { ...state, failedKeys };
}

export function resetRuntimeImageDecode(
  state: RuntimeImageDecodeState,
): RuntimeImageDecodeState {
  return { generation: state.generation + 1, failedKeys: new Set() };
}

function imageDecodeKey(context: RuntimeImageDecodeContext): string {
  return `${context.assetId}\u0000${context.source}`;
}
