import { resolveRuntimeConfig } from "@chinese-8-ball/geometry";
import { describe, expect, it } from "vitest";
import {
  defaultNaturalYawDeg,
  naturalObservationLineDistances,
  type ViewState,
} from "../src/camera/observation";
import { DEFAULT_QUARTER_LAYOUT } from "../src/training-layout";

function defaultView(runtime: ReturnType<typeof resolveRuntimeConfig>): ViewState {
  return {
    mode: "natural",
    yawDeg: defaultNaturalYawDeg(),
    eyeHeightMm: runtime.player.eyeHeightMm,
    stanceDistanceMm: runtime.player.stanceDistanceToTableEdgeMm,
    leanMm: runtime.player.forwardLeanMm,
    fovDeg: runtime.display.fovDeg,
    clothHeightMm: runtime.table.clothFromFloorMm,
  };
}

describe("default natural observation", () => {
  it("keeps the default eye well off the aim line and potting line", () => {
    const runtime = resolveRuntimeConfig({});
    const distances = naturalObservationLineDistances(
      runtime,
      defaultView(runtime),
      DEFAULT_QUARTER_LAYOUT,
    );
    expect(distances.aimLineMm).toBeGreaterThan(400);
    expect(distances.pottingLineMm).toBeGreaterThan(400);
  });

  it("rejects the framing yaw that stood on the shot lines", () => {
    const runtime = resolveRuntimeConfig({});
    const distances = naturalObservationLineDistances(
      runtime,
      { ...defaultView(runtime), yawDeg: 28 },
      DEFAULT_QUARTER_LAYOUT,
    );
    expect(distances.aimLineMm).toBeLessThan(80);
    expect(distances.pottingLineMm).toBeLessThan(200);
  });
});
