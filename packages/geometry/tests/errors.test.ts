import { describe, expect, it } from "vitest";
import {
  aimErrors,
  coreErrors,
  mirrorPoint,
  summarizeDirectionErrors,
} from "../src/errors.js";
import { shotGeometry } from "../src/ghost-ball.js";
import { expectClose, polarFromObject } from "./helpers.js";

const objectCenter = { x: 0, y: 0 };
const pocketAim = { x: 400, y: 0 };
const diameter = 57.15;

describe("aim errors", () => {
  it("has zero core error at the true ghost-ball center", () => {
    const ghost = shotGeometry(objectCenter, pocketAim)!.ghostCenter;
    const errors = coreErrors(ghost, objectCenter, pocketAim)!;
    expectClose(errors.positionErrorMm, 0);
    expectClose(errors.radialErrorMm, 0);
    expectClose(errors.tangentialErrorMm, 0);
    expectClose(errors.directionErrorDeg!, 0);
    expect(errors.judgedCorrect).toBe(true);
  });

  it("does not treat the reverse point as correct", () => {
    const errors = coreErrors({ x: 57.15, y: 0 }, objectCenter, pocketAim)!;
    expectClose(errors.positionErrorMm, 114.3);
    expectClose(errors.radialErrorMm, 0);
    expectClose(errors.tangentialErrorMm, 0);
    expectClose(Math.abs(errors.directionErrorDeg!), 180);
    expect(errors.judgedCorrect).toBe(false);
  });

  it("leaves direction angle undefined at the object-ball center", () => {
    const errors = coreErrors(objectCenter, objectCenter, pocketAim)!;
    expect(errors.directionErrorDeg).toBeNull();
    expect(errors.judgedCorrect).toBe(false);
    expectClose(errors.radialErrorMm, -diameter);
    const summary = summarizeDirectionErrors([errors.directionErrorDeg, 10, null]);
    expect(summary.count).toBe(1);
    expectClose(summary.meanDeg!, 10);
  });

  it("signs radial and tangential error", () => {
    const far = coreErrors({ x: -70, y: 0 }, objectCenter, pocketAim)!;
    const near = coreErrors({ x: -40, y: 0 }, objectCenter, pocketAim)!;
    const left = coreErrors({ x: -57.15, y: 6 }, objectCenter, pocketAim)!;
    const right = coreErrors({ x: -57.15, y: -6 }, objectCenter, pocketAim)!;
    expect(far.radialErrorMm).toBeGreaterThan(0);
    expect(near.radialErrorMm).toBeLessThan(0);
    expect(left.tangentialErrorMm).toBeGreaterThan(0);
    expect(right.tangentialErrorMm).toBeLessThan(0);
  });

  it("maps +10 degrees at 1.00D and 0.85D to the expected tangential errors", () => {
    const u = { x: 1, y: 0 };
    const full = polarFromObject(objectCenter, u, diameter, 10);
    const short = polarFromObject(objectCenter, u, 0.85 * diameter, 10);
    const fullErrors = coreErrors(full, objectCenter, pocketAim)!;
    const shortErrors = coreErrors(short, objectCenter, pocketAim)!;
    expectClose(fullErrors.directionErrorDeg!, 10, 2);
    expectClose(shortErrors.directionErrorDeg!, 10, 2);
    expectClose(fullErrors.tangentialErrorMm, 9.924, 2);
    expectClose(shortErrors.tangentialErrorMm, 8.435, 2);
  });

  it("keeps radial error and flips tangential error after a mirror", () => {
    const estimate = { x: -50, y: 8 };
    const original = coreErrors(estimate, objectCenter, pocketAim)!;
    const mirroredPocket = mirrorPoint(pocketAim);
    const mirrored = coreErrors(
      mirrorPoint(estimate),
      mirrorPoint(objectCenter),
      mirroredPocket,
    )!;
    expectClose(mirrored.radialErrorMm, original.radialErrorMm);
    expectClose(mirrored.tangentialErrorMm, -original.tangentialErrorMm);
  });

  it("classifies a miss separately and does not invent object or pocket errors", () => {
    const errors = aimErrors({
      estimate: { x: -80, y: 90 },
      objectCenter,
      pocketAim,
      cueCenter: { x: -250, y: 90 },
    })!;
    expect(errors.collision).toBe("miss");
    expect(errors.thickness.kind).toBe("miss");
    expect(errors.objectDirectionErrorDeg).toBeNull();
    expect(errors.pocketLateralDeviationMm).toBeNull();
  });
});
