import { firstContact, shotGeometry } from "./ghost-ball.js";
import { pocketById, type PocketGeometry, type PocketId } from "./pockets.js";
import { DEFAULT_TABLE, type TableConfig } from "./table.js";
import {
  EPSILON,
  add,
  distance,
  dot,
  normalize,
  scale,
  sub,
  type Vec2,
} from "./vec.js";

export type LayoutIssue =
  | "degenerate-pocket-line"
  | "balls-overlap"
  | "cue-off-table"
  | "object-off-table"
  | "ghost-off-table"
  | "cue-path-blocked"
  | "first-contact-not-object"
  | "object-path-blocked";

export type LayoutLegality = {
  legal: boolean;
  frozenToRail: boolean;
  issues: LayoutIssue[];
};

type Segment = { start: Vec2; end: Vec2 };

const RAIL_EPS_MM = 0.05;

export function isBallOnTable(
  center: Vec2,
  table: TableConfig = DEFAULT_TABLE,
  extraInsetMm = 0,
): boolean {
  const limitX = table.halfLengthMm - table.ballRadiusMm - extraInsetMm;
  const limitY = table.halfWidthMm - table.ballRadiusMm - extraInsetMm;
  return Math.abs(center.x) <= limitX + RAIL_EPS_MM && Math.abs(center.y) <= limitY + RAIL_EPS_MM;
}

export function isFrozenToRail(
  center: Vec2,
  table: TableConfig = DEFAULT_TABLE,
): boolean {
  const gapX = table.halfLengthMm - table.ballRadiusMm - Math.abs(center.x);
  const gapY = table.halfWidthMm - table.ballRadiusMm - Math.abs(center.y);
  return (
    isBallOnTable(center, table) &&
    (Math.abs(gapX) <= 0.5 || Math.abs(gapY) <= 0.5)
  );
}

export function checkLayoutLegality(input: {
  cueCenter: Vec2;
  objectCenter: Vec2;
  pocketId: PocketId;
  table?: TableConfig;
}): LayoutLegality {
  const table = input.table ?? DEFAULT_TABLE;
  const pocket = pocketById(input.pocketId, table);
  const issues: LayoutIssue[] = [];
  const shot = shotGeometry(input.objectCenter, pocket.aimPoint, table);

  if (!shot) {
    return { legal: false, frozenToRail: false, issues: ["degenerate-pocket-line"] };
  }
  if (distance(input.cueCenter, input.objectCenter) < table.ballDiameterMm - RAIL_EPS_MM) {
    issues.push("balls-overlap");
  }
  if (!isBallOnTable(input.cueCenter, table)) {
    issues.push("cue-off-table");
  }
  if (!isBallOnTable(input.objectCenter, table)) {
    issues.push("object-off-table");
  }
  if (!isBallOnTable(shot.ghostCenter, table)) {
    issues.push("ghost-off-table");
  }

  const aim = normalize(sub(shot.ghostCenter, input.cueCenter));
  if (!aim) {
    issues.push("first-contact-not-object");
  } else {
    if (pathHitsCushion(input.cueCenter, shot.ghostCenter, table, pocket, false)) {
      issues.push("cue-path-blocked");
    }
    const contact = firstContact(input.cueCenter, aim, input.objectCenter, table);
    if (
      contact.kind === "miss" ||
      contact.cueCenter === null ||
      distance(contact.cueCenter, shot.ghostCenter) > 0.5
    ) {
      issues.push("first-contact-not-object");
    }
  }

  if (pathHitsCushion(input.objectCenter, pocket.aimPoint, table, pocket, true)) {
    issues.push("object-path-blocked");
  }

  return {
    legal: issues.length === 0,
    frozenToRail:
      isFrozenToRail(input.cueCenter, table) || isFrozenToRail(input.objectCenter, table),
    issues,
  };
}

