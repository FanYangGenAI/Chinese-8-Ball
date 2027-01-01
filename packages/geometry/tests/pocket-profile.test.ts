import { describe, expect, it } from "vitest";
import { pocketAimPoint } from "../src/pockets.js";
import {
  CUSHION_DEPTH_MM,
  compactClosedContour,
  contourSelfIntersects,
  cornerPocketGeometryLegal,
  offsetContourByNormal,
  offsetContourByNormalTapered,
  pocketProfileById,
  pocketProfiles,
  pointInPolygon,
  quarterRailOutlines,
  renderNoseMatchesJawContour,
  visualLeatherCapRing,
} from "../src/pocket-profile.js";
import {
  pointLiesOnContour,
  quarterCushionNosePaths,
  sampleCushionLoftSections,
  sweepJawsForProfile,
} from "../src/cushion-loft.js";
import { DEFAULT_TABLE, resolveTableConfig } from "../src/table.js";
import type { Vec2 } from "../src/vec.js";
import { expectClose, expectVecClose } from "./helpers.js";

function mirrorAcrossPocketAxis(point: Vec2, origin: Vec2, axis: Vec2): Vec2 {
  const mag = Math.hypot(axis.x, axis.y) || 1;
  const unit = { x: axis.x / mag, y: axis.y / mag };
  const rel = { x: point.x - origin.x, y: point.y - origin.y };
  const proj = rel.x * unit.x + rel.y * unit.y;
  return {
    x: origin.x + 2 * proj * unit.x - rel.x,
    y: origin.y + 2 * proj * unit.y - rel.y,
  };
}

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
    const baseSide = pocketProfileById("top-side", DEFAULT_TABLE);
    const insetSide = pocketProfileById("top-side", inset);
    expectVecClose(insetCorner.endpoints[0], baseCorner.endpoints[0]);
    expectVecClose(insetCorner.jaws[0].center, baseCorner.jaws[0].center);
    expectVecClose(insetCorner.openingCenter, baseCorner.openingCenter);
    expectVecClose(insetCorner.slateContour[0], baseCorner.slateContour[0]);
    expectVecClose(insetSide.leatherContour[4], baseSide.leatherContour[4]);
    expect(insetCorner.aimPoint.x).not.toBeCloseTo(baseCorner.aimPoint.x, 3);
  });

  it("keeps jaw-to-facing joins G0 continuous", () => {
    for (const profile of pocketProfiles(DEFAULT_TABLE)) {
      const jawEnd = profile.jawArcs[0][profile.jawArcs[0].length - 1];
      const join = profile.jawContour.find(
        (point) => Math.hypot(point.x - jawEnd.x, point.y - jawEnd.y) < 0.05,
      );
      expect(join).toBeDefined();
      expect(profile.slateCutSource).toBe("estimated");
      expect(profile.leatherCurveSource).toBe("estimated");
      expect(profile.slateCutRadiusMm).not.toBe(profile.mouthWidthMm / 2);
    }
  });

  it("keeps jaw-to-facing joins G1 continuous", () => {
    for (const profile of pocketProfiles(DEFAULT_TABLE)) {
      const jawEndIndex = profile.jawArcs[0].length - 1;
      const jawPrev = profile.jawArcs[0][jawEndIndex - 1];
      const jawEnd = profile.jawArcs[0][jawEndIndex];
      const jawCenter = profile.jaws[0].center;
      const radial = { x: jawEnd.x - jawCenter.x, y: jawEnd.y - jawCenter.y };
      const jawTangent = { x: -radial.y, y: radial.x };
      const travel = { x: jawEnd.x - jawPrev.x, y: jawEnd.y - jawPrev.y };
      const signedJaw =
        jawTangent.x * travel.x + jawTangent.y * travel.y < 0
          ? { x: -jawTangent.x, y: -jawTangent.y }
          : jawTangent;
      const joinIndex = profile.jawContour.findIndex(
        (point) => Math.hypot(point.x - jawEnd.x, point.y - jawEnd.y) < 0.05,
      );
      const joinNext = profile.jawContour[joinIndex + 1];
      const joinTangent = { x: joinNext.x - jawEnd.x, y: joinNext.y - jawEnd.y };
      const jawMag = Math.hypot(signedJaw.x, signedJaw.y);
      const joinMag = Math.hypot(joinTangent.x, joinTangent.y);
      const alignment =
        (signedJaw.x * joinTangent.x + signedJaw.y * joinTangent.y) / (jawMag * joinMag);
      expect(alignment).toBeGreaterThan(0.98);
    }
  });

  it("keeps slate cuts inside the bed and leather cuts on the rail", () => {
    const corner = pocketProfileById("top-right", DEFAULT_TABLE);
    const side = pocketProfileById("top-side", DEFAULT_TABLE);
    const cornerSlateMid = corner.slateContour[Math.floor(corner.slateContour.length / 2)];
    const cornerLeatherMid = corner.leatherContour[Math.floor(corner.leatherContour.length / 2)];
    const sideSlateMid = side.slateContour[Math.floor(side.slateContour.length / 2)];
    const sideLeatherMid = side.leatherContour[Math.floor(side.leatherContour.length / 2)];
    expect(cornerSlateMid.x).toBeLessThan(DEFAULT_TABLE.halfLengthMm);
    expect(cornerSlateMid.y).toBeLessThan(DEFAULT_TABLE.halfWidthMm);
    expect(
      cornerLeatherMid.x > DEFAULT_TABLE.halfLengthMm ||
        cornerLeatherMid.y > DEFAULT_TABLE.halfWidthMm,
    ).toBe(true);
    expect(sideSlateMid.y).toBeLessThan(DEFAULT_TABLE.halfWidthMm);
    expect(sideLeatherMid.y).toBeGreaterThan(DEFAULT_TABLE.halfWidthMm);
    expect(corner.leatherContour[0]).not.toEqual(corner.slateContour[0]);
  });

  it("keeps the corner leather curve on its lips with rail tangents", () => {
    const corner = pocketProfileById("top-right", DEFAULT_TABLE);
    const railY = DEFAULT_TABLE.halfWidthMm + CUSHION_DEPTH_MM;
    const railX = DEFAULT_TABLE.halfLengthMm + CUSHION_DEPTH_MM;
    const start = corner.leatherContour[0];
    const next = corner.leatherContour[1];
    const prev = corner.leatherContour[corner.leatherContour.length - 2];
    const end = corner.leatherContour[corner.leatherContour.length - 1];
    expectClose(start.x, railX);
    expectClose(end.y, railY);
    const startStep = Math.hypot(next.x - start.x, next.y - start.y);
    const endStep = Math.hypot(end.x - prev.x, end.y - prev.y);
    expect(startStep).toBeLessThan(16);
    expect(endStep).toBeLessThan(16);
    const startTangent = { x: next.x - start.x, y: next.y - start.y };
    const endTangent = { x: end.x - prev.x, y: end.y - prev.y };
    expect(Math.abs(startTangent.x) / Math.hypot(startTangent.x, startTangent.y)).toBeLessThan(0.2);
    expect(Math.abs(endTangent.y) / Math.hypot(endTangent.x, endTangent.y)).toBeLessThan(0.2);
  });

  it("builds the corner leather mouth as a compact pocket-axis semicircle", () => {
    const corner = pocketProfileById("top-right", DEFAULT_TABLE);
    const outward = { x: -corner.inwardNormal.x, y: -corner.inwardNormal.y };
    const center = {
      x: corner.openingCenter.x + outward.x * DEFAULT_TABLE.cornerLeatherCenterOffsetMm,
      y: corner.openingCenter.y + outward.y * DEFAULT_TABLE.cornerLeatherCenterOffsetMm,
    };
    const apex = corner.leatherContour.reduce((best, point) => {
      const depth =
        (point.x - corner.openingCenter.x) * outward.x +
        (point.y - corner.openingCenter.y) * outward.y;
      const bestDepth =
        (best.x - corner.openingCenter.x) * outward.x +
        (best.y - corner.openingCenter.y) * outward.y;
      return depth > bestDepth ? point : best;
    });
    const apexDepth =
      (apex.x - corner.openingCenter.x) * outward.x +
      (apex.y - corner.openingCenter.y) * outward.y;
    expect(apexDepth).toBeGreaterThan(86);
    expect(apexDepth).toBeLessThan(94);
    expect(
      Math.abs(
        Math.hypot(apex.x - center.x, apex.y - center.y) - DEFAULT_TABLE.cornerLeatherRadiusMm,
      ),
    ).toBeLessThan(1.5);

    let maxTurnDeg = 0;
    let maxTurnIndex = 0;
    for (let i = 1; i < corner.leatherContour.length - 1; i += 1) {
      const prev = corner.leatherContour[i - 1];
      const point = corner.leatherContour[i];
      const next = corner.leatherContour[i + 1];
      const ax = point.x - prev.x;
      const ay = point.y - prev.y;
      const bx = next.x - point.x;
      const by = next.y - point.y;
      const mag = Math.hypot(ax, ay) * Math.hypot(bx, by);
      const cosine = Math.min(1, Math.max(-1, (ax * bx + ay * by) / mag));
      const turn = (Math.acos(cosine) * 180) / Math.PI;
      if (turn > maxTurnDeg) {
        maxTurnDeg = turn;
        maxTurnIndex = i;
      }
    }
    expect(maxTurnDeg).toBeLessThan(16);
  });

  it("builds an independent corner leather outer arc without self-intersections", () => {
    const corner = pocketProfileById("top-right", DEFAULT_TABLE);
    const start = corner.leatherContour[0];
    const end = corner.leatherContour[corner.leatherContour.length - 1];
    expectClose(corner.leatherOuterContour[0].x, start.x + DEFAULT_TABLE.cornerLeatherEndWidthMm);
    expectClose(corner.leatherOuterContour[0].y, start.y);
    expectClose(
      corner.leatherOuterContour[corner.leatherOuterContour.length - 1].x,
      end.x,
    );
    expectClose(
      corner.leatherOuterContour[corner.leatherOuterContour.length - 1].y,
      end.y + DEFAULT_TABLE.cornerLeatherEndWidthMm,
    );
    expect(contourSelfIntersects(corner.leatherContour)).toBe(false);
    expect(contourSelfIntersects(corner.leatherOuterContour)).toBe(false);
    expect(contourSelfIntersects(corner.leatherCapRing, true)).toBe(false);
  });

  it("keeps mirrored corner leather joins within 0.05 mm", () => {
    const corner = pocketProfileById("top-right", DEFAULT_TABLE);
    const outward = { x: -corner.inwardNormal.x, y: -corner.inwardNormal.y };
    const joinCount = 33;
    let maxError = 0;
    for (let i = 0; i < joinCount; i += 1) {
      const left = corner.leatherContour[i];
      const right = corner.leatherContour[corner.leatherContour.length - 1 - i];
      const mirrored = mirrorAcrossPocketAxis(right, corner.openingCenter, outward);
      maxError = Math.max(maxError, Math.hypot(left.x - mirrored.x, left.y - mirrored.y));
    }
    expect(maxError).toBeLessThan(0.05);
  });

  it("mirrors all four corner pockets from the standard top-right profile", () => {
    const standard = pocketProfileById("top-right", DEFAULT_TABLE);
    const cases = [
      { id: "top-left" as const, signX: -1, signY: 1 },
      { id: "bottom-right" as const, signX: 1, signY: -1 },
      { id: "bottom-left" as const, signX: -1, signY: -1 },
    ];
    for (const item of cases) {
      const profile = pocketProfileById(item.id, DEFAULT_TABLE);
      expect(contourSelfIntersects(profile.leatherContour)).toBe(false);
      expect(contourSelfIntersects(profile.leatherOuterContour)).toBe(false);
      expect(contourSelfIntersects(profile.leatherCapRing, true)).toBe(false);
      for (let i = 0; i < standard.leatherCapRing.length; i += 1) {
        expectClose(profile.leatherCapRing[i].x, item.signX * standard.leatherCapRing[i].x);
        expectClose(profile.leatherCapRing[i].y, item.signY * standard.leatherCapRing[i].y);
      }
    }
  });

  it("keeps leather-to-rail seams continuous and removes the rectangular wood corner", () => {
    const corner = pocketProfileById("top-right", DEFAULT_TABLE);
    const side = pocketProfileById("top-side", DEFAULT_TABLE);
    const xMin = side.slateContour[side.slateContour.length - 1].x - 140;
    const rails = quarterRailOutlines(DEFAULT_TABLE, corner, side, xMin);
    expectVecClose(rails.longRail[1], corner.leatherSeams[0][0]);
    expectVecClose(rails.longRail[2], corner.leatherSeams[0][1]);
    expect(
      rails.shortRail.some(
        (point) =>
          Math.hypot(point.x - corner.leatherSeams[1][0].x, point.y - corner.leatherSeams[1][0].y) <
          0.05,
      ),
    ).toBe(true);
    expect(
      rails.shortRail.some(
        (point) =>
          Math.hypot(point.x - corner.leatherSeams[1][1].x, point.y - corner.leatherSeams[1][1].y) <
          0.05,
      ),
    ).toBe(true);
    const outerCorner = {
      x: DEFAULT_TABLE.halfLengthMm + (DEFAULT_TABLE.outerLengthMm - DEFAULT_TABLE.lengthMm) / 2 - 8,
      y: DEFAULT_TABLE.halfWidthMm + (DEFAULT_TABLE.outerWidthMm - DEFAULT_TABLE.widthMm) / 2 - 8,
    };
    expect(pointInPolygon(outerCorner, rails.longRail)).toBe(false);
    expect(pointInPolygon(outerCorner, rails.shortRail)).toBe(false);
    expect(pointInPolygon(outerCorner, corner.leatherCapRing)).toBe(false);
    const leatherCorner = corner.leatherOuterContour[Math.floor(corner.leatherOuterContour.length / 2)];
    const inwardLeather = {
      x: leatherCorner.x - 8,
      y: leatherCorner.y - 8,
    };
    expect(pointInPolygon(inwardLeather, corner.leatherCapRing)).toBe(true);
    const outerX =
      DEFAULT_TABLE.halfLengthMm + (DEFAULT_TABLE.outerLengthMm - DEFAULT_TABLE.lengthMm) / 2;
    const outerY =
      DEFAULT_TABLE.halfWidthMm + (DEFAULT_TABLE.outerWidthMm - DEFAULT_TABLE.widthMm) / 2;
    expect(
      rails.longRail.some(
        (point) =>
          Math.abs(point.x - outerX) < 0.2 &&
          point.y > corner.leatherSeams[0][0].y - 16 &&
          point.y < corner.leatherSeams[0][0].y,
      ),
    ).toBe(true);
    expect(
      rails.shortRail.some(
        (point) =>
          Math.abs(point.y - outerY) < 0.2 &&
          point.x < corner.leatherSeams[1][1].x &&
          point.x > corner.leatherSeams[1][1].x - 16,
      ),
    ).toBe(true);
  });

  it("keeps the tapered throat-cloth offset free of self-intersections", () => {
    const corner = pocketProfileById("top-right", DEFAULT_TABLE);
    const clothSide = {
      x: corner.openingCenter.x + corner.inwardNormal.x * 80,
      y: corner.openingCenter.y + corner.inwardNormal.y * 80,
    };
    const raw = offsetContourByNormal(corner.leatherContour, -7, clothSide);
    const tapered = offsetContourByNormalTapered(corner.leatherContour, -7, clothSide, 12);
    expect(contourSelfIntersects(tapered)).toBe(false);
    expect(Math.hypot(tapered[0].x - corner.leatherContour[0].x, tapered[0].y - corner.leatherContour[0].y)).toBeLessThan(0.05);
    expect(
      Math.hypot(
        tapered[tapered.length - 1].x - corner.leatherContour[corner.leatherContour.length - 1].x,
        tapered[tapered.length - 1].y - corner.leatherContour[corner.leatherContour.length - 1].y,
      ),
    ).toBeLessThan(0.05);
    expect(raw.length).toBe(tapered.length);
  });

  it("keeps visual leather fillets from changing the frozen inner contour", () => {
    const corner = pocketProfileById("top-right", DEFAULT_TABLE);
    const visual = visualLeatherCapRing(corner);
    expect(contourSelfIntersects(visual, true)).toBe(false);
    expect(corner.leatherContour[0].x).toBeCloseTo(1316, 5);
    expect(cornerPocketGeometryLegal(DEFAULT_TABLE)).toBe(true);
    const open = visual.slice(0, -1);
    for (let i = 0; i < open.length; i += 1) {
      const prev = open[(i - 1 + open.length) % open.length];
      const point = open[i];
      const next = open[(i + 1) % open.length];
      expect(Math.hypot(point.x - prev.x, point.y - prev.y)).toBeGreaterThanOrEqual(0.45);
      const area =
        Math.abs((point.x - prev.x) * (next.y - prev.y) - (point.y - prev.y) * (next.x - prev.x)) *
        0.5;
      expect(area).toBeGreaterThanOrEqual(0.04);
    }
    expect(compactClosedContour(visual).length).toBe(open.length);
  });

  it("closes the net mouth with slate, leather, and side transitions", () => {
    for (const id of ["top-right", "top-side"] as const) {
      const profile = pocketProfileById(id, DEFAULT_TABLE);
      const mouth = profile.netMouthContour;
      expect(mouth.length).toBeGreaterThan(
        profile.slateContour.length + profile.leatherContour.length + 8,
      );
      let maxStep = 0;
      for (let i = 1; i < mouth.length; i += 1) {
        maxStep = Math.max(
          maxStep,
          Math.hypot(mouth[i].x - mouth[i - 1].x, mouth[i].y - mouth[i - 1].y),
        );
      }
      expect(maxStep).toBeLessThan(16);
      expectVecClose(mouth[0], mouth[mouth.length - 1]);
      expect(mouth.some((point) => profile.slateContour.some((slate) => Math.hypot(slate.x - point.x, slate.y - point.y) < 0.05))).toBe(true);
      expect(mouth.some((point) => profile.leatherContour.some((leather) => Math.hypot(leather.x - point.x, leather.y - point.y) < 0.05))).toBe(true);
    }
  });

  it("keeps leather lips on the 46 mm cushion-back line", () => {
    const corner = pocketProfileById("top-right", DEFAULT_TABLE);
    const side = pocketProfileById("top-side", DEFAULT_TABLE);
    const railY = DEFAULT_TABLE.halfWidthMm + CUSHION_DEPTH_MM;
    const railX = DEFAULT_TABLE.halfLengthMm + CUSHION_DEPTH_MM;
    expectClose(side.leatherContour[0].y, railY);
    expectClose(side.leatherContour[side.leatherContour.length - 1].y, railY);
    expect(
      corner.leatherContour.some((point) => Math.abs(point.y - railY) < 0.05),
    ).toBe(true);
    expect(
      corner.leatherContour.some((point) => Math.abs(point.x - railX) < 0.05),
    ).toBe(true);
  });

  it("reports nominal mouth width separately from the narrowest clear width", () => {
    const corner = pocketProfileById("top-right", DEFAULT_TABLE);
    const side = pocketProfileById("top-side", DEFAULT_TABLE);
    expect(corner.mouthWidthMm).toBe(85);
    expect(side.mouthWidthMm).toBe(85);
    expectClose(corner.narrowestClearWidthMm, 76.213);
    expectClose(side.narrowestClearWidthMm, 85);
    expectVecClose(corner.aimPoint, { x: 1239.948, y: 599.948 });
    expectVecClose(side.aimPoint, { x: 0, y: 630 });
  });

  it("keeps the rendered jaw nose on jawContour and the loft back on the rail plane", () => {
    const corner = pocketProfileById("top-right", DEFAULT_TABLE);
    const side = pocketProfileById("top-side", DEFAULT_TABLE);
    expect(renderNoseMatchesJawContour(corner)).toBe(true);
    expect(renderNoseMatchesJawContour(side)).toBe(true);

    const xMin = side.slateContour[side.slateContour.length - 1].x - 140;
    const jaws = [...sweepJawsForProfile(corner), ...sweepJawsForProfile(side)];
    const railY = DEFAULT_TABLE.halfWidthMm + CUSHION_DEPTH_MM;
    const railX = DEFAULT_TABLE.halfLengthMm + CUSHION_DEPTH_MM;

    for (const rail of quarterCushionNosePaths(DEFAULT_TABLE, xMin)) {
      for (const point of rail.path) {
        const onJawArc =
          corner.jawArcs.some((arc) => pointLiesOnContour(point, arc)) ||
          side.jawArcs.some((arc) => pointLiesOnContour(point, arc));
        if (onJawArc) {
          expect(
            pointLiesOnContour(point, corner.jawContour) ||
              pointLiesOnContour(point, side.jawContour),
          ).toBe(true);
        }
      }
      const sections = sampleCushionLoftSections(
        rail.path,
        rail.outward,
        DEFAULT_TABLE,
        jaws,
      );
      for (const section of sections) {
        if (section.onJaw) {
          const onJawContour =
            pointLiesOnContour(section.nose, corner.jawContour) ||
            pointLiesOnContour(section.nose, side.jawContour);
          expect(onJawContour).toBe(true);
          expect(section.depthMm).toBeGreaterThan(28);
          expect(section.depthMm).toBeLessThanOrEqual(CUSHION_DEPTH_MM + 0.05);
        } else {
          expectClose(section.depthMm, CUSHION_DEPTH_MM);
        }
        if (Math.abs(rail.outward.y) >= Math.abs(rail.outward.x)) {
          expectClose(section.back.y, railY);
        } else {
          expectClose(section.back.x, railX);
        }
      }
    }
  });
});
