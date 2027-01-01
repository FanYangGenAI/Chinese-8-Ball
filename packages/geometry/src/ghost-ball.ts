import { DEFAULT_TABLE, type TableConfig } from "./table.js";
import {
  EPSILON,
  add,
  distance,
  dot,
  length,
  normalize,
  scale,
  sub,
  type Vec2,
} from "./vec.js";

export type ShotGeometry = {
  objectCenter: Vec2;
  pocketAim: Vec2;
  pottingDirection: Vec2;
  contactPoint: Vec2;
  ghostCenter: Vec2;
  ballDiameterMm: number;
};

export type CollisionKind = "miss" | "graze" | "hit";

export type FirstContact = {
  kind: CollisionKind;
  /** Cue-ball center at first contact. Null on miss. */
  cueCenter: Vec2 | null;
  /** Point on the object-ball surface. Null on miss. */
  surfacePoint: Vec2 | null;
  /** Unit direction from cue center at contact to object center. Null on miss or graze. */
  objectDirection: Vec2 | null;
  /** Signed impact parameter: cue path offset relative to object center, along perp(aim). */
  impactParameterMm: number | null;
  travelMm: number | null;
  /** False for a miss or a tangent graze with no normal impulse. */
  transmitsMotion: boolean;
};

const GRAZE_TOLERANCE_MM = 1e-6;

export function pottingDirection(objectCenter: Vec2, pocketAim: Vec2): Vec2 | null {
  return normalize(sub(pocketAim, objectCenter));
}

export function shotGeometry(
  objectCenter: Vec2,
  pocketAim: Vec2,
  table: TableConfig = DEFAULT_TABLE,
): ShotGeometry | null {
  const u = pottingDirection(objectCenter, pocketAim);
  if (!u) {
    return null;
  }
  const diameter = table.ballDiameterMm;
  return {
    objectCenter,
    pocketAim,
    pottingDirection: u,
    contactPoint: sub(objectCenter, scale(u, diameter / 2)),
    ghostCenter: sub(objectCenter, scale(u, diameter)),
    ballDiameterMm: diameter,
  };
}

export function ghostBallCenter(
  objectCenter: Vec2,
  pocketAim: Vec2,
  table: TableConfig = DEFAULT_TABLE,
): Vec2 | null {
  return shotGeometry(objectCenter, pocketAim, table)?.ghostCenter ?? null;
}

export function contactPoint(
  objectCenter: Vec2,
  pocketAim: Vec2,
  table: TableConfig = DEFAULT_TABLE,
): Vec2 | null {
  return shotGeometry(objectCenter, pocketAim, table)?.contactPoint ?? null;
}

export function aimDirection(cueCenter: Vec2, target: Vec2): Vec2 | null {
  return normalize(sub(target, cueCenter));
}

export function cutAngleDeg(
  cueCenter: Vec2,
  ghostCenter: Vec2,
  potting: Vec2,
): number | null {
  const aim = aimDirection(cueCenter, ghostCenter);
  if (!aim) {
    return null;
  }
  const cosine = Math.min(1, Math.max(-1, dot(aim, potting)));
  return (Math.acos(cosine) * 180) / Math.PI;
}

/**
 * First contact of a cue ball traveling along `aim` with a stationary object ball.
 * Equal-mass stun geometry: object leaves along the line of centers.
 */
export function firstContact(
  cueCenter: Vec2,
  aim: Vec2,
  objectCenter: Vec2,
  table: TableConfig = DEFAULT_TABLE,
): FirstContact {
  const direction = normalize(aim);
  const diameter = table.ballDiameterMm;
  if (!direction) {
    return emptyContact("miss");
  }

  const offset = sub(objectCenter, cueCenter);
  const along = dot(offset, direction);
  const closest = sub(offset, scale(direction, along));
  const impact = closest.x * -direction.y + closest.y * direction.x;
  const missDistance = length(closest);

  if (along <= 0 && distance(cueCenter, objectCenter) >= diameter - GRAZE_TOLERANCE_MM) {
    return {
      kind: "miss",
      cueCenter: null,
      surfacePoint: null,
      objectDirection: null,
      impactParameterMm: impact,
      travelMm: null,
      transmitsMotion: false,
    };
  }

  if (missDistance > diameter + GRAZE_TOLERANCE_MM) {
    return {
      kind: "miss",
      cueCenter: null,
      surfacePoint: null,
      objectDirection: null,
      impactParameterMm: impact,
      travelMm: null,
      transmitsMotion: false,
    };
  }

  const halfChord = Math.sqrt(Math.max(0, diameter * diameter - missDistance * missDistance));
  const travel = along - halfChord;
  if (travel < -GRAZE_TOLERANCE_MM) {
    return emptyContact("miss");
  }

  const cueAtContact = add(cueCenter, scale(direction, Math.max(0, travel)));
  const objectDir = normalize(sub(objectCenter, cueAtContact));
  const graze = Math.abs(missDistance - diameter) <= GRAZE_TOLERANCE_MM;
  const closing = objectDir ? dot(direction, objectDir) : 0;
  const transmitsMotion = !graze && closing > 1e-6;
  return {
    kind: graze ? "graze" : "hit",
    cueCenter: cueAtContact,
    surfacePoint: objectDir
      ? add(objectCenter, scale(objectDir, -diameter / 2))
      : null,
    objectDirection: transmitsMotion ? objectDir : null,
    impactParameterMm: impact,
    travelMm: Math.max(0, travel),
    transmitsMotion,
  };
}

function emptyContact(kind: CollisionKind): FirstContact {
  return {
    kind,
    cueCenter: null,
    surfacePoint: null,
    objectDirection: null,
    impactParameterMm: null,
    travelMm: null,
    transmitsMotion: false,
  };
}

export function isDegeneratePair(a: Vec2, b: Vec2): boolean {
  return distance(a, b) < EPSILON;
}
