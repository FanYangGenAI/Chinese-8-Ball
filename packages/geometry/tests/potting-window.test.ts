import { describe, expect, it } from "vitest";
import { shotGeometry } from "../src/ghost-ball.js";
import { estimatePocketResult, pottingWindow } from "../src/potting-window.js";
import { pocketAimPoint } from "../src/pockets.js";
import { BALL_DIAMETER_MM, DEFAULT_TABLE } from "../src/index.js";
import { add, scale } from "../src/vec.js";

describe("jaw potting window", () => {
  it("keeps a straight side-pocket center shot inside the jaw window", () => {
    const objectCenter = { x: 0, y: 0 };
    const window = pottingWindow(objectCenter, "top-side");
    const shot = shotGeometry(objectCenter, pocketAimPoint("top-side"));
    expect(window).not.toBeNull();
    expect(shot).not.toBeNull();
    expect(Math.min(window!.mouthLeft.x, window!.mouthRight.x)).toBeLessThan(0);
    expect(Math.max(window!.mouthLeft.x, window!.mouthRight.x)).toBeGreaterThan(0);
  });

  it("puts the angled side-pocket window off the geometric pocket center", () => {
    const objectCenter = { x: 360, y: 80 };
    const window = pottingWindow(objectCenter, "top-side");
    expect(window).not.toBeNull();
    const mouthMin = Math.min(window!.mouthLeft.x, window!.mouthRight.x);
    const mouthMax = Math.max(window!.mouthLeft.x, window!.mouthRight.x);
    expect(mouthMin).toBeGreaterThan(0);
    expect(mouthMax).toBeGreaterThan(mouthMin);
  });

  it("pots a straight side-pocket estimate that follows the geometric ghost", () => {
    const objectCenter = { x: 0, y: 0 };
    const ghost = shotGeometry(objectCenter, pocketAimPoint("top-side"))!.ghostCenter;
    const result = estimatePocketResult({
      cueCenter: { x: 0, y: -400 },
      objectCenter,
      estimate: ghost,
      pocketId: "top-side",
      table: DEFAULT_TABLE,
    });
    expect(result.canPot).toBe(true);
    expect(result.kind).toBe("pot");
    expect(result.hitPoint).not.toBeNull();
  });

  it("does not treat the geometric center ghost as a guaranteed side-pocket pot", () => {
    const objectCenter = { x: 360, y: 80 };
    const geometricGhost = shotGeometry(
      objectCenter,
      pocketAimPoint("top-side"),
    )!.ghostCenter;
    const window = pottingWindow(objectCenter, "top-side")!;
    const windowGhost = add(
      objectCenter,
      scale(window.centerDirection, -BALL_DIAMETER_MM),
    );
    const cueCenter = { x: 620, y: -80 };
    const geometric = estimatePocketResult({
      cueCenter,
      objectCenter,
      estimate: geometricGhost,
      pocketId: "top-side",
    });
    const windowed = estimatePocketResult({
      cueCenter,
      objectCenter,
      estimate: windowGhost,
      pocketId: "top-side",
    });
    expect(geometric.canPot).toBe(false);
    expect(windowed.canPot).toBe(true);
  });

  it("rejects an estimate that misses the object ball", () => {
    const result = estimatePocketResult({
      cueCenter: { x: 0, y: -400 },
      objectCenter: { x: 0, y: 0 },
      estimate: { x: 180, y: -80 },
      pocketId: "top-side",
    });
    expect(result.canPot).toBe(false);
    expect(result.kind).toBe("miss-ball");
  });

  it("still reports a landing point when the object ball misses the pocket", () => {
    const objectCenter = { x: -180, y: 280 };
    const ghost = shotGeometry(objectCenter, pocketAimPoint("top-side"))!.ghostCenter;
    const result = estimatePocketResult({
      cueCenter: { x: ghost.x - 180, y: ghost.y - 260 },
      objectCenter,
      estimate: { x: ghost.x + 28, y: ghost.y },
      pocketId: "top-side",
    });
    expect(result.kind).not.toBe("miss-ball");
    expect(result.canPot).toBe(false);
    expect(result.hitPoint).not.toBeNull();
  });
});
