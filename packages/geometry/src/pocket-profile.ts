import type { TableConfig } from "./table.js";
import type { JawCircle, PocketGeometry, PocketId, PocketKind } from "./pockets.js";
import type { Vec2 } from "./vec.js";

export type CurveSource = "estimated" | "measured";

export type PocketJawTemplate = {
  kind: PocketKind;
  mouthWidthMm: number;
  jawRadiusMm: number;
  jawCurveSource: CurveSource;
};

export type PocketProfile = {
  id: PocketId;
  kind: PocketKind;
  mouthWidthMm: number;
  jawRadiusMm: number;
  jawCurveSource: CurveSource;
  slateCutRadiusMm: number;
  slateCutDepthMm: number;
  slateCutSource: CurveSource;
  leatherCurveSource: CurveSource;
  endpoints: readonly [Vec2, Vec2];
  openingCenter: Vec2;
  aimPoint: Vec2;
  inwardNormal: Vec2;
  jaws: readonly [JawCircle, JawCircle];
  tangentPoints: readonly [Vec2, Vec2];
  mouthContour: Vec2[];
  jawContour: Vec2[];
  slateContour: Vec2[];
  leatherContour: Vec2[];
  leatherOuterContour: Vec2[];
  leatherCapRing: Vec2[];
  leatherSeams: readonly [readonly [Vec2, Vec2], readonly [Vec2, Vec2]];
  netMouthContour: Vec2[];
  renderNoseContour: Vec2[];
  jawArcs: readonly [Vec2[], Vec2[]];
  narrowestClearWidthMm: number;
};

export const CUSHION_DEPTH_MM = 46;

const JAW_STEPS = 28;
const SLATE_STEPS = 28;
const LEATHER_STEPS = 28;
const JOIN_STEPS = 32;
const JOIN_HANDLE_MM = 12;
const LEATHER_RADIUS_EXTRA_MM = 10;
const SIDE_LEATHER_DEPTH_MM = 52;
const CORNER_LEATHER_JOIN_HANDLE_MM = 8;
const CORNER_LEATHER_ARC_STEPS = 36;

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

export function isCenterSupportedBySlate(center: Vec2, table: TableConfig): boolean {
  if (
    Math.abs(center.x) > table.halfLengthMm + 0.05 ||
    Math.abs(center.y) > table.halfWidthMm + 0.05
  ) {
    return false;
  }
  return pocketProfiles(table).every((profile) => !pointInPolygon(center, slateCutPolygon(profile, table)));
}

function cornerProfile(
  id: PocketId,
  signX: 1 | -1,
  signY: 1 | -1,
  table: TableConfig,
): PocketProfile {
  return mirrorCornerProfile(buildStandardCornerProfile(table), id, signX, signY);
}

function buildStandardCornerProfile(table: TableConfig): PocketProfile {
  const template = pocketJawTemplate(table, "corner");
  const a = table.halfLengthMm;
  const b = table.halfWidthMm;
  const mouth = template.mouthWidthMm;
  const radius = template.jawRadiusMm;
  const diag = mouth / Math.SQRT2;
  const alongRailX = { x: a - diag, y: b };
  const alongRailY = { x: a, y: b - diag };
  const openingCenter = {
    x: a - mouth / (2 * Math.SQRT2),
    y: b - mouth / (2 * Math.SQRT2),
  };
  const inwardNormal = { x: -1 / Math.SQRT2, y: -1 / Math.SQRT2 };
  const jaws: [JawCircle, JawCircle] = [
    { center: { x: alongRailX.x, y: alongRailX.y + radius }, radiusMm: radius },
    { center: { x: alongRailY.x + radius, y: alongRailY.y }, radiusMm: radius },
  ];
  const jawArcs: [Vec2[], Vec2[]] = [
    sampleJawArc(jaws[0], alongRailX, { x: 1, y: 0 }, radius),
    sampleJawArc(jaws[1], alongRailY, { x: 0, y: 1 }, radius),
  ];
  const slateRadius = table.cornerSlateCutRadiusMm;
  const slateDepth = table.cornerSlateCutDepthMm;
  const slateLips: [Vec2, Vec2] = [
    { x: a - slateRadius * Math.SQRT2, y: b },
    { x: a, y: b - slateRadius * Math.SQRT2 },
  ];
  const slateContour = samplePocketEllipse(
    openingCenter,
    inwardNormal,
    slateLips,
    slateRadius,
    slateDepth,
    SLATE_STEPS,
  );
  const jawContour = joinJawFacing(jawArcs, jaws, openingCenter, inwardNormal, mouth, radius);
  const leatherContour = sampleCornerLeatherCurve(
    openingCenter,
    inwardNormal,
    1,
    1,
    table,
    LEATHER_STEPS,
  );
  const leatherShell = buildCornerLeatherShell(
    leatherContour,
    table.cornerLeatherEndWidthMm,
    1,
    1,
  );
  return finishProfile({
    id: "top-right",
    kind: "corner",
    mouth,
    radius,
    table,
    endpoints: [alongRailX, alongRailY],
    openingCenter,
    inwardNormal,
    jaws,
    tangentPoints: [alongRailX, alongRailY],
    jawArcs,
    jawContour,
    slateContour,
    leatherContour,
    leatherOuterContour: leatherShell.outer,
    leatherCapRing: leatherShell.ring,
    leatherSeams: leatherShell.seams,
    aimInsetMm: table.cornerAimInsetMm,
  });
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
  const slateRadius = table.sideSlateCutRadiusMm;
  const slateDepth = table.sideSlateCutDepthMm;
  const slateLips: [Vec2, Vec2] = [
    { x: -slateRadius, y: signY * b },
    { x: slateRadius, y: signY * b },
  ];
  const slateContour = samplePocketEllipse(
    openingCenter,
    inwardNormal,
    slateLips,
    slateRadius,
    slateDepth,
    SLATE_STEPS,
  );
  const jawContour = joinJawFacing(jawArcs, jaws, openingCenter, inwardNormal, mouth, radius);
  const leatherRadius = slateRadius + LEATHER_RADIUS_EXTRA_MM;
  const railInner = signY * (b + CUSHION_DEPTH_MM);
  const leatherLips: [Vec2, Vec2] = [
    { x: -leatherRadius, y: railInner },
    { x: leatherRadius, y: railInner },
  ];
  const leatherContour = samplePocketEllipse(
    { x: 0, y: railInner },
    { x: -inwardNormal.x, y: -inwardNormal.y },
    leatherLips,
    leatherRadius,
    SIDE_LEATHER_DEPTH_MM,
    LEATHER_STEPS,
  );
  const leatherOuterContour = offsetContourByNormal(leatherContour, 34, openingCenter);
  return finishProfile({
    id,
    kind: "side",
    mouth,
    radius,
    table,
    endpoints: [left, right],
    openingCenter,
    inwardNormal,
    jaws,
    tangentPoints: [leftTangent, rightTangent],
    jawArcs,
    jawContour,
    slateContour,
    leatherContour,
    leatherOuterContour,
    leatherCapRing: [...leatherContour, ...[...leatherOuterContour].reverse()],
    leatherSeams: [
      [leatherContour[0], leatherOuterContour[0]],
      [
        leatherContour[leatherContour.length - 1],
        leatherOuterContour[leatherOuterContour.length - 1],
      ],
    ],
    aimInsetMm: table.sideAimInsetMm,
  });
}

