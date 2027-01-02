import { isBallOnTable, type TableConfig, type Vec2 } from "@chinese-8-ball/geometry";

export type AblationKind = "radial" | "angular";

const MIN_RADIAL_DISTANCE_MM = 1;
const FAR_SIDE_EPS = 1e-6;

export function reversePottingDirection(pottingDirection: Vec2): Vec2 {
  return { x: -pottingDirection.x, y: -pottingDirection.y };
}

export function constrainRadialEstimate(
  raw: Vec2,
  objectCenter: Vec2,
  pottingDirection: Vec2,
  table: TableConfig,
): Vec2 {
  const reverse = reversePottingDirection(pottingDirection);
  const along = Math.max(
    MIN_RADIAL_DISTANCE_MM,
    (raw.x - objectCenter.x) * reverse.x + (raw.y - objectCenter.y) * reverse.y,
  );
  return clampAlongRay(objectCenter, reverse, along, table);
}

export function constrainAngularEstimate(
  raw: Vec2,
  objectCenter: Vec2,
  pottingDirection: Vec2,
  diameterMm: number,
): Vec2 {
  const reverse = reversePottingDirection(pottingDirection);
  const offset = { x: raw.x - objectCenter.x, y: raw.y - objectCenter.y };
  const mag = Math.hypot(offset.x, offset.y);
  let direction =
    mag > FAR_SIDE_EPS
      ? { x: offset.x / mag, y: offset.y / mag }
      : reverse;
  const along = direction.x * reverse.x + direction.y * reverse.y;
  if (along <= FAR_SIDE_EPS) {
    direction = farSideFallback(direction, reverse);
  }
  return {
    x: objectCenter.x + direction.x * diameterMm,
    y: objectCenter.y + direction.y * diameterMm,
  };
}

export function nudgeAblationEstimate(
  estimate: Vec2,
  key: string,
  kind: AblationKind,
  objectCenter: Vec2,
  pottingDirection: Vec2,
  diameterMm: number,
  table: TableConfig,
  stepMm: number,
): Vec2 {
  const motion = ablationMotion(key);
  if (!motion) {
    return estimate;
  }
  if (kind === "radial") {
    const reverse = reversePottingDirection(pottingDirection);
    const along =
      (estimate.x - objectCenter.x) * reverse.x +
      (estimate.y - objectCenter.y) * reverse.y;
    const nextAlong =
      motion === "farther" ? along + stepMm : motion === "closer" ? along - stepMm : along;
    return constrainRadialEstimate(
      {
        x: objectCenter.x + reverse.x * nextAlong,
        y: objectCenter.y + reverse.y * nextAlong,
      },
      objectCenter,
      pottingDirection,
      table,
    );
  }
  if (motion !== "left" && motion !== "right") {
    return constrainAngularEstimate(
      estimate,
      objectCenter,
      pottingDirection,
      diameterMm,
    );
  }
  const angle = (motion === "left" ? stepMm : -stepMm) / Math.max(diameterMm, 1);
  const offset = {
    x: estimate.x - objectCenter.x,
    y: estimate.y - objectCenter.y,
  };
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return constrainAngularEstimate(
    {
      x: objectCenter.x + offset.x * cos - offset.y * sin,
      y: objectCenter.y + offset.x * sin + offset.y * cos,
    },
    objectCenter,
    pottingDirection,
    diameterMm,
  );
}

function ablationMotion(
  key: string,
): "farther" | "closer" | "left" | "right" | null {
  const normalized = key.length === 1 ? key.toLowerCase() : key;
  if (normalized === "ArrowUp" || normalized === "w") {
    return "farther";
  }
  if (normalized === "ArrowDown" || normalized === "s") {
    return "closer";
  }
  if (normalized === "ArrowLeft" || normalized === "a") {
    return "left";
  }
  if (normalized === "ArrowRight" || normalized === "d") {
    return "right";
  }
  return null;
}

function farSideFallback(direction: Vec2, reverse: Vec2): Vec2 {
  const side = { x: -reverse.y, y: reverse.x };
  const sideAmount = direction.x * side.x + direction.y * side.y;
  const chosen = sideAmount < 0 ? { x: -side.x, y: -side.y } : side;
  const mixed = {
    x: reverse.x + chosen.x,
    y: reverse.y + chosen.y,
  };
  const mag = Math.hypot(mixed.x, mixed.y) || 1;
  return { x: mixed.x / mag, y: mixed.y / mag };
}

function clampAlongRay(
  origin: Vec2,
  direction: Vec2,
  distanceMm: number,
  table: TableConfig,
): Vec2 {
  let low = MIN_RADIAL_DISTANCE_MM;
  let high = Math.max(distanceMm, MIN_RADIAL_DISTANCE_MM);
  const candidate = pointOnRay(origin, direction, high);
  if (isBallOnTable(candidate, table)) {
    return candidate;
  }
  for (let step = 0; step < 24; step += 1) {
    const mid = (low + high) / 2;
    if (isBallOnTable(pointOnRay(origin, direction, mid), table)) {
      low = mid;
    } else {
      high = mid;
    }
  }
  return pointOnRay(origin, direction, low);
}

function pointOnRay(origin: Vec2, direction: Vec2, distanceMm: number): Vec2 {
  return {
    x: origin.x + direction.x * distanceMm,
    y: origin.y + direction.y * distanceMm,
  };
}
