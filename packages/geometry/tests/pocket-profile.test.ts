import { describe, expect, it } from "vitest";
import { pocketAimPoint } from "../src/pockets.js";
import { pocketProfileById, pocketProfiles } from "../src/pocket-profile.js";
import { DEFAULT_TABLE, resolveTableConfig } from "../src/table.js";
import { expectClose, expectVecClose } from "./helpers.js";

describe("shared pocket profiles", () => {
  it("keeps default aim points unchanged", () => {
    expectVecClose(pocketAimPoint("top-right"), { x: 1239.948, y: 599.948 });
    expectVecClose(pocketAimPoint("top-side"), { x: 0, y: 630 });
  });

  it("marks default jaw curves as estimated and keeps a 15 mm radius", () => {
    for (const profile of pocketProfiles(DEFAULT_TABLE)) {
      expect(profile.jawCurveSource).toBe("estimated");
      expect(profile.jawRadiusMm).toBe(15);
      expect(profile.mouthWidthMm).toBe(85);
    }
  });

  it("starts each jaw arc tangent to its rail", () => {
    const corner = pocketProfileById("top-right", DEFAULT_TABLE);
    expectVecClose(corner.jawArcs[0][0], corner.tangentPoints[0]);
    expectClose(corner.jaws[0].center.x, corner.tangentPoints[0].x);
    expectClose(
      Math.abs(corner.jaws[0].center.y - corner.tangentPoints[0].y),
      corner.jawRadiusMm,
    );

    const side = pocketProfileById("top-side", DEFAULT_TABLE);
    expectVecClose(side.jawArcs[0][0], side.tangentPoints[0]);
    expectClose(side.jaws[0].center.x, side.tangentPoints[0].x);
    expectClose(Math.abs(side.jaws[0].center.y - side.tangentPoints[0].y), side.jawRadiusMm);
  });

  it("does not move pocket solids when only aim inset changes", () => {
    const inset = resolveTableConfig({
      units: "mm",
      playing_surface: { length: 2540, width: 1260 },
      pockets: { mouth_width: 85, corner_aim_inset: 10, side_aim_inset: 8 },
    });
    const baseCorner = pocketProfileById("top-right", DEFAULT_TABLE);
    const insetCorner = pocketProfileById("top-right", inset);
    expectVecClose(insetCorner.endpoints[0], baseCorner.endpoints[0]);
    expectVecClose(insetCorner.jaws[0].center, baseCorner.jaws[0].center);
    expect(insetCorner.aimPoint.x).not.toBeCloseTo(baseCorner.aimPoint.x, 3);
  });
});
