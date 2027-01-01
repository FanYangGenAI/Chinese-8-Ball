import type { Vec2 } from "@chinese-8-ball/geometry";

export function nudgeStepMm(shiftKey: boolean): number {
  return shiftKey ? 5 : 1;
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
  if (key === "ArrowUp") {
    return { x: estimate.x + forward.x * stepMm, y: estimate.y + forward.y * stepMm };
  }
  if (key === "ArrowDown") {
    return { x: estimate.x - forward.x * stepMm, y: estimate.y - forward.y * stepMm };
  }
  if (key === "ArrowRight") {
    return { x: estimate.x + right.x * stepMm, y: estimate.y + right.y * stepMm };
  }
  if (key === "ArrowLeft") {
    return { x: estimate.x - right.x * stepMm, y: estimate.y - right.y * stepMm };
  }
  return estimate;
}
