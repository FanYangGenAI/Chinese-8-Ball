import { checkLayoutLegality, resolveRuntimeConfig } from "@chinese-8-ball/geometry";
import { describe, expect, it } from "vitest";
import {
  defaultNaturalYawDeg,
  naturalObservationLineDistances,
  type ViewState,
} from "../src/camera/observation";
import { DEFAULT_LAYOUT, PRESET_LAYOUTS } from "../src/training-layout";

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
      DEFAULT_LAYOUT,
    );
    expect(distances.aimLineMm).toBeGreaterThan(400);
    expect(distances.pottingLineMm).toBeGreaterThan(400);
  });

  it("keeps every preset eye well off the aim line and potting line", () => {
    const runtime = resolveRuntimeConfig({});
    const view = defaultView(runtime);
    for (const layout of [DEFAULT_LAYOUT, ...PRESET_LAYOUTS]) {
      const legality = checkLayoutLegality({
        cueCenter: layout.cue,
        objectCenter: layout.object,
        pocketId: layout.pocketId,
        table: runtime.table,
      });
      expect(legality.legal, `${layout.id}: ${legality.issues.join(",")}`).toBe(true);
      const distances = naturalObservationLineDistances(runtime, view, layout);
      expect(distances.aimLineMm, `${layout.id} aim`).toBeGreaterThan(400);
      expect(distances.pottingLineMm, `${layout.id} pot`).toBeGreaterThan(400);
    }
  });
});