function finishProfile(input: {
  id: PocketId;
  kind: PocketKind;
  mouth: number;
  radius: number;
  table: TableConfig;
  endpoints: readonly [Vec2, Vec2];
  openingCenter: Vec2;
  inwardNormal: Vec2;
  jaws: readonly [JawCircle, JawCircle];
  tangentPoints: readonly [Vec2, Vec2];
  jawArcs: readonly [Vec2[], Vec2[]];
  jawContour: Vec2[];
  slateContour: Vec2[];
  leatherContour: Vec2[];
  leatherOuterContour: Vec2[];
  leatherCapRing: Vec2[];
  leatherSeams: readonly [readonly [Vec2, Vec2], readonly [Vec2, Vec2]];
  aimInsetMm: number;
}): PocketProfile {
  return {
    id: input.id,
    kind: input.kind,
    mouthWidthMm: input.mouth,
    jawRadiusMm: input.radius,
    jawCurveSource: input.table.jawCurveSource,
    slateCutRadiusMm: input.kind === "corner" ? input.table.cornerSlateCutRadiusMm : input.table.sideSlateCutRadiusMm,
    slateCutDepthMm: input.kind === "corner" ? input.table.cornerSlateCutDepthMm : input.table.sideSlateCutDepthMm,
    slateCutSource: input.table.slateCutSource,
    leatherCurveSource: input.table.slateCutSource,
    endpoints: input.endpoints,
    openingCenter: input.openingCenter,
    aimPoint: {
      x: input.openingCenter.x + input.inwardNormal.x * input.aimInsetMm,
      y: input.openingCenter.y + input.inwardNormal.y * input.aimInsetMm,
    },
    inwardNormal: input.inwardNormal,
    jaws: input.jaws,
    tangentPoints: input.tangentPoints,
    mouthContour: input.jawContour,
    jawContour: input.jawContour,
    slateContour: input.slateContour,
    leatherContour: input.leatherContour,
    leatherOuterContour: input.leatherOuterContour,
    leatherCapRing: input.leatherCapRing,
    leatherSeams: input.leatherSeams,
    netMouthContour: pocketNetMouth(input.slateContour, input.leatherContour),
    renderNoseContour: [...input.jawArcs[0], ...[...input.jawArcs[1]].reverse()],
    jawArcs: input.jawArcs,
    narrowestClearWidthMm: jawClearWidthMm(input.jaws),
  };
}

export function jawClearWidthMm(jaws: readonly [JawCircle, JawCircle]): number {
  const dx = jaws[1].center.x - jaws[0].center.x;
  const dy = jaws[1].center.y - jaws[0].center.y;
  return Math.hypot(dx, dy) - jaws[0].radiusMm - jaws[1].radiusMm;
}

export function pocketNetMouth(slateContour: Vec2[], leatherContour: Vec2[]): Vec2[] {
  const slateStart = slateContour[0];
  const slateEnd = slateContour[slateContour.length - 1];
  const leatherStart = leatherContour[0];
  const leatherEnd = leatherContour[leatherContour.length - 1];
  const slateEndToLeatherStart = distanceSq(slateEnd, leatherStart);
  const slateEndToLeatherEnd = distanceSq(slateEnd, leatherEnd);
  const leatherWalk =
    slateEndToLeatherStart <= slateEndToLeatherEnd
      ? leatherContour
      : [...leatherContour].reverse();
  const leatherWalkEnd = leatherWalk[leatherWalk.length - 1];
  return [
    ...slateContour,
    ...sampleOpenSegment(slateEnd, leatherWalk[0], 6),
    ...leatherWalk,
    ...sampleOpenSegment(leatherWalkEnd, slateStart, 6),
    { x: slateStart.x, y: slateStart.y },
  ];
}

function sampleOpenSegment(start: Vec2, end: Vec2, steps: number): Vec2[] {
  const points: Vec2[] = [];
  for (let i = 1; i < steps; i += 1) {
    const t = i / steps;
    points.push({
      x: start.x + (end.x - start.x) * t,
      y: start.y + (end.y - start.y) * t,
    });
  }
  return points;
}

export function renderNoseMatchesJawContour(profile: PocketProfile, toleranceMm = 0.05): boolean {
  return profile.jawArcs.every((arc) =>
    arc.every((point) =>
      profile.jawContour.some(
        (candidate) => Math.hypot(candidate.x - point.x, candidate.y - point.y) <= toleranceMm,
      ),
    ),
  );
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
  return sampleArc(jaw.center, radius, start, end, JAW_STEPS);
}

