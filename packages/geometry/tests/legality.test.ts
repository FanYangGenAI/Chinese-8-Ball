import { describe, expect, it } from "vitest";
import {
  checkLayoutLegality,
  isBallOnTable,
  isFrozenToRail,
  pathClearanceMm,
} from "../src/legality.js";
import { DEFAULT_TABLE } from "../src/table.js";

describe("layout legality", () => {
  it("accepts a reachable straight shot on the long axis", () => {
    const result = checkLayoutLegality({
      cueCenter: { x: 0, y: -400 },
      objectCenter: { x: 0, y: 0 },
      pocketId: "top-side",
    });
    expect(result.legal).toBe(true);
    expect(result.issues).toEqual([]);
  });

  it("rejects overlapping balls and an unreachable ghost ball", () => {
    const overlap = checkLayoutLegality({
      cueCenter: { x: 0, y: 0 },
      objectCenter: { x: 20, y: 0 },
      pocketId: "top-right",
    });
    expect(overlap.legal).toBe(false);
    expect(overlap.issues).toContain("balls-overlap");

    const ghostOff = checkLayoutLegality({
      cueCenter: { x: 0, y: 0 },
      objectCenter: { x: 0, y: 580 },
      pocketId: "bottom-side",
    });
    expect(ghostOff.legal).toBe(false);
    expect(ghostOff.issues).toContain("ghost-off-table");
  });

  it("does not treat a ball in front of the side pocket as frozen", () => {
    const objectCenter = { x: 0, y: 540 };
    expect(isBallOnTable(objectCenter)).toBe(true);
    const result = checkLayoutLegality({
      cueCenter: { x: 0, y: 200 },
      objectCenter,
      pocketId: "top-side",
    });
    expect(result.frozenToRail).toBe(false);
    expect(result.legal).toBe(true);
  });

  it("rejects a ball whose center is over the side-pocket slate cut", () => {
    expect(isBallOnTable({ x: 0, y: 600 })).toBe(false);
    const result = checkLayoutLegality({
      cueCenter: { x: 0, y: 200 },
      objectCenter: { x: 0, y: 600 },
      pocketId: "top-side",
    });
    expect(result.legal).toBe(false);
    expect(result.issues).toContain("object-off-table");
  });

  it("detects a ball frozen to a solid side cushion", () => {
    const frozenY = DEFAULT_TABLE.halfWidthMm - DEFAULT_TABLE.ballRadiusMm;
    const objectCenter = { x: 200, y: frozenY };
    expect(isFrozenToRail(objectCenter)).toBe(true);
    const result = checkLayoutLegality({
      cueCenter: { x: 200, y: 200 },
      objectCenter,
      pocketId: "top-side",
    });
    expect(result.frozenToRail).toBe(true);
    expect(result.issues).not.toContain("object-off-table");
  });

  it("rejects a cue path that cannot reach the ghost ball without leaving the table", () => {
    const result = checkLayoutLegality({
      cueCenter: { x: -1200, y: 580 },
      objectCenter: { x: 900, y: -500 },
      pocketId: "bottom-left",
    });
    expect(result.legal).toBe(false);
    expect(
      result.issues.includes("cue-path-blocked") ||
        result.issues.includes("ghost-off-table") ||
        result.issues.includes("first-contact-not-object"),
    ).toBe(true);
  });
});
