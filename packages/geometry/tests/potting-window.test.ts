import { describe, expect, it } from "vitest";
import { shotGeometry } from "../src/ghost-ball.js";
import { estimatePocketResult, pottingWindow } from "../src/potting-window.js";
import { pocketAimPoint } from "../src/pockets.js";
import { BALL_DIAMETER_MM, DEFAULT_TABLE } from "../src/index.js";
import { add, distance, scale } from "../src/vec.js";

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

  it("keeps an angled side-pocket window open across a finite mouth interval", () => {
    const objectCenter = { x: 360, y: 80 };
    const window = pottingWindow(objectCenter, "top-side");
    expect(window).not.toBeNull();
    const mouthMin = Math.min(window!.mouthLeft.x, window!.mouthRight.x);
    const mouthMax = Math.max(window!.mouthLeft.x, window!.mouthRight.x);
    expect(mouthMax - mouthMin).toBeGreaterThan(8);
    expect(mouthMin).toBeGreaterThan(-42.5);
    expect(mouthMax).toBeLessThan(42.5);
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

  it("pots an angled side-pocket shot that stays inside the jaw window", () => {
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
    const outside = estimatePocketResult({
      cueCenter,
      objectCenter,
      estimate: { x: windowGhost.x + 36, y: windowGhost.y },
      pocketId: "top-side",
    });
    expect(geometric.canPot).toBe(true);
    expect(windowed.canPot).toBe(true);
    expect(outside.canPot).toBe(false);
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

  it("keeps a shallow corner-pocket window open and pots the geometric ghost", () => {
    const cueCenter = { x: -507.8694128643874, y: 120.85569135651996 };
    const objectCenter = { x: 376.85657709785255, y: -440.55258061510875 };
    const window = pottingWindow(objectCenter, "bottom-right");
    const ghost = shotGeometry(objectCenter, pocketAimPoint("bottom-right"))!.ghostCenter;
    const result = estimatePocketResult({
      cueCenter,
      objectCenter,
      estimate: ghost,
      pocketId: "bottom-right",
    });
    expect(window).not.toBeNull();
    expect(distance(window!.mouthLeft, window!.mouthRight)).toBeGreaterThan(8);
    expect(result.canPot).toBe(true);
    expect(result.kind).toBe("pot");
  });

  it("still rejects the 3.22 mm shallow-corner estimate that clips the bottom jaw", () => {
    const result = estimatePocketResult({
      cueCenter: { x: -507.8694128643874, y: 120.85569135651996 },
      objectCenter: { x: 376.85657709785255, y: -440.55258061510875 },
      estimate: { x: 323.708885740596, y: -431.20717272558153 },
      pocketId: "bottom-right",
    });
    expect(result.canPot).toBe(false);
    expect(result.kind).toBe("jaw");
    expect(result.hitPoint).not.toBeNull();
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
    expect(Math.abs(result.hitPoint!.x)).toBeLessThanOrEqual(DEFAULT_TABLE.halfLengthMm + 1);
    expect(Math.abs(result.hitPoint!.y)).toBeLessThanOrEqual(DEFAULT_TABLE.halfWidthMm + 1);
  });
});
