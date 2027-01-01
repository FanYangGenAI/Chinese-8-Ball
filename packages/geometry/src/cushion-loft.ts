import {
  CUSHION_DEPTH_MM,
  pocketProfileById,
  type PocketProfile,
} from "./pocket-profile.js";
import type { TableConfig } from "./table.js";
import type { Vec2 } from "./vec.js";

export type CushionSweepJaw = {
  center: Vec2;
  radiusMm: number;
  outward: Vec2;
};

export type CushionNosePath = {
  path: Vec2[];
  outward: Vec2;
};

export type CushionLoftSection = {
  nose: Vec2;
  back: Vec2;
  depthMm: number;
  onJaw: boolean;
};

export function sweepJawsForProfile(profile: PocketProfile): CushionSweepJaw[] {
  const signX = Math.sign(profile.openingCenter.x) || 1;
  const signY = Math.sign(profile.openingCenter.y) || 1;
  if (profile.kind === "side") {
    return profile.jaws.map((jaw) => ({
      center: jaw.center,
      radiusMm: jaw.radiusMm,
      outward: { x: 0, y: signY },
    }));
  }
  return [
    {
      center: profile.jaws[0].center,
      radiusMm: profile.jaws[0].radiusMm,
      outward: { x: 0, y: signY },
    },
    {
      center: profile.jaws[1].center,
      radiusMm: profile.jaws[1].radiusMm,
      outward: { x: signX, y: 0 },
    },
  ];
}

export function fullCushionNosePaths(table: TableConfig): CushionNosePath[] {
  const topRight = pocketProfileById("top-right", table);
  const topLeft = pocketProfileById("top-left", table);
  const bottomRight = pocketProfileById("bottom-right", table);
  const bottomLeft = pocketProfileById("bottom-left", table);
  const topSide = pocketProfileById("top-side", table);
  const bottomSide = pocketProfileById("bottom-side", table);

  return [
    longCushion(topLeft, topSide, { x: 0, y: 1 }),
    longCushion(topSide, topRight, { x: 0, y: 1 }),
    longCushion(bottomLeft, bottomSide, { x: 0, y: -1 }),
    longCushion(bottomSide, bottomRight, { x: 0, y: -1 }),
    shortCushion(bottomLeft, topLeft, { x: -1, y: 0 }),
    shortCushion(bottomRight, topRight, { x: 1, y: 0 }),
  ];
}

export function quarterCushionNosePaths(
  table: TableConfig,
  xMin: number,
): CushionNosePath[] {
  const corner = pocketProfileById("top-right", table);
  const side = pocketProfileById("top-side", table);
  const a = table.halfLengthMm;
  const b = table.halfWidthMm;

  const leftOfSide: Vec2[] = [];
  appendPoints(leftOfSide, linePoints({ x: xMin, y: b }, side.tangentPoints[0], 12));
  appendPoints(leftOfSide, side.jawArcs[0]);

  const between: Vec2[] = [];
  appendPoints(between, [...side.jawArcs[1]].reverse());
  appendPoints(between, linePoints(side.tangentPoints[1], corner.tangentPoints[0], 32));
  appendPoints(between, corner.jawArcs[0]);

  const right: Vec2[] = [];
  appendPoints(right, [...corner.jawArcs[1]].reverse());
  appendPoints(right, linePoints(corner.tangentPoints[1], { x: a, y: 0 }, 24));
  return [
    { path: leftOfSide, outward: { x: 0, y: 1 } },
    { path: between, outward: { x: 0, y: 1 } },
    { path: right, outward: { x: 1, y: 0 } },
  ];
}

export function cushionSectionDepthMm(
  point: Vec2,
  railOutward: Vec2,
  table: TableConfig,
): number {
  if (Math.abs(railOutward.y) >= Math.abs(railOutward.x)) {
    const sign = railOutward.y >= 0 ? 1 : -1;
    return (sign * (table.halfWidthMm + CUSHION_DEPTH_MM) - point.y) * sign;
  }
  const sign = railOutward.x >= 0 ? 1 : -1;
  return (sign * (table.halfLengthMm + CUSHION_DEPTH_MM) - point.x) * sign;
}

export function scaleCushionU(u: number, depthMm: number): number {
  return u * (depthMm / CUSHION_DEPTH_MM);
}

export function cushionLoftOffset(
  point: Vec2,
  u: number,
  railOutward: Vec2,
  table: TableConfig,
): Vec2 {
  const depthMm = Math.max(cushionSectionDepthMm(point, railOutward, table), 1.2);
  const offsetU = scaleCushionU(u, depthMm);
  return {
    x: point.x + railOutward.x * offsetU,
    y: point.y + railOutward.y * offsetU,
  };
}

export function sampleCushionLoftSections(
  path: readonly Vec2[],
  railOutward: Vec2,
  table: TableConfig,
  jaws: readonly CushionSweepJaw[],
): CushionLoftSection[] {
  return path.map((point) => {
    const jaw = jaws.find(
      (item) =>
        Math.abs(Math.hypot(point.x - item.center.x, point.y - item.center.y) - item.radiusMm) <
        0.8,
    );
    const outward = jaw?.outward ?? railOutward;
    const depthMm = Math.max(cushionSectionDepthMm(point, outward, table), 1.2);
    return {
      nose: { x: point.x, y: point.y },
      back: cushionLoftOffset(point, CUSHION_DEPTH_MM, outward, table),
      depthMm,
      onJaw: Boolean(jaw),
    };
  });
}

export function pointLiesOnContour(
  point: Vec2,
  contour: readonly Vec2[],
  toleranceMm = 0.05,
): boolean {
  return contour.some(
    (candidate) => Math.hypot(candidate.x - point.x, candidate.y - point.y) <= toleranceMm,
  );
}

function longCushion(
  left: PocketProfile,
  right: PocketProfile,
  outward: Vec2,
): CushionNosePath {
  const path: Vec2[] = [];
  const leftJaw = left.kind === "side" ? left.jawArcs[1] : left.jawArcs[0];
  const rightJaw = right.kind === "side" ? right.jawArcs[0] : right.jawArcs[0];
  appendPoints(path, [...leftJaw].reverse());
  appendPoints(
    path,
    linePoints(
      left.kind === "side" ? left.tangentPoints[1] : left.tangentPoints[0],
      right.kind === "side" ? right.tangentPoints[0] : right.tangentPoints[0],
      32,
    ),
  );
  appendPoints(path, rightJaw);
  return { path, outward };
}

function shortCushion(
  bottom: PocketProfile,
  top: PocketProfile,
  outward: Vec2,
): CushionNosePath {
  const path: Vec2[] = [];
  appendPoints(path, [...bottom.jawArcs[1]].reverse());
  appendPoints(path, linePoints(bottom.tangentPoints[1], top.tangentPoints[1], 24));
  appendPoints(path, top.jawArcs[1]);
  return { path, outward };
}

function linePoints(start: Vec2, end: Vec2, steps: number): Vec2[] {
  const points: Vec2[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    points.push({
      x: start.x + (end.x - start.x) * t,
      y: start.y + (end.y - start.y) * t,
    });
  }
  return points;
}

function appendPoints(target: Vec2[], points: readonly Vec2[]): void {
  for (const point of points) {
    const prev = target[target.length - 1];
    if (!prev || Math.hypot(prev.x - point.x, prev.y - point.y) > 0.05) {
      target.push({ x: point.x, y: point.y });
    }
  }
}
