import type { TableConfig } from "./table.js";
import type { JawCircle, PocketGeometry, PocketId, PocketKind } from "./pockets.js";
import type { Vec2 } from "./vec.js";

export type PocketJawTemplate = {
  kind: PocketKind;
  mouthWidthMm: number;
  jawRadiusMm: number;
  jawCurveSource: "estimated" | "measured";
};

export type PocketProfile = {
  id: PocketId;
  kind: PocketKind;
  mouthWidthMm: number;
  jawRadiusMm: number;
  jawCurveSource: "estimated" | "measured";
  endpoints: readonly [Vec2, Vec2];
  aimPoint: Vec2;
  inwardNormal: Vec2;
  jaws: readonly [JawCircle, JawCircle];
  tangentPoints: readonly [Vec2, Vec2];
  mouthContour: Vec2[];
  jawArcs: readonly [Vec2[], Vec2[]];
};

const ARC_STEPS = 12;

export function pocketJawTemplate(table: TableConfig, kind: PocketKind): PocketJawTemplate {
  return {
    kind,
    mouthWidthMm: kind === "corner" ? table.cornerMouthWidthMm : table.sideMouthWidthMm,
    jawRadiusMm: kind === "corner" ? table.cornerJawRadiusMm : table.sideJawRadiusMm,
    jawCurveSource: table.jawCurveSource,
  };
}

export function pocketProfiles(table: TableConfig): PocketProfile[] {
  return [
    cornerProfile("top-right", 1, 1, table),
    cornerProfile("top-left", -1, 1, table),
    cornerProfile("bottom-right", 1, -1, table),
    cornerProfile("bottom-left", -1, -1, table),
    sideProfile("top-side", 1, table),
    sideProfile("bottom-side", -1, table),
  ];
}

export function pocketProfileById(id: PocketId, table: TableConfig): PocketProfile {
  const profile = pocketProfiles(table).find((item) => item.id === id);
  if (!profile) {
    throw new Error(`Unknown pocket id: ${id}`);
  }
  return profile;
}

export function geometryFromProfile(profile: PocketProfile): PocketGeometry {
  return {
    id: profile.id,
    kind: profile.kind,
    endpoints: profile.endpoints,
    aimPoint: profile.aimPoint,
    inwardNormal: profile.inwardNormal,
    jaws: profile.jaws,
  };
}

function cornerProfile(
  id: PocketId,
  signX: 1 | -1,
  signY: 1 | -1,
  table: TableConfig,
): PocketProfile {
  const template = pocketJawTemplate(table, "corner");
  const a = table.halfLengthMm;
  const b = table.halfWidthMm;
  const mouth = template.mouthWidthMm;
  const radius = template.jawRadiusMm;
  const diag = mouth / Math.SQRT2;
  const alongRailX = { x: signX * (a - diag), y: signY * b };
  const alongRailY = { x: signX * a, y: signY * (b - diag) };
  const openingCenter = {
    x: signX * (a - mouth / (2 * Math.SQRT2)),
    y: signY * (b - mouth / (2 * Math.SQRT2)),
  };
  const inwardNormal = { x: -signX / Math.SQRT2, y: -signY / Math.SQRT2 };
  const jaws: [JawCircle, JawCircle] = [
    { center: { x: alongRailX.x, y: alongRailX.y + signY * radius }, radiusMm: radius },
    { center: { x: alongRailY.x + signX * radius, y: alongRailY.y }, radiusMm: radius },
  ];
  const jawArcs: [Vec2[], Vec2[]] = [
    sampleJawArc(jaws[0], alongRailX, { x: signX, y: 0 }, radius),
    sampleJawArc(jaws[1], alongRailY, { x: 0, y: signY }, radius),
  ];
  return {
    id,
    kind: "corner",
    mouthWidthMm: mouth,
    jawRadiusMm: radius,
    jawCurveSource: template.jawCurveSource,
    endpoints: [alongRailX, alongRailY],
    aimPoint: {
      x: openingCenter.x + inwardNormal.x * table.cornerAimInsetMm,
      y: openingCenter.y + inwardNormal.y * table.cornerAimInsetMm,
    },
    inwardNormal,
    jaws,
    tangentPoints: [alongRailX, alongRailY],
    mouthContour: joinMouthContour(jawArcs, openingCenter, mouth, {
      x: openingCenter.x - inwardNormal.x * (mouth / 2),
      y: openingCenter.y - inwardNormal.y * (mouth / 2),
    }),
    jawArcs,
  };
}

