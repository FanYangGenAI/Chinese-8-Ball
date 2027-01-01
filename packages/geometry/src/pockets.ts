import type { TableConfig } from "./table.js";
import { DEFAULT_TABLE } from "./table.js";
import {
  geometryFromProfile,
  pocketProfileById,
  pocketProfiles,
} from "./pocket-profile.js";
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
  endpoints: readonly [Vec2, Vec2];
  aimPoint: Vec2;
  inwardNormal: Vec2;
  jaws: readonly [JawCircle, JawCircle];
};

export function pocketGeometries(table: TableConfig = DEFAULT_TABLE): PocketGeometry[] {
  return pocketProfiles(table).map(geometryFromProfile);
}

export function pocketById(id: PocketId, table: TableConfig = DEFAULT_TABLE): PocketGeometry {
  return geometryFromProfile(pocketProfileById(id, table));
}

export function pocketAimPoint(id: PocketId, table: TableConfig = DEFAULT_TABLE): Vec2 {
  return pocketById(id, table).aimPoint;
}
