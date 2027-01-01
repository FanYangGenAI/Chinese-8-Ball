import type { TableConfig } from "./table.js";
import { DEFAULT_TABLE } from "./table.js";
import type { Vec2 } from "./vec.js";

export const POCKET_IDS = [
  "top-right",
  "top-left",
  "bottom-right",
  "bottom-left",
  "top-side",
  "bottom-side",
] as const;

export type PocketId = (typeof POCKET_IDS)[number];

export type PocketKind = "corner" | "side";

export type JawCircle = {
  center: Vec2;
  radiusMm: number;
};

export type PocketGeometry = {
  id: PocketId;
  kind: PocketKind;
  /** Opening endpoints on the inner rails. Shared by aiming, legality, and later rendering. */
  endpoints: readonly [Vec2, Vec2];
  /** Geometric opening center after optional inset along the inward normal. */
  aimPoint: Vec2;
  inwardNormal: Vec2;
  /** Solid jaw knuckles. A zero radius degenerates to the opening endpoints. */
  jaws: readonly [JawCircle, JawCircle];
};

function cornerPocket(
  id: PocketId,
  signX: 1 | -1,
  signY: 1 | -1,
  table: TableConfig,
): PocketGeometry {
  const a = table.halfLengthMm;
  const b = table.halfWidthMm;
  const mouth = table.pocketMouthWidthMm;
  const diag = mouth / Math.SQRT2;
  const alongRailX = { x: signX * (a - diag), y: signY * b };
  const alongRailY = { x: signX * a, y: signY * (b - diag) };
  const openingCenter = {
    x: signX * (a - mouth / (2 * Math.SQRT2)),
    y: signY * (b - mouth / (2 * Math.SQRT2)),
  };
  const inwardNormal = {
    x: -signX / Math.SQRT2,
    y: -signY / Math.SQRT2,
  };
  const inset = table.cornerAimInsetMm;
  const jawRadius = table.jawRadiusMm;
  return {
    id,
    kind: "corner",
    endpoints: [alongRailX, alongRailY],
    aimPoint: {
      x: openingCenter.x + inwardNormal.x * inset,
      y: openingCenter.y + inwardNormal.y * inset,
    },
    inwardNormal,
    jaws: [
      {
        center: { x: alongRailX.x, y: alongRailX.y + signY * jawRadius },
        radiusMm: jawRadius,
      },
      {
        center: { x: alongRailY.x + signX * jawRadius, y: alongRailY.y },
        radiusMm: jawRadius,
      },
    ],
  };
}

function sidePocket(
  id: PocketId,
  signY: 1 | -1,
  table: TableConfig,
): PocketGeometry {
  const b = table.halfWidthMm;
  const halfMouth = table.pocketMouthWidthMm / 2;
  const openingCenter = { x: 0, y: signY * b };
  const inwardNormal = { x: 0, y: -signY };
  const inset = table.sideAimInsetMm;
  const jawRadius = table.jawRadiusMm;
  const left = { x: -halfMouth, y: signY * b };
  const right = { x: halfMouth, y: signY * b };
  return {
    id,
    kind: "side",
    endpoints: [left, right],
    aimPoint: {
      x: openingCenter.x + inwardNormal.x * inset,
      y: openingCenter.y + inwardNormal.y * inset,
    },
    inwardNormal,
    jaws: [
      {
        center: { x: left.x - jawRadius, y: left.y },
        radiusMm: jawRadius,
      },
      {
        center: { x: right.x + jawRadius, y: right.y },
        radiusMm: jawRadius,
      },
    ],
  };
}

export function pocketGeometries(
  table: TableConfig = DEFAULT_TABLE,
): PocketGeometry[] {
  return [
    cornerPocket("top-right", 1, 1, table),
    cornerPocket("top-left", -1, 1, table),
    cornerPocket("bottom-right", 1, -1, table),
    cornerPocket("bottom-left", -1, -1, table),
    sidePocket("top-side", 1, table),
    sidePocket("bottom-side", -1, table),
  ];
}

export function pocketById(
  id: PocketId,
  table: TableConfig = DEFAULT_TABLE,
): PocketGeometry {
  const pocket = pocketGeometries(table).find((item) => item.id === id);
  if (!pocket) {
    throw new Error(`Unknown pocket id: ${id}`);
  }
  return pocket;
}

export function pocketAimPoint(
  id: PocketId,
  table: TableConfig = DEFAULT_TABLE,
): Vec2 {
  return pocketById(id, table).aimPoint;
}
