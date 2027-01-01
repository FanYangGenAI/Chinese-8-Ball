import { firstContact, shotGeometry, type FirstContact } from "./ghost-ball.js";
import { DEFAULT_TABLE, type TableConfig } from "./table.js";
import {
  EPSILON,
  add,
  distance,
  dot,
  length,
  normalize,
  perp,
  scale,
  sub,
  type Vec2,
} from "./vec.js";

export type CoreErrors = {
  positionErrorMm: number;
  radialErrorMm: number;
  tangentialErrorMm: number;
  /** Null when the estimate coincides with the object-ball center. */
  directionErrorDeg: number | null;
  judgedCorrect: boolean;
};

export type SecondaryErrors = {
  lateralErrorMm: number | null;
  longitudinalErrorMm: number | null;
  aimDirectionErrorDeg: number | null;
  thickness: ThicknessResult;
};

export type ThicknessResult =
  | { kind: "undefined-no-cue" }
  | { kind: "miss" }
  | {
      kind: "hit" | "graze";
      estimatedThickness: number;
      intendedThickness: number | null;
      /** Positive means the estimated hit is thicker than the intended stun contact. */
      thicknessDelta: number | null;
    };

export type ExplanatoryErrors = {
  directionErrorDeg: number | null;
  objectDirectionErrorDeg: number | null;
  pocketLateralDeviationMm: number | null;
  collision: FirstContact["kind"] | "undefined-no-cue";
};

export type AimErrors = CoreErrors & SecondaryErrors & ExplanatoryErrors;

/** Geometric equality tolerance, not a human visual scoring threshold. */
const CORRECT_POSITION_MM = 0.05;
const CORRECT_ANGLE_DEG = 0.05;

export function tangentialAxis(pottingDirection: Vec2): Vec2 {
  return perp(pottingDirection);
}

export function coreErrors(
  estimate: Vec2,
  objectCenter: Vec2,
  pocketAim: Vec2,
  table: TableConfig = DEFAULT_TABLE,
): CoreErrors | null {
  const shot = shotGeometry(objectCenter, pocketAim, table);
  if (!shot) {
    return null;
  }
  const diameter = table.ballDiameterMm;
  const fromObject = sub(estimate, objectCenter);
  const radialErrorMm = length(fromObject) - diameter;
  const tangentialErrorMm = dot(sub(estimate, shot.ghostCenter), tangentialAxis(shot.pottingDirection));
  const positionErrorMm = distance(estimate, shot.ghostCenter);
  const directionErrorDeg = directionAngleDeg(estimate, objectCenter, shot.pottingDirection);
  const judgedCorrect =
    positionErrorMm <= CORRECT_POSITION_MM &&
    Math.abs(radialErrorMm) <= CORRECT_POSITION_MM &&
    Math.abs(tangentialErrorMm) <= CORRECT_POSITION_MM &&
    directionErrorDeg !== null &&
    Math.abs(directionErrorDeg) <= CORRECT_ANGLE_DEG;

  return {
    positionErrorMm,
    radialErrorMm,
    tangentialErrorMm,
    directionErrorDeg,
    judgedCorrect,
  };
}

export function directionAngleDeg(
  estimate: Vec2,
  objectCenter: Vec2,
  pottingDirection: Vec2,
): number | null {
  const v = sub(estimate, objectCenter);
  if (length(v) < EPSILON) {
    return null;
  }
  const t = tangentialAxis(pottingDirection);
  const reverse = scale(pottingDirection, -1);
  return (Math.atan2(dot(v, t), dot(v, reverse)) * 180) / Math.PI;
}

export function summarizeDirectionErrors(
  angles: ReadonlyArray<number | null>,
): { count: number; meanDeg: number | null; meanAbsDeg: number | null } {
  const defined = angles.filter((value): value is number => value !== null);
  if (defined.length === 0) {
    return { count: 0, meanDeg: null, meanAbsDeg: null };
  }
  const sum = defined.reduce((total, value) => total + value, 0);
  const absSum = defined.reduce((total, value) => total + Math.abs(value), 0);
  return {
    count: defined.length,
    meanDeg: sum / defined.length,
    meanAbsDeg: absSum / defined.length,
  };
}

export function mirrorPoint(point: Vec2, axis: "x" | "y" = "x"): Vec2 {
  return axis === "x" ? { x: point.x, y: -point.y } : { x: -point.x, y: point.y };
}

