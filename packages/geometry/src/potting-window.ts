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
  const reference = normalize(sub(pocket.aimPoint, objectCenter));
  if (!reference) {
    return null;
  }
  const seed = findClearingAngle(objectCenter, pocket, table, reference);
  if (seed === null) {
    return null;
  }
  const higherAngle = searchBoundary(objectCenter, pocket, table, seed, 1);
  const lowerAngle = searchBoundary(objectCenter, pocket, table, seed, -1);
  const leftLimit = directionFromAngle(lowerAngle);
  const rightLimit = directionFromAngle(higherAngle);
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
  const mouthHit = rayLinePoint(
    input.objectCenter,
    contact.objectDirection,
    pocket.endpoints[0],
    pocket.endpoints[1],
  );
  const mouthTravel =
    mouthHit === null ? travel : Math.max(distance(input.objectCenter, mouthHit), 1);
  const incomingEnd = add(
    input.objectCenter,
    scale(contact.objectDirection, mouthTravel),
  );
  const jawHit = firstJawHit(
    input.objectCenter,
    contact.objectDirection,
    pocket.jaws,
    table.ballRadiusMm,
    mouthTravel,
  );
  const blocked = pathHitsSolid(input.objectCenter, incomingEnd, table);
  const mouthSpan = sub(pocket.endpoints[1], pocket.endpoints[0]);
  const mouthLength = Math.max(length(mouthSpan), 1);
  const mouthAlong =
    mouthHit === null
      ? null
      : dot(sub(mouthHit, pocket.endpoints[0]), mouthSpan) / (mouthLength * mouthLength);
  const landsInMouth =
    mouthAlong !== null && mouthAlong >= -0.02 && mouthAlong <= 1.02;
  const canPot = !jawHit && !blocked && landsInMouth;
  const tableExit = rayTableExit(
    input.objectCenter,
    contact.objectDirection,
    table,
  );
  const hitPoint =
    jawHit ?? (landsInMouth ? mouthHit : null) ?? tableExit ?? incomingEnd;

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

function findClearingAngle(
  objectCenter: Vec2,
  pocket: ReturnType<typeof pocketById>,
  table: TableConfig,
  reference: Vec2,
): number | null {
  const base = angleDeg(reference);
  if (entryClears(objectCenter, pocket, table, directionFromAngle(base))) {
    return base;
  }
  for (let delta = 0.2; delta <= 30; delta += 0.2) {
    if (entryClears(objectCenter, pocket, table, directionFromAngle(base + delta))) {
      return base + delta;
    }
    if (entryClears(objectCenter, pocket, table, directionFromAngle(base - delta))) {
      return base - delta;
    }
  }
  return null;
}

function searchBoundary(
  objectCenter: Vec2,
  pocket: ReturnType<typeof pocketById>,
  table: TableConfig,
  seedAngle: number,
  stepSign: 1 | -1,
): number {
  let clearAngle = seedAngle;
  let blockedAngle = seedAngle;
  for (let delta = 0.2; delta <= 30; delta += 0.2) {
    const candidate = seedAngle + stepSign * delta;
    if (entryClears(objectCenter, pocket, table, directionFromAngle(candidate))) {
      clearAngle = candidate;
      blockedAngle = candidate;
      continue;
    }
    blockedAngle = candidate;
    break;
  }
  for (let i = 0; i < 18; i += 1) {
    const mid = (clearAngle + blockedAngle) / 2;
    if (entryClears(objectCenter, pocket, table, directionFromAngle(mid))) {
      clearAngle = mid;
    } else {
      blockedAngle = mid;
    }
  }
  return clearAngle;
}

function entryClears(
  objectCenter: Vec2,
  pocket: ReturnType<typeof pocketById>,
  table: TableConfig,
  direction: Vec2,
): boolean {
  const mouthHit = rayLinePoint(
    objectCenter,
    direction,
    pocket.endpoints[0],
    pocket.endpoints[1],
  );
  if (!mouthHit) {
    return false;
  }
  const mouthSpan = sub(pocket.endpoints[1], pocket.endpoints[0]);
  const mouthLength = Math.max(length(mouthSpan), 1);
  const mouthAlong =
    dot(sub(mouthHit, pocket.endpoints[0]), mouthSpan) / (mouthLength * mouthLength);
  if (mouthAlong < -0.02 || mouthAlong > 1.02) {
    return false;
  }
  const mouthTravel = Math.max(distance(objectCenter, mouthHit), 1);
  if (
    firstJawHit(
      objectCenter,
      direction,
      pocket.jaws,
      table.ballRadiusMm,
      mouthTravel,
    )
  ) {
    return false;
  }
  return !pathHitsSolid(objectCenter, mouthHit, table);
}

function directionFromAngle(angle: number): Vec2 {
  const radians = (angle * Math.PI) / 180;
  return { x: Math.cos(radians), y: Math.sin(radians) };
}

function angleDeg(direction: Vec2): number {
  return (Math.atan2(direction.y, direction.x) * 180) / Math.PI;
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

function rayTableExit(
  origin: Vec2,
  direction: Vec2,
  table: TableConfig,
): Vec2 | null {
  const limits = [
    direction.x > 1e-9 ? (table.halfLengthMm - origin.x) / direction.x : Number.POSITIVE_INFINITY,
    direction.x < -1e-9 ? (-table.halfLengthMm - origin.x) / direction.x : Number.POSITIVE_INFINITY,
    direction.y > 1e-9 ? (table.halfWidthMm - origin.y) / direction.y : Number.POSITIVE_INFINITY,
    direction.y < -1e-9 ? (-table.halfWidthMm - origin.y) / direction.y : Number.POSITIVE_INFINITY,
  ];
  const travel = Math.min(...limits.filter((value) => value > 1e-4));
  if (!Number.isFinite(travel)) {
    return null;
  }
  return add(origin, scale(direction, travel));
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
