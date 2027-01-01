import type { TableConfig } from "./table.js";
import { DEFAULT_TABLE } from "./table.js";
import { dot, length, normalize, scale, sub, type Vec2 } from "./vec.js";

export type StrokeKind = "stun" | "follow" | "draw";
export type SpeedKind = "slow" | "medium" | "fast";

export type StrokeInput = {
  kind: StrokeKind;
  speed: SpeedKind;
  /** Positive is left english from the shooter's view along the aim line. */
  sidespin: number;
  gearingOutside: boolean;
};

export type ThrowResult = {
  cutAngleDeg: number;
  throwAngleDeg: number;
  direction: Vec2;
  model: string;
};

export const DEFAULT_STROKE: StrokeInput = {
  kind: "stun",
  speed: "medium",
  sidespin: 0,
  gearingOutside: false,
};

const MAX_STUN_THROW_DEG = 4.2;

export function applyThrow(
  lineOfCenters: Vec2,
  cueAim: Vec2,
  stroke: StrokeInput = DEFAULT_STROKE,
  table: TableConfig = DEFAULT_TABLE,
): ThrowResult | null {
  const n = normalize(lineOfCenters);
  const aim = normalize(cueAim);
  if (!n || !aim) {
    return null;
  }
  const closing = dot(aim, n);
  if (closing <= 1e-6) {
    return null;
  }
  const cutAngleDeg = (Math.acos(Math.min(1, Math.max(-1, closing))) * 180) / Math.PI;
  if (stroke.gearingOutside) {
    return {
      cutAngleDeg,
      throwAngleDeg: 0,
      direction: n,
      model: table.throwModel,
    };
  }

  const tangent = sub(aim, scale(n, closing));
  const tangentDir = normalize(tangent);
  const stunThrow = stunThrowDeg(cutAngleDeg, stroke.speed, table.ballFriction);
  const strokeScale = stroke.kind === "stun" ? 1 : 0.25;
  const spinThrow = stroke.sidespin * 2.4 * (0.35 + 0.65 * Math.sin((cutAngleDeg * Math.PI) / 180));
  const throwAngleDeg = stunThrow * strokeScale + spinThrow;
  if (!tangentDir || Math.abs(throwAngleDeg) < 1e-9) {
    return {
      cutAngleDeg,
      throwAngleDeg: 0,
      direction: n,
      model: table.throwModel,
    };
  }

  const radians = (throwAngleDeg * Math.PI) / 180;
  const direction = normalize({
    x: n.x * Math.cos(radians) + tangentDir.x * Math.sin(radians),
    y: n.y * Math.cos(radians) + tangentDir.y * Math.sin(radians),
  });
  return {
    cutAngleDeg,
    throwAngleDeg,
    direction: direction ?? n,
    model: table.throwModel,
  };
}

function stunThrowDeg(cutAngleDeg: number, speed: SpeedKind, friction: number): number {
  const t = Math.min(1, Math.max(0, cutAngleDeg / 90));
  const shape = 4 * t * (1 - t);
  const speedScale = speed === "slow" ? 1.15 : speed === "fast" ? 0.55 : 1;
  const frictionScale = friction / 0.06;
  return MAX_STUN_THROW_DEG * shape * speedScale * frictionScale;
}

export function comparisonStrokes(): StrokeInput[] {
  return [
    DEFAULT_STROKE,
    { kind: "follow", speed: "medium", sidespin: 0, gearingOutside: false },
    { kind: "draw", speed: "medium", sidespin: 0, gearingOutside: false },
    { kind: "stun", speed: "medium", sidespin: 0, gearingOutside: true },
  ];
}

export function cueAimFromCenters(cueCenter: Vec2, ghostCenter: Vec2): Vec2 | null {
  return normalize(sub(ghostCenter, cueCenter));
}

export function tangentLength(cueAim: Vec2, lineOfCenters: Vec2): number {
  const aim = normalize(cueAim);
  const n = normalize(lineOfCenters);
  if (!aim || !n) {
    return 0;
  }
  return length(sub(aim, scale(n, dot(aim, n))));
}
