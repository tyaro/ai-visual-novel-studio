import { describe, expect, it } from "vitest";
import {
  captureRuntimeImageDecode,
  createRuntimeImageDecodeState,
  failRuntimeImageDecode,
  hasRuntimeImageDecodeFailed,
  loadRuntimeImageDecode,
  resetRuntimeImageDecode,
} from "./image-decode";

describe("runtime image decode state", () => {
  it("tracks failures per asset source and clears them on load", () => {
    let state = createRuntimeImageDecodeState();
    const broken = captureRuntimeImageDecode(
      state,
      "portrait-a",
      "data:image/png;base64,broken",
    );
    const replacement = captureRuntimeImageDecode(
      state,
      "portrait-a",
      "data:image/png;base64,replacement",
    );

    state = failRuntimeImageDecode(state, broken);
    expect(hasRuntimeImageDecodeFailed(state, broken)).toBe(true);
    expect(hasRuntimeImageDecodeFailed(state, replacement)).toBe(false);
    state = loadRuntimeImageDecode(state, broken);
    expect(hasRuntimeImageDecodeFailed(state, broken)).toBe(false);
  });

  it("ignores stale decode events after an asset-context reset", () => {
    let state = createRuntimeImageDecodeState();
    const stale = captureRuntimeImageDecode(
      state,
      "portrait-a",
      "data:image/png;base64,same",
    );
    state = resetRuntimeImageDecode(state);
    const current = captureRuntimeImageDecode(
      state,
      "portrait-a",
      "data:image/png;base64,same",
    );

    state = failRuntimeImageDecode(state, stale);
    expect(hasRuntimeImageDecodeFailed(state, current)).toBe(false);
    state = failRuntimeImageDecode(state, current);
    expect(hasRuntimeImageDecodeFailed(state, current)).toBe(true);
  });
});