function joinJawFacing(
  jawArcs: [Vec2[], Vec2[]],
  jaws: readonly [JawCircle, JawCircle],
  openingCenter: Vec2,
  inwardNormal: Vec2,
  mouth: number,
  jawRadius: number,
): Vec2[] {
  const leftEnd = jawArcs[0][jawArcs[0].length - 1];
  const rightEnd = jawArcs[1][jawArcs[1].length - 1];
  const back = {
    x: openingCenter.x - inwardNormal.x * (mouth / 2 + jawRadius),
    y: openingCenter.y - inwardNormal.y * (mouth / 2 + jawRadius),
  };
  const facingTangent = normalize({ x: -inwardNormal.y, y: inwardNormal.x });
  const leftJoin = joinCubic(
    leftEnd,
    jawTravelTangent(jaws[0], jawArcs[0], true),
    back,
    facingTangent,
    JOIN_HANDLE_MM,
  );
  const reversedRight = [...jawArcs[1]].reverse();
  const rightJoin = joinCubic(
    back,
    facingTangent,
    rightEnd,
    jawTravelTangent(jaws[1], reversedRight, false),
    JOIN_HANDLE_MM,
  );
  return [
    ...jawArcs[0],
    ...leftJoin.slice(1),
    ...rightJoin.slice(1),
    ...[...jawArcs[1]].reverse().slice(1),
  ];
}

function sampleCornerLeatherCurve(
  openingCenter: Vec2,
  inwardNormal: Vec2,
  signX: 1 | -1,
  signY: 1 | -1,
  table: TableConfig,
  steps: number,
): Vec2[] {
  const outward = { x: -inwardNormal.x, y: -inwardNormal.y };
  const axisTangent = { x: outward.y, y: -outward.x };
  const radius = table.cornerLeatherRadiusMm;
  const center = {
    x: openingCenter.x + outward.x * table.cornerLeatherCenterOffsetMm,
    y: openingCenter.y + outward.y * table.cornerLeatherCenterOffsetMm,
  };
  const longEnd = {
    x: center.x + axisTangent.x * radius,
    y: center.y + axisTangent.y * radius,
  };
  const shortEnd = {
    x: center.x - axisTangent.x * radius,
    y: center.y - axisTangent.y * radius,
  };
  const railX = signX * (table.halfLengthMm + CUSHION_DEPTH_MM);
  const longLip = { x: railX, y: longEnd.y - signY * 18 };
  const railTangentLong = { x: 0, y: signY };
  const arcTangent = outward;
  const longJoin = joinCubic(
    longLip,
    railTangentLong,
    longEnd,
    arcTangent,
    CORNER_LEATHER_JOIN_HANDLE_MM,
  );
  const arc = sampleOutwardSemicircle(
    center,
    longEnd,
    shortEnd,
    outward,
    radius,
    Math.max(steps, CORNER_LEATHER_ARC_STEPS),
  );
  const shortJoin = [...longJoin]
    .reverse()
    .map((point) => mirrorAcrossPocketAxis(point, openingCenter, outward));
  return [...longJoin, ...arc.slice(1), ...shortJoin.slice(1)];
}

function mirrorAcrossPocketAxis(point: Vec2, origin: Vec2, axis: Vec2): Vec2 {
  const unit = normalize(axis);
  const rel = { x: point.x - origin.x, y: point.y - origin.y };
  const proj = rel.x * unit.x + rel.y * unit.y;
  return {
    x: origin.x + 2 * proj * unit.x - rel.x,
    y: origin.y + 2 * proj * unit.y - rel.y,
  };
}

function mirrorCornerProfile(
  standard: PocketProfile,
  id: PocketId,
  signX: 1 | -1,
  signY: 1 | -1,
): PocketProfile {
  if (signX === 1 && signY === 1) {
    return { ...standard, id };
  }
  const mirror = (point: Vec2): Vec2 => ({ x: signX * point.x, y: signY * point.y });
  const mirrorPath = (path: readonly Vec2[]): Vec2[] => path.map(mirror);
  const leatherContour = mirrorPath(standard.leatherContour);
  const leatherOuterContour = mirrorPath(standard.leatherOuterContour);
  const leatherCapRing = mirrorPath(standard.leatherCapRing);
  const slateContour = mirrorPath(standard.slateContour);
  return {
    ...standard,
    id,
    endpoints: [mirror(standard.endpoints[0]), mirror(standard.endpoints[1])],
    openingCenter: mirror(standard.openingCenter),
    aimPoint: mirror(standard.aimPoint),
    inwardNormal: mirror(standard.inwardNormal),
    jaws: [
      { center: mirror(standard.jaws[0].center), radiusMm: standard.jaws[0].radiusMm },
      { center: mirror(standard.jaws[1].center), radiusMm: standard.jaws[1].radiusMm },
    ],
    tangentPoints: [mirror(standard.tangentPoints[0]), mirror(standard.tangentPoints[1])],
    mouthContour: mirrorPath(standard.mouthContour),
    jawContour: mirrorPath(standard.jawContour),
    slateContour,
    leatherContour,
    leatherOuterContour,
    leatherCapRing,
    leatherSeams: [
      [mirror(standard.leatherSeams[0][0]), mirror(standard.leatherSeams[0][1])],
      [mirror(standard.leatherSeams[1][0]), mirror(standard.leatherSeams[1][1])],
    ],
    netMouthContour: pocketNetMouth(slateContour, leatherContour),
    renderNoseContour: mirrorPath(standard.renderNoseContour),
    jawArcs: [mirrorPath(standard.jawArcs[0]), mirrorPath(standard.jawArcs[1])],
  };
}

function buildCornerLeatherShell(
  inner: Vec2[],
  endWidthMm: number,
  signX: 1 | -1,
  signY: 1 | -1,
): {
  outer: Vec2[];
  ring: Vec2[];
  seams: readonly [readonly [Vec2, Vec2], readonly [Vec2, Vec2]];
} {
  const start = inner[0];
  const end = inner[inner.length - 1];
  const startOuter = { x: start.x + signX * endWidthMm, y: start.y };
  const endOuter = { x: end.x, y: end.y + signY * endWidthMm };
  const center = { x: end.x, y: start.y };
  const radius = Math.hypot(startOuter.x - center.x, startOuter.y - center.y);
  const outer = sampleCornerOuterArc(center, startOuter, endOuter, signX, signY, radius, 36);
  const ring = [...inner, endOuter, ...[...outer].reverse().slice(1), start];
  return {
    outer,
    ring,
    seams: [
      [start, startOuter],
      [end, endOuter],
    ],
  };
}

