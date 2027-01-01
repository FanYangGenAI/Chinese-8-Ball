import {
  checkLayoutLegality,
  cutAngleDeg,
  resolveRuntimeConfig,
  shotGeometry,
} from "@chinese-8-ball/geometry";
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

function measuredCutAngle(
  runtime: ReturnType<typeof resolveRuntimeConfig>,
  layout: { cue: { x: number; y: number }; object: { x: number; y: number }; pocketId: typeof DEFAULT_LAYOUT.pocketId },
): number {
  const pocketAim =
    runtime.pockets.find((pocket) => pocket.id === layout.pocketId)?.aimPoint ??
    layout.object;
  const shot = shotGeometry(layout.object, pocketAim, runtime.table);
  if (!shot) {
    throw new Error("Missing shot geometry");
  }
  return cutAngleDeg(layout.cue, shot.ghostCenter, shot.pottingDirection) ?? Number.NaN;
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

  it("keeps every preset legal, on its named cut angle, and off the shot lines", () => {
    const runtime = resolveRuntimeConfig({});
    const view = defaultView(runtime);
    const sides = new Set(PRESET_LAYOUTS.map((layout) => layout.cutSide));
    expect(sides.has("left")).toBe(true);
    expect(sides.has("right")).toBe(true);

    for (const layout of PRESET_LAYOUTS) {
      const legality = checkLayoutLegality({
        cueCenter: layout.cue,
        objectCenter: layout.object,
        pocketId: layout.pocketId,
        table: runtime.table,
      });
      expect(legality.legal, `${layout.id}: ${legality.issues.join(",")}`).toBe(true);
      const cut = measuredCutAngle(runtime, layout);
      expect(cut, `${layout.id} cut`).toBeGreaterThan(layout.expectedCutAngleDeg - 0.6);
      expect(cut, `${layout.id} cut`).toBeLessThan(layout.expectedCutAngleDeg + 0.6);
      const distances = naturalObservationLineDistances(runtime, view, layout);
      expect(distances.aimLineMm, `${layout.id} aim`).toBeGreaterThan(400);
      expect(distances.pottingLineMm, `${layout.id} pot`).toBeGreaterThan(400);
    }

    const straight = PRESET_LAYOUTS.find((layout) => layout.id === "straight");
    const small = PRESET_LAYOUTS.find((layout) => layout.id === "small-angle");
    const half = PRESET_LAYOUTS.find((layout) => layout.id === "half-ball");
    const thin = PRESET_LAYOUTS.find((layout) => layout.id === "thin-cut");
    expect(measuredCutAngle(runtime, straight!)).toBeLessThan(1);
    expect(measuredCutAngle(runtime, small!)).toBeGreaterThanOrEqual(10);
    expect(measuredCutAngle(runtime, small!)).toBeLessThanOrEqual(15);
    expect(measuredCutAngle(runtime, half!)).toBeGreaterThan(28);
    expect(measuredCutAngle(runtime, half!)).toBeLessThan(32);
    expect(measuredCutAngle(runtime, thin!)).toBeGreaterThanOrEqual(55);
  });
});
