import { describe, expect, it } from "vitest";
import { explainShot, simulateStroke } from "../src/shot-sim.js";
import { applyThrow, DEFAULT_STROKE } from "../src/throw.js";
import { shotGeometry } from "../src/ghost-ball.js";
import { pocketAimPoint } from "../src/pockets.js";
import { expectClose } from "./helpers.js";

describe("post-reveal physics explanation", () => {
  it("keeps throw near zero on a straight medium stun shot", () => {
    const objectCenter = { x: 0, y: 0 };
    const pocket = pocketAimPoint("top-side");
    const ghost = shotGeometry(objectCenter, pocket)!.ghostCenter;
    const explained = explainShot({
      cueCenter: { x: 0, y: -400 },
      objectCenter,
      pocketId: "top-side",
    })!;
    expect(explained.trainingTruth).toBe("geometric-ghost-ball");
    expectClose(explained.defaultStroke.throwAngleDeg!, 0, 5);
    expect(explained.defaultStroke.pocketed).toBe(true);
    expect(ghost.x).toBeCloseTo(0);
  });

  it("throws a half-ball stun shot and reduces throw with follow or gearing", () => {
    const objectCenter = { x: 0, y: 0 };
    const pocket = pocketAimPoint("top-side");
    const shot = shotGeometry(objectCenter, pocket)!;
    const aim = { x: Math.sin((-30 * Math.PI) / 180), y: Math.cos((-30 * Math.PI) / 180) };
    const cueCenter = {
      x: shot.ghostCenter.x - 300 * aim.x,
      y: shot.ghostCenter.y - 300 * aim.y,
    };
    const stun = simulateStroke({
      cueCenter,
      objectCenter,
      aimTarget: shot.ghostCenter,
      pocketId: "top-side",
      stroke: DEFAULT_STROKE,
    });
    const follow = simulateStroke({
      cueCenter,
      objectCenter,
      aimTarget: shot.ghostCenter,
      pocketId: "top-side",
      stroke: { kind: "follow", speed: "medium", sidespin: 0, gearingOutside: false },
    });
    const gearing = simulateStroke({
      cueCenter,
      objectCenter,
      aimTarget: shot.ghostCenter,
      pocketId: "top-side",
      stroke: { kind: "stun", speed: "medium", sidespin: 0, gearingOutside: true },
    });
    expect(Math.abs(stun.throwAngleDeg!)).toBeGreaterThan(1);
    expect(Math.abs(follow.throwAngleDeg!)).toBeLessThan(Math.abs(stun.throwAngleDeg!));
    expectClose(gearing.throwAngleDeg!, 0, 5);
  });

  it("flips throw direction after a left-right mirror", () => {
    const n = { x: 0, y: 1 };
    const leftAim = { x: 0.5, y: 0.86602540378 };
    const rightAim = { x: -0.5, y: 0.86602540378 };
    const left = applyThrow(n, leftAim)!;
    const right = applyThrow(n, rightAim)!;
    expect(left.throwAngleDeg).toBeGreaterThan(0);
    expect(right.throwAngleDeg).toBeCloseTo(left.throwAngleDeg, 5);
    expect(left.direction.x).toBeCloseTo(-right.direction.x, 5);
  });
});