function sampleCornerOuterArc(
  center: Vec2,
  start: Vec2,
  end: Vec2,
  signX: 1 | -1,
  signY: 1 | -1,
  radius: number,
  steps: number,
): Vec2[] {
  const startAngle = Math.atan2(start.y - center.y, start.x - center.x);
  const endAngle = Math.atan2(end.y - center.y, end.x - center.x);
  const midAngle = Math.atan2(signY, signX);
  let sweep = endAngle - startAngle;
  while (sweep > Math.PI) {
    sweep -= Math.PI * 2;
  }
  while (sweep < -Math.PI) {
    sweep += Math.PI * 2;
  }
  const midFromStart = normalizeAngle(midAngle - startAngle);
  if (sweep >= 0 && (midFromStart < 0 || midFromStart > sweep)) {
    sweep -= Math.PI * 2;
  } else if (sweep < 0 && (midFromStart > 0 || midFromStart < sweep)) {
    sweep += Math.PI * 2;
  }
  const points: Vec2[] = [];
  for (let i = 0; i <= steps; i += 1) {
    points.push(pointOnCircle(center, radius, startAngle + (sweep * i) / steps));
  }
  points[0] = { x: start.x, y: start.y };
  points[points.length - 1] = { x: end.x, y: end.y };
  return points;
}

function normalizeAngle(angle: number): number {
  let value = angle;
  while (value > Math.PI) {
    value -= Math.PI * 2;
  }
  while (value < -Math.PI) {
    value += Math.PI * 2;
  }
  return value;
}

export function contourSelfIntersects(path: readonly Vec2[], closed = false): boolean {
  const points =
    closed && path.length > 1 && distanceSq(path[0], path[path.length - 1]) < 1e-8
      ? path.slice(0, -1)
      : [...path];
  const count = points.length;
  const segmentCount = closed ? count : count - 1;
  for (let i = 0; i < segmentCount; i += 1) {
    const a1 = points[i];
    const a2 = points[(i + 1) % count];
    for (let j = i + 1; j < segmentCount; j += 1) {
      if (Math.abs(i - j) <= 1 || (closed && i === 0 && j === segmentCount - 1)) {
        continue;
      }
      const b1 = points[j];
      const b2 = points[(j + 1) % count];
      if (segmentsIntersect(a1, a2, b1, b2)) {
        return true;
      }
    }
  }
  return false;
}

export function quarterRailOutlines(
  table: TableConfig,
  corner: PocketProfile,
  side: PocketProfile,
  xMin: number,
): { longRail: Vec2[]; shortRail: Vec2[] } {
  const railX = Math.max((table.outerLengthMm - table.lengthMm) / 2, 80);
  const railY = Math.max((table.outerWidthMm - table.widthMm) / 2, 80);
  const innerX = table.halfLengthMm + CUSHION_DEPTH_MM;
  const innerY = table.halfWidthMm + CUSHION_DEPTH_MM;
  const outerX = table.halfLengthMm + railX;
  const outerY = table.halfWidthMm + railY;
  const longSeam = corner.leatherSeams[0];
  const shortSeam = corner.leatherSeams[1];
  const stepRadius = 8;
  const longSeamY = longSeam[0].y;
  const longRail: Vec2[] = [
    { x: innerX, y: 0 },
    { x: longSeam[0].x, y: longSeam[0].y },
    { x: longSeam[1].x, y: longSeam[1].y },
  ];
  appendPoints(
    longRail,
    sampleArc(
      { x: outerX - stepRadius, y: longSeamY - stepRadius },
      stepRadius,
      Math.PI / 2,
      0,
      8,
    ),
  );
  longRail.push({ x: outerX, y: 0 });
  const shortRail: Vec2[] = [{ x: xMin, y: innerY }];
  appendPoints(
    shortRail,
    linePointsOpen({ x: xMin, y: innerY }, side.leatherContour[side.leatherContour.length - 1], 8),
  );
  appendPoints(shortRail, [...side.leatherContour].reverse());
  appendPoints(
    shortRail,
    linePointsOpen(side.leatherContour[0], { x: shortSeam[0].x, y: innerY }, 12),
  );
  shortRail.push({ x: shortSeam[1].x, y: shortSeam[1].y });
  appendPoints(
    shortRail,
    sampleArc(
      { x: shortSeam[1].x - stepRadius, y: outerY - stepRadius },
      stepRadius,
      0,
      Math.PI / 2,
      8,
    ),
  );
  shortRail.push({ x: xMin, y: outerY });
  return { longRail, shortRail };
}

export function fullClothOutline(table: TableConfig, underlapMm = 12): Vec2[] {
  const a = table.halfLengthMm;
  const b = table.halfWidthMm;
  const u = underlapMm;
  const topLeft = pocketProfileById("top-left", table);
  const topRight = pocketProfileById("top-right", table);
  const bottomRight = pocketProfileById("bottom-right", table);
  const bottomLeft = pocketProfileById("bottom-left", table);
  const topSide = pocketProfileById("top-side", table);
  const bottomSide = pocketProfileById("bottom-side", table);
  const tl = cornerSlateLips(topLeft);
  const tr = cornerSlateLips(topRight);
  const br = cornerSlateLips(bottomRight);
  const bl = cornerSlateLips(bottomLeft);
  const ts = sideSlateLips(topSide);
  const bs = sideSlateLips(bottomSide);
  const points: Vec2[] = [{ x: -a - u, y: bl.short.y }];
  appendPoints(points, linePointsOpen({ x: -a - u, y: bl.short.y }, { x: -a - u, y: tl.short.y }, 16));
  appendPoints(points, orientedContour(topLeft.slateContour, tl.short));
  appendPoints(points, [{ x: tl.long.x, y: b + u }]);
  appendPoints(points, linePointsOpen({ x: tl.long.x, y: b + u }, { x: ts.left.x, y: b + u }, 16));
  appendPoints(points, [ts.left]);
  appendPoints(points, orientedContour(topSide.slateContour, ts.left));
  appendPoints(points, [{ x: ts.right.x, y: b + u }]);
  appendPoints(points, linePointsOpen({ x: ts.right.x, y: b + u }, { x: tr.long.x, y: b + u }, 16));
  appendPoints(points, [tr.long]);
  appendPoints(points, orientedContour(topRight.slateContour, tr.long));
  appendPoints(points, [{ x: a + u, y: tr.short.y }]);
  appendPoints(points, linePointsOpen({ x: a + u, y: tr.short.y }, { x: a + u, y: br.short.y }, 16));
  appendPoints(points, [br.short]);
  appendPoints(points, orientedContour(bottomRight.slateContour, br.short));
  appendPoints(points, [{ x: br.long.x, y: -b - u }]);
  appendPoints(points, linePointsOpen({ x: br.long.x, y: -b - u }, { x: bs.right.x, y: -b - u }, 16));
  appendPoints(points, [bs.right]);
  appendPoints(points, orientedContour(bottomSide.slateContour, bs.right));
  appendPoints(points, [{ x: bs.left.x, y: -b - u }]);
  appendPoints(points, linePointsOpen({ x: bs.left.x, y: -b - u }, { x: bl.long.x, y: -b - u }, 16));
  appendPoints(points, [bl.long]);
  appendPoints(points, orientedContour(bottomLeft.slateContour, bl.long));
  appendPoints(points, [{ x: -a - u, y: bl.short.y }]);
  return points;
}

