import { describe, expect, it } from "vitest";
import {
  dequeuePracticeTrial,
  enqueuePracticeTrial,
  flushPracticeQueue,
} from "../src/training/practice-queue";
import type { PersistTrial } from "../src/training/persist";

function trial(index: number): PersistTrial {
  return {
    id: `trial-${index}`,
    sessionId: "session",
    trialIndex: index,
    layoutId: `layout-${index}`,
    distanceBand: "near",
    pocketId: "top-right",
    cutSide: "left",
    cueX: 0,
    cueY: 0,
    objectX: 1,
    objectY: 1,
    ghostX: 2,
    ghostY: 2,
    estimateX: 3,
    estimateY: 3,
    cueObjectDistanceMm: 400,
    objectPocketDistanceMm: 800,
    cutAngleDeg: 12,
    positionErrorMm: 4,
    radialErrorMm: 1,
    tangentialErrorMm: -1,
    directionErrorDeg: 1,
    aimDirectionErrorDeg: 1,
    thicknessKind: "hit",
    thicknessDelta: 0.01,
    withinThreshold: true,
    elapsedMs: 1200,
    addressEyeHeightMm: 1582,
    addressEyeX: 0,
    addressEyeY: 0,
    addressEyeZ: 1582,
    startedAt: null,
    confirmedAt: null,
    firstEstimateX: null,
    firstEstimateY: null,
    firstPlacedAt: null,
    nudgeCount: null,
    placementCount: null,
    observeMs: null,
    addressMs: null,
    minEyeHeightMm: null,
    crouchMs: null,
    yawSpanDeg: null,
    addressCount: null,
    confirmLookHeadingDeg: null,
    confirmLookPitchDeg: null,
    viewportWidth: null,
    viewportHeight: null,
    markerStyle: null,
    seenBefore: null,
    drawSeed: null,
  };
}

describe("practice persist queue", () => {
  it("keeps later trials after an earlier persist failure", async () => {
    let queue = enqueuePracticeTrial([], trial(0));
    queue = enqueuePracticeTrial(queue, trial(1));
    const posted: number[] = [];
    await expect(
      flushPracticeQueue({
        queue,
        ensureSession: async () => undefined,
        postTrial: async (item) => {
          posted.push(item.trialIndex);
          if (item.trialIndex === 0) {
            throw new Error("offline");
          }
        },
      }),
    ).rejects.toThrow("offline");
    expect(posted).toEqual([0]);
    expect(queue.map((item) => item.trialIndex)).toEqual([0, 1]);
  });

  it("removes only the successfully posted head", () => {
    const queue = enqueuePracticeTrial(enqueuePracticeTrial([], trial(0)), trial(1));
    expect(dequeuePracticeTrial(queue).map((item) => item.trialIndex)).toEqual([1]);
  });
});
