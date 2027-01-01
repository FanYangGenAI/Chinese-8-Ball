import { firstContact } from "./ghost-ball.js";
import { pocketById, type PocketId } from "./pockets.js";
import { DEFAULT_TABLE, type TableConfig } from "./table.js";
import { pathHitsSolid } from "./table-geom.js";
import {
  add,
  distance,
  dot,
  length,
  normalize,
  scale,
  sub,
  type Vec2,
} from "./vec.js";

export type PottingWindow = {
  leftLimit: Vec2;
  rightLimit: Vec2;
  leftEnd: Vec2;
  rightEnd: Vec2;
  centerDirection: Vec2;
  mouthLeft: Vec2;
  mouthRight: Vec2;
};

export type EstimatePocketKind =
  | "pot"
  | "jaw"
  | "miss-pocket"
  | "miss-ball"
  | "graze"
  | "no-window";

export type EstimatePocketResult = {
  canPot: boolean;
  kind: EstimatePocketKind;
  objectDirection: Vec2 | null;
  hitPoint: Vec2 | null;
  window: PottingWindow | null;
};

const EXTEND_PAST_MOUTH_MM = 46;

export function pottingWindow(
  objectCenter: Vec2,
  pocketId: PocketId,
  table: TableConfig = DEFAULT_TABLE,
): PottingWindow | null {
  const pocket = pocketById(pocketId, table);
  const clearRadius = table.ballRadiusMm + pocket.jaws[0].radiusMm;
  const first = innerTangentDirection(
    objectCenter,
    pocket.jaws[0],
    pocket.jaws[1].center,
    clearRadius,
  );
  const second = innerTangentDirection(
    objectCenter,
    pocket.jaws[1],
    pocket.jaws[0].center,
    table.ballRadiusMm + pocket.jaws[1].radiusMm,
  );
  if (!first || !second) {
    return null;
  }

  const reference = normalize(sub(pocket.aimPoint, objectCenter));
  if (!reference) {
    return null;
  }
  const [leftLimit, rightLimit] =
    cross(first, reference) >= cross(second, reference)
      ? [first, second]
      : [second, first];
  const mouthLeft = rayLinePoint(objectCenter, leftLimit, pocket.endpoints[0], pocket.endpoints[1]);
  const mouthRight = rayLinePoint(objectCenter, rightLimit, pocket.endpoints[0], pocket.endpoints[1]);
  if (!mouthLeft || !mouthRight) {
    return null;
  }
  const centerDirection = normalize(add(leftLimit, rightLimit));
  if (!centerDirection) {
    return null;
  }
  return {
    leftLimit,
    rightLimit,
    leftEnd: add(mouthLeft, scale(leftLimit, EXTEND_PAST_MOUTH_MM)),
    rightEnd: add(mouthRight, scale(rightLimit, EXTEND_PAST_MOUTH_MM)),
    centerDirection,
    mouthLeft,
    mouthRight,
  };
}

export function estimatePocketResult(input: {
  cueCenter: Vec2;
  objectCenter: Vec2;
  estimate: Vec2;
  pocketId: PocketId;
  table?: TableConfig;
}): EstimatePocketResult {
  const table = input.table ?? DEFAULT_TABLE;
  const window = pottingWindow(input.objectCenter, input.pocketId, table);
  const aim = normalize(sub(input.estimate, input.cueCenter));
  if (!aim) {
    return emptyResult("miss-ball", window);
  }
  const contact = firstContact(input.cueCenter, aim, input.objectCenter, table);
  if (contact.kind === "miss" || !contact.transmitsMotion || !contact.objectDirection) {
    return emptyResult(contact.kind === "graze" ? "graze" : "miss-ball", window);
  }
  if (!window) {
    return {
      canPot: false,
      kind: "no-window",
      objectDirection: contact.objectDirection,
      hitPoint: null,
      window: null,
    };
  }

  const pocket = pocketById(input.pocketId, table);
  const travel = Math.max(distance(input.objectCenter, pocket.aimPoint) + 120, 1);
  const end = add(input.objectCenter, scale(contact.objectDirection, travel));
  const jawHit = firstJawHit(
    input.objectCenter,
    contact.objectDirection,
    pocket.jaws,
    table.ballRadiusMm,
    travel,
  );
  const mouthHit = rayLinePoint(
    input.objectCenter,
    contact.objectDirection,
    pocket.endpoints[0],
    pocket.endpoints[1],
  );
  const inWindow = directionInWindow(
    contact.objectDirection,
    window.leftLimit,
    window.rightLimit,
  );
  const blocked = pathHitsSolid(input.objectCenter, end, table);
  const mouthSpan = sub(pocket.endpoints[1], pocket.endpoints[0]);
  const mouthLength = Math.max(length(mouthSpan), 1);
  const mouthAlong =
    mouthHit === null
      ? null
      : dot(sub(mouthHit, pocket.endpoints[0]), mouthSpan) / (mouthLength * mouthLength);
  const landsInMouth =
    mouthAlong !== null && mouthAlong >= -0.02 && mouthAlong <= 1.02;
  const canPot = inWindow && !blocked && landsInMouth;
  const hitPoint = jawHit ?? mouthHit ?? end;

  if (jawHit) {
    return {
      canPot: false,
      kind: "jaw",
      objectDirection: contact.objectDirection,
      hitPoint,
      window,
    };
  }
  return {
    canPot,
    kind: canPot ? "pot" : "miss-pocket",
    objectDirection: contact.objectDirection,
    hitPoint,
    window,
  };
}

