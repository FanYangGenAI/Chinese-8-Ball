import { resolveRuntimeConfig, shotGeometry } from "@chinese-8-ball/geometry";
import { describe, expect, it } from "vitest";
import {
  constrainAngularEstimate,
  constrainRadialEstimate,
  nudgeAblationEstimate,
} from "../src/training/ablation";
import { layoutTruth } from "../src/training/layout-meta";
import { sceneVisibility } from "../src/training/visibility";
import { DEFAULT_LAYOUT } from "../src/training-layout";

describe("radial and angular ablation constraints", () => {
  const runtime = resolveRuntimeConfig({});
  const truth = layoutTruth(runtime, DEFAULT_LAYOUT, "custom");
  if (!truth) {
    throw new Error("default layout truth missing");
  }
  const shot = shotGeometry(DEFAULT_LAYOUT.object, truth.pocketAim, runtime.table);
  if (!shot) {
    throw new Error("default shot geometry missing");
  }

  it("keeps a radial estimate on the reverse potting line", () => {
    const raw = {
      x: truth.ghost.x + 18,
      y: truth.ghost.y - 11,
    };
    const constrained = constrainRadialEstimate(
      raw,
      DEFAULT_LAYOUT.object,
      shot.pottingDirection,
      runtime.table,
    );
    const fromObject = {
      x: constrained.x - DEFAULT_LAYOUT.object.x,
      y: constrained.y - DEFAULT_LAYOUT.object.y,
    };
    const cross =
      fromObject.x * shot.pottingDirection.y - fromObject.y * shot.pottingDirection.x;
    const along =
      fromObject.x * -shot.pottingDirection.x + fromObject.y * -shot.pottingDirection.y;
    expect(Math.abs(cross)).toBeLessThan(1e-6);
    expect(along).toBeGreaterThan(0);
    expect(
      Math.hypot(constrained.x - truth.ghost.x, constrained.y - truth.ghost.y),
    ).toBeGreaterThan(1);
  });

  it("locks an angular estimate on the far-side circle", () => {
    const raw = {
      x: DEFAULT_LAYOUT.object.x + shot.pottingDirection.x * 40,
      y: DEFAULT_LAYOUT.object.y + shot.pottingDirection.y * 40,
    };
    const constrained = constrainAngularEstimate(
      raw,
      DEFAULT_LAYOUT.object,
      shot.pottingDirection,
      runtime.table.ballDiameterMm,
    );
    const distance = Math.hypot(
      constrained.x - DEFAULT_LAYOUT.object.x,
      constrained.y - DEFAULT_LAYOUT.object.y,
    );
    const fromObject = {
      x: constrained.x - DEFAULT_LAYOUT.object.x,
      y: constrained.y - DEFAULT_LAYOUT.object.y,
    };
    const alongReverse =
      fromObject.x * -shot.pottingDirection.x + fromObject.y * -shot.pottingDirection.y;
    expect(distance).toBeCloseTo(runtime.table.ballDiameterMm, 6);
    expect(alongReverse).toBeGreaterThan(0);
    expect(
      Math.hypot(constrained.x - truth.ghost.x, constrained.y - truth.ghost.y),
    ).toBeGreaterThan(1);
  });

  it("nudges radial distance and angular heading independently", () => {
    const radial = nudgeAblationEstimate(
      truth.ghost,
      "ArrowDown",
      "radial",
      DEFAULT_LAYOUT.object,
      shot.pottingDirection,
      runtime.table.ballDiameterMm,
      runtime.table,
      5,
    );
    const radialDistance = Math.hypot(
      radial.x - DEFAULT_LAYOUT.object.x,
      radial.y - DEFAULT_LAYOUT.object.y,
    );
    expect(radialDistance).toBeCloseTo(runtime.table.ballDiameterMm - 5, 5);

    const angular = nudgeAblationEstimate(
      truth.ghost,
      "ArrowLeft",
      "angular",
      DEFAULT_LAYOUT.object,
      shot.pottingDirection,
      runtime.table.ballDiameterMm,
      runtime.table,
      5,
    );
    const angularDistance = Math.hypot(
      angular.x - DEFAULT_LAYOUT.object.x,
      angular.y - DEFAULT_LAYOUT.object.y,
    );
    expect(angularDistance).toBeCloseTo(runtime.table.ballDiameterMm, 6);
    expect(
      Math.hypot(angular.x - truth.ghost.x, angular.y - truth.ghost.y),
    ).toBeGreaterThan(4);
  });

  it("shows the radial guide without leaking the true ghost while answering", () => {
    const answering = sceneVisibility("observe", true, "practice-ghost", "radial");
    expect(answering.showTrueGhost).toBe(false);
    expect(answering.showHelpers).toBe(false);
    expect(answering.showPottingGuide).toBe(true);
    expect(answering.showDistanceCircle).toBe(false);
    expect(answering.showEstimateGhost).toBe(true);
    expect(answering.showBlindMarker).toBe(false);

    const radialCross = sceneVisibility("observe", true, "blind-marker", "radial");
    expect(radialCross.showEstimateGhost).toBe(false);
    expect(radialCross.showBlindMarker).toBe(true);
    expect(radialCross.showTrueGhost).toBe(false);

    const angular = sceneVisibility("observe", true, "practice-ghost", "angular");
    expect(angular.showTrueGhost).toBe(false);
    expect(angular.showHelpers).toBe(false);
    expect(angular.showPottingGuide).toBe(false);
    expect(angular.showDistanceCircle).toBe(true);
    expect(angular.showEstimateGhost).toBe(true);
  });
});
