import { describe, expect, it } from "vitest";
import {
  cutAngleDeg,
  firstContact,
  ghostBallCenter,
  shotGeometry,
} from "../src/ghost-ball.js";
import { pocketAimPoint } from "../src/pockets.js";
import { expectClose, expectVecClose } from "./helpers.js";

describe("ghost ball and contact", () => {
  it("places a straight-shot ghost ball directly behind the object ball", () => {
    const objectCenter = { x: 0, y: 0 };
    const pocketAim = { x: 400, y: 0 };
    const shot = shotGeometry(objectCenter, pocketAim);
    expect(shot).not.toBeNull();
    expectVecClose(shot!.ghostCenter, { x: -57.15, y: 0 });
    expectVecClose(shot!.contactPoint, { x: -28.575, y: 0 });
  });

  it("keeps the ghost ball independent of cue-ball position", () => {
    const objectCenter = { x: 200, y: 80 };
    const pocketAim = pocketAimPoint("top-right");
    const ghost = ghostBallCenter(objectCenter, pocketAim);
    expect(ghost).not.toBeNull();
    const ghostAgain = ghostBallCenter(objectCenter, pocketAim);
    expectVecClose(ghost!, ghostAgain!);
  });

  it("reports about 30 degrees for a half-ball cut", () => {
    const objectCenter = { x: 0, y: 0 };
    const pocketAim = { x: 500, y: 0 };
    const shot = shotGeometry(objectCenter, pocketAim)!;
    const aimRadians = (-30 * Math.PI) / 180;
    const cueCenter = {
      x: shot.ghostCenter.x - 300 * Math.cos(aimRadians),
      y: shot.ghostCenter.y - 300 * Math.sin(aimRadians),
    };
    const cut = cutAngleDeg(cueCenter, shot.ghostCenter, shot.pottingDirection);
    expect(cut).not.toBeNull();
    expectClose(cut!, 30, 2);
  });

  it("computes first contact, miss, graze, and degenerate aim", () => {
    const objectCenter = { x: 0, y: 0 };
    const hit = firstContact({ x: -200, y: 0 }, { x: 1, y: 0 }, objectCenter);
    expect(hit.kind).toBe("hit");
    expectVecClose(hit.cueCenter!, { x: -57.15, y: 0 });

    const miss = firstContact({ x: -200, y: 80 }, { x: 1, y: 0 }, objectCenter);
    expect(miss.kind).toBe("miss");
    expect(miss.objectDirection).toBeNull();

    const graze = firstContact(
      { x: -200, y: 57.15 },
      { x: 1, y: 0 },
      objectCenter,
    );
    expect(graze.kind).toBe("graze");

    const degenerate = firstContact(
      { x: -200, y: 0 },
      { x: 0, y: 0 },
      objectCenter,
    );
    expect(degenerate.kind).toBe("miss");
    expect(shotGeometry({ x: 10, y: 10 }, { x: 10, y: 10 })).toBeNull();
  });
});
