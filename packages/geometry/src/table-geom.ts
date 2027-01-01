import { pocketGeometries, type JawCircle } from "./pockets.js";
import type { TableConfig } from "./table.js";
import {
  EPSILON,
  add,
  distance,
  dot,
  scale,
  sub,
  type Vec2,
} from "./vec.js";

export type Segment = { start: Vec2; end: Vec2 };

export function cushionSegments(table: TableConfig): Segment[] {
  const a = table.halfLengthMm;
  const b = table.halfWidthMm;
  const cornerDiag = table.cornerMouthWidthMm / Math.SQRT2;
  const cornerX = a - cornerDiag;
  const cornerY = b - cornerDiag;
  const sideTangent = table.sideMouthWidthMm / 2 + table.sideJawRadiusMm;

  return [
    { start: { x: -cornerX, y: b }, end: { x: -sideTangent, y: b } },
    { start: { x: sideTangent, y: b }, end: { x: cornerX, y: b } },
    { start: { x: -cornerX, y: -b }, end: { x: -sideTangent, y: -b } },
    { start: { x: sideTangent, y: -b }, end: { x: cornerX, y: -b } },
    { start: { x: a, y: -cornerY }, end: { x: a, y: cornerY } },
    { start: { x: -a, y: -cornerY }, end: { x: -a, y: cornerY } },
  ];
}

export function jawCircles(table: TableConfig): JawCircle[] {
  return pocketGeometries(table).flatMap((pocket) => [...pocket.jaws]);
}

export function closestPointsOnSegments(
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

export function closestPointOnSegment(point: Vec2, segment: Segment): Vec2 {
  const span = sub(segment.end, segment.start);
  const denom = dot(span, span);
  if (denom < EPSILON) {
    return segment.start;
  }
  const t = Math.min(1, Math.max(0, dot(sub(point, segment.start), span) / denom));
  return add(segment.start, scale(span, t));
}

export function distanceToSolids(point: Vec2, table: TableConfig): number {
  let min = Number.POSITIVE_INFINITY;
  for (const cushion of cushionSegments(table)) {
    min = Math.min(min, distance(point, closestPointOnSegment(point, cushion)));
  }
  for (const jaw of jawCircles(table)) {
    min = Math.min(min, Math.max(0, distance(point, jaw.center) - jaw.radiusMm));
  }
  return min;
}

export function pathClearanceToSolidsMm(
  start: Vec2,
  end: Vec2,
  table: TableConfig,
): number {
  let min = Number.POSITIVE_INFINITY;
  for (const cushion of cushionSegments(table)) {
    min = Math.min(
      min,
      closestPointsOnSegments({ start, end }, cushion).distance,
    );
  }
  for (const jaw of jawCircles(table)) {
    const closest = closestPointOnSegment(jaw.center, { start, end });
    min = Math.min(min, Math.max(0, distance(closest, jaw.center) - jaw.radiusMm));
  }
  return min;
}

export function pathHitsSolid(
  start: Vec2,
  end: Vec2,
  table: TableConfig,
  radiusMm: number = table.ballRadiusMm,
  epsilonMm = 0.05,
): boolean {
  return pathClearanceToSolidsMm(start, end, table) + EPSILON < radiusMm - epsilonMm;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}