export function aimErrors(input: {
  estimate: Vec2;
  objectCenter: Vec2;
  pocketAim: Vec2;
  cueCenter?: Vec2;
  table?: TableConfig;
}): AimErrors | null {
  const table = input.table ?? DEFAULT_TABLE;
  const core = coreErrors(input.estimate, input.objectCenter, input.pocketAim, table);
  const shot = shotGeometry(input.objectCenter, input.pocketAim, table);
  if (!core || !shot) {
    return null;
  }

  if (!input.cueCenter) {
    return {
      ...core,
      lateralErrorMm: null,
      longitudinalErrorMm: null,
      aimDirectionErrorDeg: null,
      thickness: { kind: "undefined-no-cue" },
      objectDirectionErrorDeg: null,
      pocketLateralDeviationMm: null,
      collision: "undefined-no-cue",
    };
  }

  const intendedAim = normalize(sub(shot.ghostCenter, input.cueCenter));
  const estimatedAim = normalize(sub(input.estimate, input.cueCenter));
  let lateralErrorMm: number | null = null;
  let longitudinalErrorMm: number | null = null;
  let aimDirectionErrorDeg: number | null = null;

  if (intendedAim) {
    const delta = sub(input.estimate, shot.ghostCenter);
    longitudinalErrorMm = dot(delta, intendedAim);
    lateralErrorMm = dot(delta, perp(intendedAim));
  }
  if (intendedAim && estimatedAim) {
    const cosine = Math.min(1, Math.max(-1, dot(estimatedAim, intendedAim)));
    const sign = Math.sign(dot(estimatedAim, perp(intendedAim))) || 1;
    aimDirectionErrorDeg = ((Math.acos(cosine) * 180) / Math.PI) * (sign < 0 ? -1 : 1);
    if (Math.abs(aimDirectionErrorDeg) < EPSILON) {
      aimDirectionErrorDeg = 0;
    }
  }

  const collision = estimatedAim
    ? firstContact(input.cueCenter, estimatedAim, input.objectCenter, table)
    : firstContact(input.cueCenter, { x: 0, y: 0 }, input.objectCenter, table);

  const intendedContact = intendedAim
    ? firstContact(input.cueCenter, intendedAim, input.objectCenter, table)
    : null;

  let thickness: ThicknessResult;
  let objectDirectionErrorDeg: number | null = null;
  let pocketLateralDeviationMm: number | null = null;

  if (collision.kind === "miss" || !collision.transmitsMotion || !collision.objectDirection) {
    thickness = collision.kind === "graze" ? { kind: "graze", estimatedThickness: 0, intendedThickness: null, thicknessDelta: null } : { kind: "miss" };
  } else {
    const estimatedThickness = thicknessFromImpact(
      collision.impactParameterMm,
      table.ballDiameterMm,
    );
    const intendedThickness =
      intendedContact && intendedContact.kind !== "miss"
        ? thicknessFromImpact(intendedContact.impactParameterMm, table.ballDiameterMm)
        : null;
    thickness = {
      kind: collision.kind,
      estimatedThickness,
      intendedThickness,
      thicknessDelta:
        intendedThickness === null ? null : estimatedThickness - intendedThickness,
    };
    objectDirectionErrorDeg = signedAngleDeg(collision.objectDirection, shot.pottingDirection);
    pocketLateralDeviationMm = pocketDeviationMm(
      input.objectCenter,
      collision.objectDirection,
      input.pocketAim,
      shot.pottingDirection,
    );
    if (pocketLateralDeviationMm === null) {
      objectDirectionErrorDeg = signedAngleDeg(
        collision.objectDirection,
        shot.pottingDirection,
      );
    }
  }

  return {
    ...core,
    lateralErrorMm,
    longitudinalErrorMm,
    aimDirectionErrorDeg,
    thickness,
    objectDirectionErrorDeg,
    pocketLateralDeviationMm,
    collision: collision.kind,
  };
}

function thicknessFromImpact(impactParameterMm: number | null, diameter: number): number {
  if (impactParameterMm === null) {
    return 0;
  }
  return Math.max(0, 1 - Math.abs(impactParameterMm) / diameter);
}

function signedAngleDeg(from: Vec2, to: Vec2): number {
  const cross = from.x * to.y - from.y * to.x;
  const cosine = Math.min(1, Math.max(-1, dot(from, to)));
  const angle = (Math.acos(cosine) * 180) / Math.PI;
  return cross < 0 ? -angle : angle;
}

export function pocketDeviationMm(
  objectCenter: Vec2,
  objectDirection: Vec2,
  pocketAim: Vec2,
  pottingDirection: Vec2,
): number | null {
  const closing = dot(objectDirection, pottingDirection);
  if (closing <= 1e-6) {
    return null;
  }
  const travel = distance(objectCenter, pocketAim) / closing;
  const hit = add(objectCenter, scale(objectDirection, travel));
  return dot(sub(hit, pocketAim), perp(pottingDirection));
}
