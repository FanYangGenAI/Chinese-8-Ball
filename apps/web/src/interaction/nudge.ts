import type { Vec2 } from "@chinese-8-ball/geometry";

export function nudgeStepMm(shiftKey: boolean): number {
  return shiftKey ? 5 : 1;
}

export function isNudgeKey(key: string): boolean {
  return nudgeDirection(key) !== null;
}

export function nudgeEstimate(
  estimate: Vec2,
  key: string,
  cueToObject: Vec2,
  stepMm: number,
): Vec2 {
  const mag = Math.hypot(cueToObject.x, cueToObject.y) || 1;
  const forward = { x: cueToObject.x / mag, y: cueToObject.y / mag };
  const right = { x: forward.y, y: -forward.x };
  const direction = nudgeDirection(key);
  if (direction === "forward") {
    return { x: estimate.x + forward.x * stepMm, y: estimate.y + forward.y * stepMm };
  }
  if (direction === "back") {
    return { x: estimate.x - forward.x * stepMm, y: estimate.y - forward.y * stepMm };
  }
  if (direction === "right") {
    return { x: estimate.x + right.x * stepMm, y: estimate.y + right.y * stepMm };
  }
  if (direction === "left") {
    return { x: estimate.x - right.x * stepMm, y: estimate.y - right.y * stepMm };
  }
  return estimate;
}

function nudgeDirection(key: string): "forward" | "back" | "left" | "right" | null {
  const normalized = key.length === 1 ? key.toLowerCase() : key;
  if (normalized === "ArrowUp" || normalized === "w") {
    return "forward";
  }
  if (normalized === "ArrowDown" || normalized === "s") {
    return "back";
  }
  if (normalized === "ArrowRight" || normalized === "d") {
    return "right";
  }
  if (normalized === "ArrowLeft" || normalized === "a") {
    return "left";
  }
  return null;
}