export type FullRailOutline = {
  id: string;
  grainAxis: "x" | "y";
  points: Vec2[];
};

export function fullRailOutlines(table: TableConfig): FullRailOutline[] {
  const railX = Math.max((table.outerLengthMm - table.lengthMm) / 2, 80);
  const railY = Math.max((table.outerWidthMm - table.widthMm) / 2, 80);
  const innerX = table.halfLengthMm + CUSHION_DEPTH_MM;
  const innerY = table.halfWidthMm + CUSHION_DEPTH_MM;
  const outerX = table.halfLengthMm + railX;
  const outerY = table.halfWidthMm + railY;
  const topRight = pocketProfileById("top-right", table);
  const topLeft = pocketProfileById("top-left", table);
  const bottomRight = pocketProfileById("bottom-right", table);
  const bottomLeft = pocketProfileById("bottom-left", table);
  const topSide = pocketProfileById("top-side", table);
  const bottomSide = pocketProfileById("bottom-side", table);
  return [
    {
      id: "long-top-left",
      grainAxis: "x",
      points: longRailPiece(table, topLeft, topSide, "left", innerY, outerY),
    },
    {
      id: "long-top-right",
      grainAxis: "x",
      points: longRailPiece(table, topRight, topSide, "right", innerY, outerY),
    },
    {
      id: "long-bottom-left",
      grainAxis: "x",
      points: longRailPiece(table, bottomLeft, bottomSide, "left", -innerY, -outerY),
    },
    {
      id: "long-bottom-right",
      grainAxis: "x",
      points: longRailPiece(table, bottomRight, bottomSide, "right", -innerY, -outerY),
    },
    {
      id: "short-left",
      grainAxis: "y",
      points: shortRailPiece(bottomLeft, topLeft, -innerX, -outerX),
    },
    {
      id: "short-right",
      grainAxis: "y",
      points: shortRailPiece(bottomRight, topRight, innerX, outerX),
    },
    {
      id: "side-top",
      grainAxis: "x",
      points: sideRailPiece(topSide, outerY),
    },
    {
      id: "side-bottom",
      grainAxis: "x",
      points: sideRailPiece(bottomSide, -outerY),
    },
    {
      id: "corner-top-right",
      grainAxis: "x",
      points: cornerRailPiece(topRight, outerX, outerY),
    },
    {
      id: "corner-top-left",
      grainAxis: "x",
      points: cornerRailPiece(topLeft, -outerX, outerY),
    },
    {
      id: "corner-bottom-right",
      grainAxis: "x",
      points: cornerRailPiece(bottomRight, outerX, -outerY),
    },
    {
      id: "corner-bottom-left",
      grainAxis: "x",
      points: cornerRailPiece(bottomLeft, -outerX, -outerY),
    },
  ];
}

export function pointInPolygon(point: Vec2, polygon: readonly Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const pi = polygon[i];
    const pj = polygon[j];
    const intersects =
      pi.y > point.y !== pj.y > point.y &&
      point.x < ((pj.x - pi.x) * (point.y - pi.y)) / (pj.y - pi.y + Number.EPSILON) + pi.x;
    if (intersects) {
      inside = !inside;
    }
  }
  return inside;
}

function linePointsOpen(start: Vec2, end: Vec2, steps: number): Vec2[] {
  const points: Vec2[] = [];
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    points.push({
      x: start.x + (end.x - start.x) * t,
      y: start.y + (end.y - start.y) * t,
    });
  }
  return points;
}

function cornerSlateLips(profile: PocketProfile): { short: Vec2; long: Vec2 } {
  const start = profile.slateContour[0];
  const end = profile.slateContour[profile.slateContour.length - 1];
  return Math.abs(start.x) >= Math.abs(end.x)
    ? { short: start, long: end }
    : { short: end, long: start };
}

function sideSlateLips(profile: PocketProfile): { left: Vec2; right: Vec2 } {
  const start = profile.slateContour[0];
  const end = profile.slateContour[profile.slateContour.length - 1];
  return start.x <= end.x ? { left: start, right: end } : { left: end, right: start };
}

function orientedContour(contour: readonly Vec2[], start: Vec2): Vec2[] {
  const first = contour[0];
  const last = contour[contour.length - 1];
  const startAtFirst =
    Math.hypot(first.x - start.x, first.y - start.y) <=
    Math.hypot(last.x - start.x, last.y - start.y);
  return startAtFirst ? [...contour] : [...contour].reverse();
}

function longRailPiece(
  _table: TableConfig,
  corner: PocketProfile,
  side: PocketProfile,
  cornerSide: "left" | "right",
  innerY: number,
  outerY: number,
): Vec2[] {
  const longSeam = corner.leatherSeams[1];
  const sideSeam = cornerSide === "right" ? side.leatherSeams[0] : side.leatherSeams[1];
  const points: Vec2[] = [];
  if (cornerSide === "right") {
    appendPoints(points, [
      { x: sideSeam[0].x, y: innerY },
      longSeam[0],
      longSeam[1],
      { x: longSeam[1].x, y: outerY },
      { x: sideSeam[1].x, y: outerY },
      sideSeam[1],
      sideSeam[0],
    ]);
  } else {
    appendPoints(points, [
      longSeam[0],
      longSeam[1],
      { x: longSeam[1].x, y: outerY },
      { x: sideSeam[1].x, y: outerY },
      sideSeam[1],
      sideSeam[0],
      { x: sideSeam[0].x, y: innerY },
    ]);
  }
  return points;
}

