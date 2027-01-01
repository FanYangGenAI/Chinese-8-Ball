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
import {
  DEFAULT_LAYOUT,
  PRESET_LAYOUTS,
  measuredCutSide,
  presetLabel,
} from "../src/training-layout";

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

function measuredSide(
  runtime: ReturnType<typeof resolveRuntimeConfig>,
  layout: { cue: { x: number; y: number }; object: { x: number; y: number }; pocketId: typeof DEFAULT_LAYOUT.pocketId },
) {
  const pocketAim =
    runtime.pockets.find((pocket) => pocket.id === layout.pocketId)?.aimPoint ??
    layout.object;
  const shot = shotGeometry(layout.object, pocketAim, runtime.table);
  if (!shot) {
    throw new Error("Missing shot geometry");
  }
  return measuredCutSide(layout.cue, shot.ghostCenter, shot.pottingDirection);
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

    const legality = checkLayoutLegality({
      cueCenter: DEFAULT_LAYOUT.cue,
      objectCenter: DEFAULT_LAYOUT.object,
      pocketId: DEFAULT_LAYOUT.pocketId,
      table: runtime.table,
    });
    expect(legality.legal, legality.issues.join(",")).toBe(true);
    expect(measuredCutAngle(runtime, DEFAULT_LAYOUT)).toBeGreaterThan(5.1);
    expect(measuredCutAngle(runtime, DEFAULT_LAYOUT)).toBeLessThan(6.3);
    expect(measuredSide(runtime, DEFAULT_LAYOUT)).toBe("left");
    expect(DEFAULT_LAYOUT.cutSide).toBe("left");
  });

  it("shows Chinese labels for every preset layout", () => {
    expect(PRESET_LAYOUTS.map((layout) => presetLabel(layout.id))).toEqual([
      "直线",
      "小角度",
      "半球",
      "薄切",
      "中袋",
      "目标球近库",
    ]);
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
      expect(measuredSide(runtime, layout), `${layout.id} side`).toBe(layout.cutSide);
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

    const frozenCues: Record<string, { x: number; y: number }> = {
      straight: { x: 131.4583202774715, y: -97.293263307041 },
      "small-angle": { x: 93.59260402054213, y: -227.2725602869796 },
      "half-ball": { x: -85.6484564449147, y: 8.020613222830804 },
      "thin-cut": { x: -157.44402462039926, y: 233.42720923801906 },
      "side-pocket": { x: -575.2172416618967, y: -137.12881642926655 },
      "object-near-rail": { x: 344.03932444386817, y: 309.88242093029186 },
    };
    for (const layout of PRESET_LAYOUTS) {
      const frozen = frozenCues[layout.id];
      expect(layout.cue.x, `${layout.id} cue.x`).toBeCloseTo(frozen.x, 6);
      expect(layout.cue.y, `${layout.id} cue.y`).toBeCloseTo(frozen.y, 6);
    }
  });
});
