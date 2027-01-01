import { cutAngleDeg, firstContact, shotGeometry } from "./ghost-ball.js";
import { isCenterSupportedBySlate } from "./pocket-profile.js";
import { pocketById, type PocketId } from "./pockets.js";
import { DEFAULT_TABLE, type TableConfig } from "./table.js";
import {
  distanceToSolids,
  pathClearanceToSolidsMm,
  pathHitsSolid,
} from "./table-geom.js";
import { distance, dot, normalize, sub, type Vec2 } from "./vec.js";

export type LayoutIssue =
  | "degenerate-pocket-line"
  | "balls-overlap"
  | "cue-off-table"
  | "object-off-table"
  | "ghost-off-table"
  | "cue-path-blocked"
  | "first-contact-not-object"
  | "no-normal-impulse"
  | "object-path-blocked";

export type LayoutLegality = {
  legal: boolean;
  frozenToRail: boolean;
  issues: LayoutIssue[];
};

const RAIL_EPS_MM = 0.05;
const CONTACT_MATCH_MM = 0.05;

export function isBallOnTable(
  center: Vec2,
  table: TableConfig = DEFAULT_TABLE,
): boolean {
  const onCloth =
    Math.abs(center.x) <= table.halfLengthMm + RAIL_EPS_MM &&
    Math.abs(center.y) <= table.halfWidthMm + RAIL_EPS_MM;
  return (
    onCloth &&
    isCenterSupportedBySlate(center, table) &&
    distanceToSolids(center, table) + RAIL_EPS_MM >= table.ballRadiusMm
  );
}

export function isFrozenToRail(
  center: Vec2,
  table: TableConfig = DEFAULT_TABLE,
): boolean {
  if (!isBallOnTable(center, table)) {
    return false;
  }
  return Math.abs(distanceToSolids(center, table) - table.ballRadiusMm) <= 0.5;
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
    if (pathHitsSolid(input.cueCenter, shot.ghostCenter, table)) {
      issues.push("cue-path-blocked");
    }
    const contact = firstContact(input.cueCenter, aim, input.objectCenter, table);
    const cut = cutAngleDeg(input.cueCenter, shot.ghostCenter, shot.pottingDirection);
    if (
      contact.kind !== "hit" ||
      !contact.transmitsMotion ||
      contact.cueCenter === null ||
      distance(contact.cueCenter, shot.ghostCenter) > CONTACT_MATCH_MM
    ) {
      issues.push("first-contact-not-object");
    }
    if (cut === null || cut >= 90 || dot(aim, shot.pottingDirection) <= 0) {
      issues.push("no-normal-impulse");
    }
  }

  if (pathHitsSolid(input.objectCenter, pocket.aimPoint, table)) {
    issues.push("object-path-blocked");
  }

  return {
    legal: issues.length === 0,
    frozenToRail:
      isFrozenToRail(input.cueCenter, table) || isFrozenToRail(input.objectCenter, table),
    issues,
  };
}

export function pathClearanceMm(
  start: Vec2,
  end: Vec2,
  table: TableConfig = DEFAULT_TABLE,
): number {
  return pathClearanceToSolidsMm(start, end, table);
}