function sideProfile(id: PocketId, signY: 1 | -1, table: TableConfig): PocketProfile {
  const template = pocketJawTemplate(table, "side");
  const b = table.halfWidthMm;
  const mouth = template.mouthWidthMm;
  const radius = template.jawRadiusMm;
  const halfMouth = mouth / 2;
  const left = { x: -halfMouth, y: signY * b };
  const right = { x: halfMouth, y: signY * b };
  const inwardNormal = { x: 0, y: -signY };
  const leftTangent = { x: left.x - radius, y: signY * b };
  const rightTangent = { x: right.x + radius, y: signY * b };
  const jaws: [JawCircle, JawCircle] = [
    { center: { x: leftTangent.x, y: signY * (b + radius) }, radiusMm: radius },
    { center: { x: rightTangent.x, y: signY * (b + radius) }, radiusMm: radius },
  ];
  const jawArcs: [Vec2[], Vec2[]] = [
    sampleJawArc(jaws[0], leftTangent, { x: 1, y: 0 }, radius),
    sampleJawArc(jaws[1], rightTangent, { x: -1, y: 0 }, radius),
  ];
  const openingCenter = { x: 0, y: signY * b };
  return {
    id,
    kind: "side",
    mouthWidthMm: mouth,
    jawRadiusMm: radius,
    jawCurveSource: template.jawCurveSource,
    endpoints: [left, right],
    aimPoint: {
      x: openingCenter.x + inwardNormal.x * table.sideAimInsetMm,
      y: openingCenter.y + inwardNormal.y * table.sideAimInsetMm,
    },
    inwardNormal,
    jaws,
    tangentPoints: [leftTangent, rightTangent],
    mouthContour: joinMouthContour(jawArcs, openingCenter, mouth, {
      x: 0,
      y: signY * (b + mouth / 2),
    }),
    jawArcs,
  };
}

function sampleJawArc(
  jaw: JawCircle,
  tangent: Vec2,
  towardMouth: Vec2,
  radius: number,
): Vec2[] {
  if (radius <= 0) {
    return [{ x: tangent.x, y: tangent.y }];
  }
  const start = Math.atan2(tangent.y - jaw.center.y, tangent.x - jaw.center.x);
  const mouthProbe = {
    x: tangent.x + towardMouth.x * radius,
    y: tangent.y + towardMouth.y * radius,
  };
  const ccwPoint = pointOnCircle(jaw.center, radius, start + Math.PI / 2);
  const cwPoint = pointOnCircle(jaw.center, radius, start - Math.PI / 2);
  const end =
    distanceSq(ccwPoint, mouthProbe) <= distanceSq(cwPoint, mouthProbe)
      ? start + Math.PI / 2
      : start - Math.PI / 2;
  return sampleArc(jaw.center, radius, start, end, ARC_STEPS);
}

function joinMouthContour(
  jawArcs: [Vec2[], Vec2[]],
  openingCenter: Vec2,
  mouth: number,
  back: Vec2,
): Vec2[] {
  const leftEnd = jawArcs[0][jawArcs[0].length - 1];
  const rightEnd = jawArcs[1][jawArcs[1].length - 1];
  return [
    ...jawArcs[0],
    ...sampleArc(openingCenter, mouth / 2, angleOf(openingCenter, leftEnd), angleOf(openingCenter, back), 8).slice(1),
    ...sampleArc(openingCenter, mouth / 2, angleOf(openingCenter, back), angleOf(openingCenter, rightEnd), 8).slice(1),
    ...[...jawArcs[1]].reverse().slice(1),
  ];
}

export function sampleArc(
  center: Vec2,
  radius: number,
  start: number,
  end: number,
  steps: number,
): Vec2[] {
  const points: Vec2[] = [];
  let sweep = end - start;
  while (sweep > Math.PI) {
    sweep -= Math.PI * 2;
  }
  while (sweep < -Math.PI) {
    sweep += Math.PI * 2;
  }
  for (let i = 0; i <= steps; i += 1) {
    points.push(pointOnCircle(center, radius, start + (sweep * i) / steps));
  }
  return points;
}

function pointOnCircle(center: Vec2, radius: number, angle: number): Vec2 {
  return {
    x: center.x + Math.cos(angle) * radius,
    y: center.y + Math.sin(angle) * radius,
  };
}

function angleOf(center: Vec2, point: Vec2): number {
  return Math.atan2(point.y - center.y, point.x - center.x);
}

function distanceSq(a: Vec2, b: Vec2): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}