function sideRailPiece(side: PocketProfile, outerY: number): Vec2[] {
  const leftSeam = side.leatherSeams[1];
  const rightSeam = side.leatherSeams[0];
  const points: Vec2[] = [];
  appendPoints(points, [leftSeam[0]]);
  appendPoints(points, orientedContour(side.leatherContour, leftSeam[0]));
  appendPoints(points, [
    rightSeam[0],
    rightSeam[1],
    { x: rightSeam[1].x, y: outerY },
    { x: leftSeam[1].x, y: outerY },
    leftSeam[1],
  ]);
  return points;
}

function cornerRailPiece(corner: PocketProfile, outerX: number, outerY: number): Vec2[] {
  const shortSeam = corner.leatherSeams[0];
  const longSeam = corner.leatherSeams[1];
  const points: Vec2[] = [];
  appendPoints(points, [shortSeam[1]]);
  appendPoints(points, orientedContour(corner.leatherOuterContour, shortSeam[1]));
  appendPoints(points, [
    longSeam[1],
    { x: longSeam[1].x, y: outerY },
    { x: outerX, y: outerY },
    { x: outerX, y: shortSeam[1].y },
  ]);
  return points;
}

function shortRailPiece(
  bottom: PocketProfile,
  top: PocketProfile,
  innerX: number,
  outerX: number,
): Vec2[] {
  const bottomSeam = bottom.leatherSeams[0];
  const topSeam = top.leatherSeams[0];
  const points: Vec2[] = [];
  appendPoints(points, [
    { x: innerX, y: bottomSeam[0].y },
    { x: innerX, y: topSeam[0].y },
    topSeam[0],
    topSeam[1],
    { x: outerX, y: topSeam[1].y },
    { x: outerX, y: bottomSeam[1].y },
    bottomSeam[1],
    bottomSeam[0],
  ]);
  return points;
}

