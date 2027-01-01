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
const CORNER_LEATHER_DEPTH_MM = 92;
const SIDE_LEATHER_DEPTH_MM = 52;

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
  const slateRadius = table.cornerSlateCutRadiusMm;
  const slateDepth = table.cornerSlateCutDepthMm;
  const slateLips: [Vec2, Vec2] = [
    { x: signX * (a - slateRadius * Math.SQRT2), y: signY * b },
    { x: signX * a, y: signY * (b - slateRadius * Math.SQRT2) },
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
  const railY = signY * (b + CUSHION_DEPTH_MM);
  const railX = signX * (a + CUSHION_DEPTH_MM);
  const leatherLips: [Vec2, Vec2] = [
    { x: signX * (a - leatherRadius * Math.SQRT2), y: railY },
    { x: railX, y: signY * (b - leatherRadius * Math.SQRT2) },
  ];
  const leatherContour = sampleCornerLeatherCurve(
    signX,
    signY,
    a,
    b,
    leatherLips,
    CORNER_LEATHER_DEPTH_MM,
    LEATHER_STEPS,
  );
  return finishProfile({
    id,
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
  signX: 1 | -1,
  signY: 1 | -1,
  a: number,
  b: number,
  lips: readonly [Vec2, Vec2],
  depth: number,
  steps: number,
): Vec2[] {
  const start = lips[1];
  const end = lips[0];
  const startTangent = { x: 0, y: signY };
  const endTangent = { x: -signX, y: 0 };
  const handle = Math.max(depth * 0.62, 36);
  const outer = {
    x: signX * (a + CUSHION_DEPTH_MM + depth * 0.28),
    y: signY * (b + CUSHION_DEPTH_MM + depth * 0.28),
  };
  const first = cubicBezier(
    start,
    {
      x: start.x + startTangent.x * handle,
      y: start.y + startTangent.y * handle,
    },
    {
      x: outer.x + signX * handle * 0.35,
      y: outer.y - signY * handle * 0.15,
    },
    outer,
    Math.ceil(steps / 2),
  );
  const second = cubicBezier(
    outer,
    {
      x: outer.x - signX * handle * 0.15,
      y: outer.y + signY * handle * 0.35,
    },
    {
      x: end.x - endTangent.x * handle,
      y: end.y - endTangent.y * handle,
    },
    end,
    Math.floor(steps / 2),
  );
  return [...first, ...second.slice(1)];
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

function pointInPolygon(point: Vec2, polygon: Vec2[]): boolean {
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
