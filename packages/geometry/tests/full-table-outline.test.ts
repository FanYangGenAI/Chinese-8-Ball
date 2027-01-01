import { describe, expect, it } from "vitest";
import {
  contourSelfIntersects,
  DEFAULT_TABLE,
  fullClothOutline,
  fullCushionNosePaths,
  fullRailOutlines,
  pocketProfileById,
  pocketProfiles,
  pointInPolygon,
  pointLiesOnContour,
} from "../src/index.js";

describe("full table outlines", () => {
  it("builds one cloth outline that visits every pocket slate without self-intersection", () => {
    const outline = fullClothOutline(DEFAULT_TABLE);
    expect(contourSelfIntersects(outline, true)).toBe(false);
    expect(pointInPolygon({ x: 0, y: 0 }, outline)).toBe(true);
    for (const profile of pocketProfiles(DEFAULT_TABLE)) {
      for (const point of [profile.slateContour[0], profile.slateContour.at(-1)!]) {
        expect(pointLiesOnContour(point, outline, 0.2)).toBe(true);
      }
    }
  });

  it("builds six cushion nose paths that stay on each pocket jaw contour", () => {
    const rails = fullCushionNosePaths(DEFAULT_TABLE);
    expect(rails).toHaveLength(6);
    for (const profile of pocketProfiles(DEFAULT_TABLE)) {
      const jawPoints = rails.flatMap((rail) =>
        rail.path.filter((point) =>
          profile.jawArcs.some((arc) => pointLiesOnContour(point, arc, 0.2)),
        ),
      );
      expect(jawPoints.length).toBeGreaterThan(8);
      for (const point of jawPoints) {
        expect(pointLiesOnContour(point, profile.jawContour, 0.2)).toBe(true);
      }
    }
  });

  it("builds six wood rail pieces that do not overlap", () => {
    const rails = fullRailOutlines(DEFAULT_TABLE);
    expect(rails.length).toBeGreaterThanOrEqual(12);
    for (const rail of rails) {
      expect(contourSelfIntersects(rail.points, true), rail.id).toBe(false);
      expect(rail.points.length).toBeGreaterThanOrEqual(4);
    }
    const samples = [
      { x: 700, y: 700 },
      { x: -700, y: 700 },
      { x: 700, y: -700 },
      { x: -700, y: -700 },
      { x: 1340, y: 0 },
      { x: -1340, y: 0 },
      { x: 0, y: 750 },
      { x: 0, y: -750 },
      { x: 1390, y: 750 },
      { x: -1390, y: 750 },
      { x: 1390, y: -750 },
      { x: -1390, y: -750 },
    ];
    for (const sample of samples) {
      const hits = rails.filter((rail) => pointInPolygon(sample, rail.points));
      expect(hits.length, `${sample.x},${sample.y}`).toBe(1);
    }
    const topRight = pocketProfileById("top-right", DEFAULT_TABLE);
    expect(topRight.leatherSeams[1][0].y).toBeGreaterThan(DEFAULT_TABLE.halfWidthMm);
  });
});
