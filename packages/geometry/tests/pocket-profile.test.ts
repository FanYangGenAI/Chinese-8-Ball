import { describe, expect, it } from "vitest";
import { pocketAimPoint } from "../src/pockets.js";
import {
  CUSHION_DEPTH_MM,
  leatherCapContour,
  offsetContourByNormal,
  pocketProfileById,
  pocketProfiles,
  renderNoseMatchesJawContour,
} from "../src/pocket-profile.js";
import {
  pointLiesOnContour,
  quarterCushionNosePaths,
  sampleCushionLoftSections,
  sweepJawsForProfile,
} from "../src/cushion-loft.js";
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
    expect(Math.abs(endTangent.x) / Math.hypot(endTangent.x, endTangent.y)).toBeLessThan(0.2);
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

  it("offsets the corner leather outer edge away from the cloth and squares both ends", () => {
    const corner = pocketProfileById("top-right", DEFAULT_TABLE);
    const clothSide = {
      x: corner.openingCenter.x + corner.inwardNormal.x * 80,
      y: corner.openingCenter.y + corner.inwardNormal.y * 80,
    };
    const endOutwards = [
      { x: 1, y: 0 },
      { x: 0, y: 1 },
    ] as const;
    const outer = offsetContourByNormal(
      corner.leatherContour,
      34,
      clothSide,
      endOutwards,
    );
    expect(outer).toHaveLength(corner.leatherContour.length);
    expectClose(outer[0].x, corner.leatherContour[0].x + 34);
    expectClose(outer[0].y, corner.leatherContour[0].y);
    expectClose(outer[outer.length - 1].x, corner.leatherContour[corner.leatherContour.length - 1].x);
    expectClose(outer[outer.length - 1].y, corner.leatherContour[corner.leatherContour.length - 1].y + 34);
    let maxStep = 0;
    for (let i = 0; i < outer.length; i += 1) {
      const inner = corner.leatherContour[i];
      expect(
        Math.hypot(outer[i].x - clothSide.x, outer[i].y - clothSide.y),
      ).toBeGreaterThan(Math.hypot(inner.x - clothSide.x, inner.y - clothSide.y) + 12);
      if (i > 0) {
        maxStep = Math.max(
          maxStep,
          Math.hypot(outer[i].x - outer[i - 1].x, outer[i].y - outer[i - 1].y),
        );
      }
    }
    expect(maxStep).toBeLessThan(12);
    const ring = leatherCapContour(corner.leatherContour, outer, endOutwards, 34);
    expect(ring.length).toBeGreaterThan(corner.leatherContour.length + outer.length);
    const start = corner.leatherContour[0];
    const end = corner.leatherContour[corner.leatherContour.length - 1];
    expect(Math.min(...ring.map((point) => point.y))).toBeGreaterThan(start.y - 8);
    expect(Math.min(...ring.map((point) => point.x))).toBeGreaterThan(end.x - 8);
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