function pathHitsCushion(
  start: Vec2,
  end: Vec2,
  table: TableConfig,
  pocket: PocketGeometry,
  allowPocketEntry: boolean,
): boolean {
  const cushions = cushionSegments(table);
  const radius = table.ballRadiusMm;
  for (const cushion of cushions) {
    const closest = closestPointsOnSegments({ start, end }, cushion);
    if (closest.distance + EPSILON >= radius - RAIL_EPS_MM) {
      continue;
    }
    if (allowPocketEntry && isInsidePocketMouth(closest.onCushion, pocket, table)) {
      continue;
    }
    return true;
  }
  return false;
}

function isInsidePocketMouth(
  point: Vec2,
  pocket: PocketGeometry,
  table: TableConfig,
): boolean {
  const mouth = table.pocketMouthWidthMm;
  const nearBothEnds =
    distance(point, pocket.endpoints[0]) <= mouth + RAIL_EPS_MM &&
    distance(point, pocket.endpoints[1]) <= mouth + RAIL_EPS_MM;
  const nearAim =
    distance(point, pocket.aimPoint) <= mouth / 2 + table.ballRadiusMm;
  return nearBothEnds || nearAim;
}

function cushionSegments(table: TableConfig): Segment[] {
  const a = table.halfLengthMm;
  const b = table.halfWidthMm;
  const mouth = table.pocketMouthWidthMm;
  const diag = mouth / Math.SQRT2;
  const halfMouth = mouth / 2;
  const cornerX = a - diag;
  const cornerY = b - diag;

  return [
    { start: { x: -cornerX, y: b }, end: { x: -halfMouth, y: b } },
    { start: { x: halfMouth, y: b }, end: { x: cornerX, y: b } },
    { start: { x: -cornerX, y: -b }, end: { x: -halfMouth, y: -b } },
    { start: { x: halfMouth, y: -b }, end: { x: cornerX, y: -b } },
    { start: { x: a, y: -cornerY }, end: { x: a, y: cornerY } },
    { start: { x: -a, y: -cornerY }, end: { x: -a, y: cornerY } },
  ];
}

function closestPointsOnSegments(
  path: Segment,
  cushion: Segment,
): { distance: number; onPath: Vec2; onCushion: Vec2 } {
  const d1 = sub(path.end, path.start);
  const d2 = sub(cushion.end, cushion.start);
  const r = sub(path.start, cushion.start);
  const a = dot(d1, d1);
  const e = dot(d2, d2);
  const f = dot(d2, r);

  let s = 0;
  let t = 0;

  if (a <= EPSILON && e <= EPSILON) {
    return {
      distance: distance(path.start, cushion.start),
      onPath: path.start,
      onCushion: cushion.start,
    };
  }
  if (a <= EPSILON) {
    t = clamp01(f / e);
  } else {
    const c = dot(d1, r);
    if (e <= EPSILON) {
      s = clamp01(-c / a);
    } else {
      const b = dot(d1, d2);
      const denom = a * e - b * b;
      s = denom !== 0 ? clamp01((b * f - c * e) / denom) : 0;
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = clamp01(-c / a);
      } else if (t > 1) {
        t = 1;
        s = clamp01((b - c) / a);
      }
    }
  }

  const onPath = add(path.start, scale(d1, s));
  const onCushion = add(cushion.start, scale(d2, t));
  return {
    distance: distance(onPath, onCushion),
    onPath,
    onCushion,
  };
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function closestPointOnSegment(point: Vec2, segment: Segment): Vec2 {
  const span = sub(segment.end, segment.start);
  const denom = dot(span, span);
  if (denom < EPSILON) {
    return segment.start;
  }
  const t = Math.min(1, Math.max(0, dot(sub(point, segment.start), span) / denom));
  return add(segment.start, scale(span, t));
}

export function pathClearanceMm(
  start: Vec2,
  end: Vec2,
  table: TableConfig = DEFAULT_TABLE,
): number {
  const cushions = cushionSegments(table);
  let min = Number.POSITIVE_INFINITY;
  for (const cushion of cushions) {
    min = Math.min(min, closestPointsOnSegments({ start, end }, cushion).distance);
  }
  return min;
}
