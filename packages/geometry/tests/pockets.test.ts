import { describe, expect, it } from "vitest";
import { ghostBallCenter } from "../src/ghost-ball.js";
import { pocketById, pocketGeometries } from "../src/pockets.js";
import { DEFAULT_TABLE, resolveTableConfig } from "../src/table.js";
import { expectClose, expectVecClose } from "./helpers.js";

describe("pocket geometry A1", () => {
  it("uses opening-center aim points for the default table", () => {
    const pockets = Object.fromEntries(
      pocketGeometries().map((pocket) => [pocket.id, pocket.aimPoint]),
    );

    expectVecClose(pockets["top-right"], { x: 1239.948, y: 599.948 });
    expectVecClose(pockets["top-left"], { x: -1239.948, y: 599.948 });
    expectVecClose(pockets["bottom-right"], { x: 1239.948, y: -599.948 });
    expectVecClose(pockets["bottom-left"], { x: -1239.948, y: -599.948 });
    expectVecClose(pockets["top-side"], { x: 0, y: 630 });
    expectVecClose(pockets["bottom-side"], { x: 0, y: -630 });
  });

  it("keeps the four corners and two sides mirror-symmetric", () => {
    const topRight = pocketById("top-right").aimPoint;
    const topLeft = pocketById("top-left").aimPoint;
    const bottomRight = pocketById("bottom-right").aimPoint;
    expectClose(topLeft.x, -topRight.x);
    expectClose(topLeft.y, topRight.y);
    expectClose(bottomRight.x, topRight.x);
    expectClose(bottomRight.y, -topRight.y);
  });

  it("moves a positive inset along the inward normal", () => {
    const table = resolveTableConfig({
      units: "mm",
      playing_surface: { length: 2540, width: 1260 },
      pockets: { mouth_width: 85, corner_aim_inset: 10, side_aim_inset: 8 },
      balls: { diameter: 57.15 },
    });
    const corner = pocketById("top-right", table).aimPoint;
    const side = pocketById("top-side", table).aimPoint;
    expectClose(corner.x, 1239.948 - 10 / Math.SQRT2);
    expectClose(corner.y, 599.948 - 10 / Math.SQRT2);
    expectClose(side.x, 0);
    expectClose(side.y, 630 - 8);
  });

  it("shares the same endpoints used by the opening-center definition", () => {
    const pocket = pocketById("top-right", DEFAULT_TABLE);
    const mouth = DEFAULT_TABLE.pocketMouthWidthMm;
    expectVecClose(pocket.endpoints[0], {
      x: 1270 - mouth / Math.SQRT2,
      y: 630,
    });
    expectVecClose(pocket.endpoints[1], {
      x: 1270,
      y: 630 - mouth / Math.SQRT2,
    });
    expect(pocketGeometries()).toHaveLength(6);
  });

  it("matches the review ghost-ball result for object ball (900, 500) to the top-right pocket", () => {
    const ghost = ghostBallCenter({ x: 900, y: 500 }, pocketById("top-right").aimPoint);
    expect(ghost).not.toBeNull();
    expectVecClose(ghost!, { x: 845.171, y: 483.88 });
  });
});