function segmentsIntersect(a1: Vec2, a2: Vec2, b1: Vec2, b2: Vec2): boolean {
  const d1 = cross(a2.x - a1.x, a2.y - a1.y, b1.x - a1.x, b1.y - a1.y);
  const d2 = cross(a2.x - a1.x, a2.y - a1.y, b2.x - a1.x, b2.y - a1.y);
  const d3 = cross(b2.x - b1.x, b2.y - b1.y, a1.x - b1.x, a1.y - b1.y);
  const d4 = cross(b2.x - b1.x, b2.y - b1.y, a2.x - b1.x, a2.y - b1.y);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

function cross(ax: number, ay: number, bx: number, by: number): number {
  return ax * by - ay * bx;
}

function sampleOutwardSemicircle(
  center: Vec2,
  start: Vec2,
  end: Vec2,
  outward: Vec2,
  radius: number,
  steps: number,
): Vec2[] {
  const startAngle = Math.atan2(start.y - center.y, start.x - center.x);
  const apexAngle = Math.atan2(outward.y, outward.x);
  let toApex = apexAngle - startAngle;
  while (toApex > Math.PI) {
    toApex -= Math.PI * 2;
  }
  while (toApex < -Math.PI) {
    toApex += Math.PI * 2;
  }
  const sweep = toApex >= 0 ? Math.PI : -Math.PI;
  const arc = sampleArc(center, radius, startAngle, startAngle + sweep, steps);
  const last = arc[arc.length - 1];
  if (distanceSq(last, end) > 0.25) {
    return sampleArc(center, radius, startAngle, startAngle - sweep, steps);
  }
  return arc;
}

export function offsetContourByNormalTapered(
  path: Vec2[],
  distanceMm: number,
  awayFrom: Vec2,
  taperMm: number,
): Vec2[] {
  if (path.length === 0) {
    return [];
  }
  const normals = consistentOutwardNormals(path, awayFrom);
  const lengths = [0];
  for (let i = 1; i < path.length; i += 1) {
    lengths.push(
      lengths[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y),
    );
  }
  const total = lengths[lengths.length - 1] || 1;
  return path.map((point, index) => {
    const fromStart = lengths[index];
    const fromEnd = total - lengths[index];
    const startBlend = smoothstep(Math.min(fromStart / Math.max(taperMm, 1e-6), 1));
    const endBlend = smoothstep(Math.min(fromEnd / Math.max(taperMm, 1e-6), 1));
    const scale = Math.min(startBlend, endBlend);
    return {
      x: point.x + normals[index].x * distanceMm * scale,
      y: point.y + normals[index].y * distanceMm * scale,
    };
  });
}

export function filletClosedContour(
  path: readonly Vec2[],
  radiusForIndex: (index: number, point: Vec2) => number,
): Vec2[] {
  const points =
    path.length > 1 && distanceSq(path[0], path[path.length - 1]) < 1e-8
      ? path.slice(0, -1)
      : [...path];
  if (points.length < 3) {
    return points.map((point) => ({ x: point.x, y: point.y }));
  }
  const result: Vec2[] = [];
  for (let i = 0; i < points.length; i += 1) {
    const prev = points[(i - 1 + points.length) % points.length];
    const point = points[i];
    const next = points[(i + 1) % points.length];
    const radius = radiusForIndex(i, point);
    const inVec = { x: point.x - prev.x, y: point.y - prev.y };
    const outVec = { x: next.x - point.x, y: next.y - point.y };
    const inLen = Math.hypot(inVec.x, inVec.y);
    const outLen = Math.hypot(outVec.x, outVec.y);
    const turn = Math.abs(
      Math.atan2(inVec.x * outVec.y - inVec.y * outVec.x, inVec.x * outVec.x + inVec.y * outVec.y),
    );
    if (radius < 0.4 || inLen < 1e-4 || outLen < 1e-4 || turn < 0.18) {
      appendPoints(result, [point]);
      continue;
    }
    const trim = Math.min(radius, inLen * 0.45, outLen * 0.45);
    const start = {
      x: point.x - (inVec.x / inLen) * trim,
      y: point.y - (inVec.y / inLen) * trim,
    };
    const end = {
      x: point.x + (outVec.x / outLen) * trim,
      y: point.y + (outVec.y / outLen) * trim,
    };
    appendPoints(result, [start]);
    for (let step = 1; step <= 5; step += 1) {
      const t = step / 6;
      const u = 1 - t;
      appendPoints(result, [
        {
          x: u * u * start.x + 2 * u * t * point.x + t * t * end.x,
          y: u * u * start.y + 2 * u * t * point.y + t * t * end.y,
        },
      ]);
    }
    appendPoints(result, [end]);
  }
  const cleaned = compactClosedContour(result, 0.45, 0.04);
  if (cleaned.length > 0) {
    cleaned.push({ x: cleaned[0].x, y: cleaned[0].y });
  }
  return cleaned;
}

export function compactClosedContour(
  path: readonly Vec2[],
  minDistanceMm = 0.45,
  minAreaMm2 = 0.04,
): Vec2[] {
  const open =
    path.length > 1 && distanceSq(path[0], path[path.length - 1]) < 1e-8
      ? path.slice(0, -1)
      : [...path];
  const spaced: Vec2[] = [];
  for (const point of open) {
    const prev = spaced[spaced.length - 1];
    if (!prev || Math.hypot(point.x - prev.x, point.y - prev.y) >= minDistanceMm) {
      spaced.push({ x: point.x, y: point.y });
    }
  }
  if (
    spaced.length > 2 &&
    Math.hypot(spaced[0].x - spaced[spaced.length - 1].x, spaced[0].y - spaced[spaced.length - 1].y) <
      minDistanceMm
  ) {
    spaced.pop();
  }
  let changed = true;
  while (changed && spaced.length > 3) {
    changed = false;
    for (let i = 0; i < spaced.length; i += 1) {
      const prev = spaced[(i - 1 + spaced.length) % spaced.length];
      const point = spaced[i];
      const next = spaced[(i + 1) % spaced.length];
      const area = Math.abs(
        (point.x - prev.x) * (next.y - prev.y) - (point.y - prev.y) * (next.x - prev.x),
      ) * 0.5;
      if (area < minAreaMm2) {
        spaced.splice(i, 1);
        changed = true;
        break;
      }
    }
  }
  return spaced;
}

export function visualLeatherCapRing(profile: PocketProfile): Vec2[] {
  return filletClosedContour(profile.leatherCapRing, (_index, point) => {
    const innerDistance = nearestPathDistance(point, profile.leatherContour);
    const outerDistance = nearestPathDistance(point, profile.leatherOuterContour);
    return outerDistance <= innerDistance ? 4 : 2.5;
  });
}

export function cornerPocketGeometryLegal(table: TableConfig): boolean {
  try {
    const profile = buildStandardCornerProfile(table);
    const clothSide = {
      x: profile.openingCenter.x + profile.inwardNormal.x * 80,
      y: profile.openingCenter.y + profile.inwardNormal.y * 80,
    };
    const throat = offsetContourByNormalTapered(profile.leatherContour, -7, clothSide, 12);
    return (
      !contourSelfIntersects(profile.leatherContour) &&
      !contourSelfIntersects(profile.leatherOuterContour) &&
      !contourSelfIntersects(profile.leatherCapRing, true) &&
      !contourSelfIntersects(throat)
    );
  } catch {
    return false;
  }
}

export function offsetContourByNormal(
  path: Vec2[],
  distanceMm: number,
  awayFrom: Vec2,
  endNormals?: readonly [Vec2, Vec2],
): Vec2[] {
  if (path.length === 0) {
    return [];
  }
  const normals = consistentOutwardNormals(path, awayFrom);
  if (endNormals && path.length > 1) {
    const blend = Math.min(6, Math.floor(path.length / 4));
    normals[0] = normalize(endNormals[0]);
    normals[normals.length - 1] = normalize(endNormals[1]);
    for (let i = 1; i <= blend; i += 1) {
      const t = i / (blend + 1);
      normals[i] = normalize({
        x: endNormals[0].x * (1 - t) + normals[i].x * t,
        y: endNormals[0].y * (1 - t) + normals[i].y * t,
      });
      const tail = normals.length - 1 - i;
      normals[tail] = normalize({
        x: endNormals[1].x * (1 - t) + normals[tail].x * t,
        y: endNormals[1].y * (1 - t) + normals[tail].y * t,
      });
    }
  }
  return path.map((point, index) => ({
    x: point.x + normals[index].x * distanceMm,
    y: point.y + normals[index].y * distanceMm,
  }));
}

export function leatherCapContour(
  inner: Vec2[],
  outer: Vec2[],
  endOutwards?: readonly [Vec2, Vec2],
  bandMm = 34,
): Vec2[] {
  const cappedOuter = outer.map((point) => ({ x: point.x, y: point.y }));
  if (endOutwards && inner.length > 0 && cappedOuter.length > 0) {
    const start = inner[0];
    const end = inner[inner.length - 1];
    const mid = inner[Math.floor(inner.length / 2)];
    const longBody = Math.sign(mid.y - start.y) || 1;
    const shortBody = Math.sign(mid.x - end.x) || 1;
    for (const point of cappedOuter) {
      if (endOutwards[0].x !== 0 && (point.y - start.y) * longBody < 0) {
        point.y = start.y;
      }
      if (endOutwards[1].y !== 0 && (point.x - end.x) * shortBody < 0) {
        point.x = end.x;
      }
    }
    cappedOuter[0] = {
      x: start.x + endOutwards[0].x * bandMm,
      y: start.y + endOutwards[0].y * bandMm,
    };
    cappedOuter[cappedOuter.length - 1] = {
      x: end.x + endOutwards[1].x * bandMm,
      y: end.y + endOutwards[1].y * bandMm,
    };
  }
  const ring = [...inner];
  if (endOutwards) {
    appendPoints(ring, [cappedOuter[cappedOuter.length - 1]]);
  }
  appendPoints(ring, [...cappedOuter].reverse());
  if (endOutwards) {
    appendPoints(ring, [inner[0]]);
  }
  return ring;
}

function consistentOutwardNormals(path: Vec2[], awayFrom: Vec2): Vec2[] {
  const normals = path.map((point, index) => {
    const prev = path[Math.max(index - 1, 0)];
    const next = path[Math.min(index + 1, path.length - 1)];
    return normalize({ x: next.y - prev.y, y: -(next.x - prev.x) });
  });
  const mid = Math.floor(path.length / 2);
  const seed =
    (path[mid].x - awayFrom.x) * normals[mid].x + (path[mid].y - awayFrom.y) * normals[mid].y < 0
      ? -1
      : 1;
  const oriented = normals.map((normal) => ({ x: normal.x * seed, y: normal.y * seed }));
  for (let i = 1; i < oriented.length; i += 1) {
    if (oriented[i].x * oriented[i - 1].x + oriented[i].y * oriented[i - 1].y < 0) {
      oriented[i] = { x: -oriented[i].x, y: -oriented[i].y };
    }
  }
  return oriented;
}

function appendPoints(target: Vec2[], points: readonly Vec2[]): void {
  for (const point of points) {
    const prev = target[target.length - 1];
    if (!prev || Math.hypot(prev.x - point.x, prev.y - point.y) > 0.05) {
      target.push({ x: point.x, y: point.y });
    }
  }
}

function samplePocketEllipse(
  openingCenter: Vec2,
  bulgeNormal: Vec2,
  lips: readonly [Vec2, Vec2],
  radius: number,
  depth: number,
  steps: number,
): Vec2[] {
  const tangent = normalize({
    x: lips[1].x - lips[0].x,
    y: lips[1].y - lips[0].y,
  });
  const points: Vec2[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const theta = (Math.PI * i) / steps;
    points.push({
      x: openingCenter.x + tangent.x * radius * Math.cos(theta) + bulgeNormal.x * depth * Math.sin(theta),
      y: openingCenter.y + tangent.y * radius * Math.cos(theta) + bulgeNormal.y * depth * Math.sin(theta),
    });
  }
  points[0] = { x: lips[1].x, y: lips[1].y };
  points[points.length - 1] = { x: lips[0].x, y: lips[0].y };
  return points;
}

function slateCutPolygon(profile: PocketProfile, table: TableConfig): Vec2[] {
  const outward = { x: -profile.inwardNormal.x, y: -profile.inwardNormal.y };
  const outside = {
    x: profile.openingCenter.x + outward.x * 90,
    y: profile.openingCenter.y + outward.y * 90,
  };
  if (profile.kind === "corner") {
    const signX = profile.openingCenter.x >= 0 ? 1 : -1;
    const signY = profile.openingCenter.y >= 0 ? 1 : -1;
    return [
      ...profile.slateContour,
      { x: signX * (table.halfLengthMm + 80), y: signY * (table.halfWidthMm + 80) },
    ];
  }
  return [...profile.slateContour, outside];
}

function joinCubic(
  start: Vec2,
  startTangent: Vec2,
  end: Vec2,
  endTangent: Vec2,
  handleMm: number,
): Vec2[] {
  return cubicBezier(
    start,
    {
      x: start.x + startTangent.x * handleMm,
      y: start.y + startTangent.y * handleMm,
    },
    {
      x: end.x - endTangent.x * handleMm,
      y: end.y - endTangent.y * handleMm,
    },
    end,
    JOIN_STEPS,
  );
}

export function cubicBezier(
  p0: Vec2,
  p1: Vec2,
  p2: Vec2,
  p3: Vec2,
  steps: number,
): Vec2[] {
  const points: Vec2[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const u = 1 - t;
    points.push({
      x: u ** 3 * p0.x + 3 * u ** 2 * t * p1.x + 3 * u * t ** 2 * p2.x + t ** 3 * p3.x,
      y: u ** 3 * p0.y + 3 * u ** 2 * t * p1.y + 3 * u * t ** 2 * p2.y + t ** 3 * p3.y,
    });
  }
  return points;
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

export function contourTangents(path: Vec2[]): Vec2[] {
  return path.map((_, index) => {
    const prev = path[Math.max(index - 1, 0)];
    const next = path[Math.min(index + 1, path.length - 1)];
    return normalize({ x: next.x - prev.x, y: next.y - prev.y });
  });
}

function jawTravelTangent(jaw: JawCircle, path: Vec2[], atEnd: boolean): Vec2 {
  if (path.length < 2 || jaw.radiusMm <= 0) {
    return atEnd ? endTangent(path) : startTangent(path);
  }
  const point = atEnd ? path[path.length - 1] : path[0];
  const neighbor = atEnd ? path[path.length - 2] : path[1];
  const travel = atEnd
    ? { x: point.x - neighbor.x, y: point.y - neighbor.y }
    : { x: neighbor.x - point.x, y: neighbor.y - point.y };
  const radial = { x: point.x - jaw.center.x, y: point.y - jaw.center.y };
  const tangent = { x: -radial.y, y: radial.x };
  const signed =
    tangent.x * travel.x + tangent.y * travel.y < 0
      ? { x: -tangent.x, y: -tangent.y }
      : tangent;
  return normalize(signed);
}

function startTangent(path: Vec2[]): Vec2 {
  if (path.length < 2) {
    return { x: 1, y: 0 };
  }
  return normalize({
    x: path[1].x - path[0].x,
    y: path[1].y - path[0].y,
  });
}

function endTangent(path: Vec2[]): Vec2 {
  if (path.length < 2) {
    return { x: 1, y: 0 };
  }
  const last = path[path.length - 1];
  const prev = path[path.length - 2];
  return normalize({ x: last.x - prev.x, y: last.y - prev.y });
}

function pointOnCircle(center: Vec2, radius: number, angle: number): Vec2 {
  return {
    x: center.x + Math.cos(angle) * radius,
    y: center.y + Math.sin(angle) * radius,
  };
}

function normalize(vector: Vec2): Vec2 {
  const mag = Math.hypot(vector.x, vector.y) || 1;
  return { x: vector.x / mag, y: vector.y / mag };
}

function distanceSq(a: Vec2, b: Vec2): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}

function nearestPathDistance(point: Vec2, path: readonly Vec2[]): number {
  let best = Number.POSITIVE_INFINITY;
  for (const candidate of path) {
    best = Math.min(best, Math.hypot(point.x - candidate.x, point.y - candidate.y));
  }
  return best;
}

function smoothstep(value: number): number {
  const t = Math.min(1, Math.max(0, value));
  return t * t * (3 - 2 * t);
}