function emptyResult(
  kind: EstimatePocketKind,
  window: PottingWindow | null,
): EstimatePocketResult {
  return {
    canPot: false,
    kind,
    objectDirection: null,
    hitPoint: null,
    window,
  };
}

function innerTangentDirection(
  from: Vec2,
  jaw: { center: Vec2; radiusMm: number },
  otherJawCenter: Vec2,
  clearRadius: number,
): Vec2 | null {
  const points = tangentPoints(from, jaw.center, clearRadius);
  if (!points) {
    return null;
  }
  const chosen =
    distance(points[0], otherJawCenter) <= distance(points[1], otherJawCenter)
      ? points[0]
      : points[1];
  return normalize(sub(chosen, from));
}

function tangentPoints(
  from: Vec2,
  center: Vec2,
  radius: number,
): [Vec2, Vec2] | null {
  const delta = sub(center, from);
  const dist = length(delta);
  if (dist <= radius + 1e-6) {
    return null;
  }
  const base = Math.atan2(delta.y, delta.x);
  const alpha = Math.asin(Math.min(1, radius / dist));
  const reach = Math.sqrt(dist * dist - radius * radius);
  return [
    add(from, scale({ x: Math.cos(base + alpha), y: Math.sin(base + alpha) }, reach)),
    add(from, scale({ x: Math.cos(base - alpha), y: Math.sin(base - alpha) }, reach)),
  ];
}

function directionInWindow(direction: Vec2, left: Vec2, right: Vec2): boolean {
  return cross(left, direction) >= -1e-9 && cross(direction, right) >= -1e-9;
}

function firstJawHit(
  start: Vec2,
  direction: Vec2,
  jaws: readonly [{ center: Vec2; radiusMm: number }, { center: Vec2; radiusMm: number }],
  ballRadiusMm: number,
  maxTravelMm: number,
): Vec2 | null {
  let bestT = maxTravelMm;
  let hit: Vec2 | null = null;
  for (const jaw of jaws) {
    const radius = jaw.radiusMm + ballRadiusMm;
    const offset = sub(start, jaw.center);
    const b = 2 * dot(offset, direction);
    const c = dot(offset, offset) - radius * radius;
    const disc = b * b - 4 * c;
    if (disc < 0) {
      continue;
    }
    const root = Math.sqrt(disc);
    const t = (-b - root) / 2;
    if (t > 1e-4 && t < bestT) {
      bestT = t;
      hit = add(start, scale(direction, t));
    }
  }
  return hit;
}

function rayLinePoint(
  origin: Vec2,
  direction: Vec2,
  lineStart: Vec2,
  lineEnd: Vec2,
): Vec2 | null {
  const span = sub(lineEnd, lineStart);
  const denom = cross(direction, span);
  if (Math.abs(denom) < 1e-9) {
    return null;
  }
  const offset = sub(lineStart, origin);
  const t = cross(offset, span) / denom;
  if (t <= 0) {
    return null;
  }
  return add(origin, scale(direction, t));
}

function cross(a: Vec2, b: Vec2): number {
  return a.x * b.y - a.y * b.x;
}
