import {
  pocketProfiles,
  type PocketId,
  type RuntimeConfig,
  type Vec2,
} from "@chinese-8-ball/geometry";

export const POCKET_PICK_RADIUS_MM = 170;

export function pickPocketAt(
  point: Vec2,
  runtime: RuntimeConfig,
  maxDistanceMm = POCKET_PICK_RADIUS_MM,
): PocketId | null {
  let bestId: PocketId | null = null;
  let bestDistance = maxDistanceMm;
  for (const profile of pocketProfiles(runtime.table)) {
    const distance = Math.hypot(
      point.x - profile.openingCenter.x,
      point.y - profile.openingCenter.y,
    );
    if (distance <= bestDistance) {
      bestDistance = distance;
      bestId = profile.id;
    }
  }
  return bestId;
}

export function pocketOpeningCenter(
  runtime: RuntimeConfig,
  pocketId: PocketId,
): Vec2 {
  return (
    pocketProfiles(runtime.table).find((profile) => profile.id === pocketId)
      ?.openingCenter ?? { x: 0, y: 0 }
  );
}
