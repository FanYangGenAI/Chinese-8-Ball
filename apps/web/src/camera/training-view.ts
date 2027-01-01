import type { RuntimeConfig, TableConfig, Vec2 } from "@chinese-8-ball/geometry";
import * as THREE from "three";
import {
  CROUCH_MIN_EYE_HEIGHT_MM,
  clampTrainingEyeHeight,
  defaultNaturalYawDeg,
} from "./observation";

export const ADDRESS_BEHIND_CUE_MM = 700;
export const ADDRESS_LATERAL_TOLERANCE_MM = 80;
export const ADDRESS_HEADING_TOLERANCE_DEG = 4;
export const ADDRESS_BEHIND_MIN_MM = 500;
export const ADDRESS_BEHIND_MAX_MM = 1000;
export const PLACE_LATERAL_TOLERANCE_MM = 280;
export const PLACE_BEHIND_MIN_MM = 250;
export const PLACE_BEHIND_MAX_MM = 2400;
export const ADDRESS_LOOK_CORRIDOR_MM = 180;
export const ADDRESS_LOOK_OBJECT_MM = 160;
export const OUTER_FRAME_MARGIN_MM = 40;
export const DEFAULT_TOP_DOWN_HEIGHT_MM = 2200;
export const MIN_TOP_DOWN_HEIGHT_MM = 700;
export const MAX_TOP_DOWN_HEIGHT_MM = 4200;
export const TOP_DOWN_PAN_LIMIT_MM = 900;
export const TOP_DOWN_PAN_STEP_MM = 80;
export const TOP_DOWN_ZOOM_STEP_MM = 140;
export const VIEW_YAW_STEP_DEG = 4;
export const VIEW_LOOK_STEP_DEG = 3;
export const FREE_STANCE_MIN_MM = 200;
export const FREE_STANCE_MAX_MM = 900;
export const APPROACH_RANGE_MM = 800;
export const APPROACH_CONE_DEG = 32;
export const APPROACH_MIN_BEHIND_MM = 200;

export type Vec3 = { x: number; y: number; z: number };

export type TrainingLayoutPose = {
  cue: Vec2;
  object: Vec2;
};

export type TrainingViewState = {
  mode: "free" | "address" | "review";
  yawDeg: number;
  stanceDistanceMm: number;
  eyeHeightMm: number;
  lookHeadingDeg: number;
  lookPitchDeg: number;
  lookCustomized: boolean;
  fovDeg: number;
  reviewTopDown: boolean;
  reviewEye: Vec3 | null;
  topDownCenter: Vec2;
  topDownHeightMm: number;
  approachT: number;
};

export type AddressCheck = {
  addressed: boolean;
  lateralMm: number;
  headingErrorDeg: number;
  behindMm: number;
  lookOnCorridor: boolean;
};

export function defaultTrainingView(runtime: RuntimeConfig): TrainingViewState {
  const yawDeg = defaultNaturalYawDeg();
  const eye = freeEyePosition(runtime, {
    yawDeg,
    stanceDistanceMm: runtime.player.stanceDistanceToTableEdgeMm,
    eyeHeightMm: runtime.player.eyeHeightMm,
  });
  const look = lookToward(
    eye,
    { x: 0, y: 0, z: runtime.table.ballCenterFromFloorMm },
  );
  return {
    mode: "free",
    yawDeg,
    stanceDistanceMm: runtime.player.stanceDistanceToTableEdgeMm,
    eyeHeightMm: runtime.player.eyeHeightMm,
    lookHeadingDeg: look.headingDeg,
    lookPitchDeg: look.pitchDeg,
    lookCustomized: false,
    fovDeg: runtime.display.fovDeg,
    reviewTopDown: false,
    reviewEye: null,
    topDownCenter: { x: 0, y: 0 },
    topDownHeightMm: DEFAULT_TOP_DOWN_HEIGHT_MM,
    approachT: 0,
  };
}

export function standingEyeHeightMm(runtime: RuntimeConfig): number {
  return runtime.player.eyeHeightMm;
}

export function clampViewEyeHeight(
  runtime: RuntimeConfig,
  eyeHeightMm: number,
): number {
  return clampTrainingEyeHeight(eyeHeightMm, standingEyeHeightMm(runtime));
}

export function isOutsideOuterFrame(point: Vec2, table: TableConfig): boolean {
  return (
    Math.abs(point.x) > table.outerLengthMm / 2 ||
    Math.abs(point.y) > table.outerWidthMm / 2
  );
}

export function clampOutsideOuterFrame(
  point: Vec2,
  table: TableConfig,
  marginMm = OUTER_FRAME_MARGIN_MM,
): Vec2 {
  const halfLength = table.outerLengthMm / 2;
  const halfWidth = table.outerWidthMm / 2;
  if (isOutsideOuterFrame(point, table)) {
    return point;
  }
  const toRight = halfLength - point.x;
  const toLeft = point.x + halfLength;
  const toTop = halfWidth - point.y;
  const toBottom = point.y + halfWidth;
  const nearest = Math.min(toRight, toLeft, toTop, toBottom);
  if (nearest === toRight) {
    return { x: halfLength + marginMm, y: point.y };
  }
  if (nearest === toLeft) {
    return { x: -(halfLength + marginMm), y: point.y };
  }
  if (nearest === toTop) {
    return { x: point.x, y: halfWidth + marginMm };
  }
  return { x: point.x, y: -(halfWidth + marginMm) };
}

export function cueToObjectDirection(layout: TrainingLayoutPose): Vec2 | null {
  const dx = layout.object.x - layout.cue.x;
  const dy = layout.object.y - layout.cue.y;
  const mag = Math.hypot(dx, dy);
  if (mag < 1e-6) {
    return null;
  }
  return { x: dx / mag, y: dy / mag };
}

export function addressEyePosition(
  layout: TrainingLayoutPose,
  eyeHeightMm: number,
): Vec3 {
  const direction = cueToObjectDirection(layout) ?? { x: 1, y: 0 };
  return {
    x: layout.cue.x - direction.x * ADDRESS_BEHIND_CUE_MM,
    y: layout.cue.y - direction.y * ADDRESS_BEHIND_CUE_MM,
    z: eyeHeightMm,
  };
}

export function freeEyePosition(
  runtime: RuntimeConfig,
  view: Pick<TrainingViewState, "yawDeg" | "stanceDistanceMm" | "eyeHeightMm">,
): Vec3 {
  const yaw = (view.yawDeg * Math.PI) / 180;
  const stand = standPointOnRail(runtime, yaw, view.stanceDistanceMm);
  const clamped = clampOutsideOuterFrame(stand, runtime.table);
  return { x: clamped.x, y: clamped.y, z: view.eyeHeightMm };
}

export function currentEyePosition(
  runtime: RuntimeConfig,
  view: TrainingViewState,
  layout: TrainingLayoutPose,
): Vec3 {
  if (view.mode === "address") {
    return addressEyePosition(layout, view.eyeHeightMm);
  }
  if (view.mode === "review" && view.reviewTopDown) {
    return {
      x: view.topDownCenter.x,
      y: view.topDownCenter.y,
      z: runtime.table.clothFromFloorMm + view.topDownHeightMm,
    };
  }
  if (view.mode === "review") {
    if (view.reviewEye) {
      return { ...view.reviewEye, z: view.eyeHeightMm };
    }
    const yaw = (view.yawDeg * Math.PI) / 180;
    const stand = standPointOnRail(runtime, yaw, view.stanceDistanceMm);
    return { x: stand.x, y: stand.y, z: view.eyeHeightMm };
  }
  const outer = freeEyePosition(runtime, view);
  const approachT = clamp(view.approachT, 0, 1);
  if (approachT <= 0) {
    return { x: outer.x, y: outer.y, z: view.eyeHeightMm };
  }
  const target = addressEyePosition(layout, view.eyeHeightMm);
  return {
    x: outer.x + (target.x - outer.x) * approachT,
    y: outer.y + (target.y - outer.y) * approachT,
    z: view.eyeHeightMm,
  };
}

export function currentLookTarget(
  runtime: RuntimeConfig,
  view: TrainingViewState,
  layout: TrainingLayoutPose,
): Vec3 {
  if (view.mode === "review" && view.reviewTopDown) {
    return {
      x: view.topDownCenter.x,
      y: view.topDownCenter.y,
      z: runtime.table.clothFromFloorMm,
    };
  }
  const eye = currentEyePosition(runtime, view, layout);
  const heading = lookHeadingForView(runtime, view, layout, eye);
  const pitch = view.lookCustomized
    ? view.lookPitchDeg
    : lookToward(eye, defaultLookPoint(runtime, layout)).pitchDeg;
  const direction = directionFromHeadingPitch(heading, pitch);
  return {
    x: eye.x + direction.x * 1200,
    y: eye.y + direction.y * 1200,
    z: eye.z + direction.z * 1200,
  };
}

export function lookHeadingForView(
  runtime: RuntimeConfig,
  view: TrainingViewState,
  layout: TrainingLayoutPose,
  eye: Vec3,
): number {
  if (view.lookCustomized) {
    return view.lookHeadingDeg;
  }
  if (view.mode === "address") {
    const direction = cueToObjectDirection(layout);
    if (direction) {
      return (Math.atan2(direction.y, direction.x) * 180) / Math.PI;
    }
  }
  return lookToward(eye, defaultLookPoint(runtime, layout)).headingDeg;
}

export function evaluateAddress(
  runtime: RuntimeConfig,
  view: TrainingViewState,
  layout: TrainingLayoutPose,
): AddressCheck {
  const eye = currentEyePosition(runtime, view, layout);
  const look = currentLookTarget(runtime, view, layout);
  return evaluateAddressPose(
    eye,
    look,
    layout,
    runtime.table.ballCenterFromFloorMm,
  );
}

export function evaluateAddressPose(
  eye: Vec3,
  look: Vec3,
  layout: TrainingLayoutPose,
  ballCenterZMm: number,
): AddressCheck {
  const direction = cueToObjectDirection(layout);
  if (!direction) {
    return {
      addressed: false,
      lateralMm: Number.POSITIVE_INFINITY,
      headingErrorDeg: Number.POSITIVE_INFINITY,
      behindMm: 0,
      lookOnCorridor: false,
    };
  }

  const fromCue = { x: eye.x - layout.cue.x, y: eye.y - layout.cue.y };
  const behindMm = -(fromCue.x * direction.x + fromCue.y * direction.y);
  const lateralMm = Math.abs(fromCue.x * direction.y - fromCue.y * direction.x);
  const lookDir = {
    x: look.x - eye.x,
    y: look.y - eye.y,
  };
  const lookMag = Math.hypot(lookDir.x, lookDir.y) || 1;
  const heading = {
    x: lookDir.x / lookMag,
    y: lookDir.y / lookMag,
  };
  const cosine = Math.min(
    1,
    Math.max(-1, heading.x * direction.x + heading.y * direction.y),
  );
  const headingErrorDeg = (Math.acos(cosine) * 180) / Math.PI;
  const lookHit = lookPlaneHit(eye, look, ballCenterZMm);
  const lookOnCorridor = lookHit
    ? distanceToSegmentMm(lookHit, layout.cue, layout.object) <=
      ADDRESS_LOOK_CORRIDOR_MM
    : false;
  const lookOnObject = lookHit
    ? Math.hypot(lookHit.x - layout.object.x, lookHit.y - layout.object.y) <=
      ADDRESS_LOOK_OBJECT_MM
    : false;
  const lookOnTargetArea = lookOnCorridor || lookOnObject;
  const addressed =
    lateralMm <= PLACE_LATERAL_TOLERANCE_MM &&
    behindMm >= PLACE_BEHIND_MIN_MM &&
    behindMm <= PLACE_BEHIND_MAX_MM &&
    lookOnTargetArea;
  return {
    addressed,
    lateralMm,
    headingErrorDeg,
    behindMm,
    lookOnCorridor: lookOnTargetArea,
  };
}

export function snapToAddress(
  runtime: RuntimeConfig,
  view: TrainingViewState,
  layout: TrainingLayoutPose,
): TrainingViewState {
  const eye = addressEyePosition(layout, view.eyeHeightMm);
  const look = lookToward(eye, defaultLookPoint(runtime, layout));
  const direction = cueToObjectDirection(layout);
  return {
    ...view,
    mode: "address",
    lookHeadingDeg: direction
      ? (Math.atan2(direction.y, direction.x) * 180) / Math.PI
      : look.headingDeg,
    lookPitchDeg: look.pitchDeg,
    lookCustomized: true,
    reviewTopDown: false,
    reviewEye: null,
    approachT: 1,
  };
}

export function leaveAddressToFree(
  runtime: RuntimeConfig,
  view: TrainingViewState,
  layout: TrainingLayoutPose,
): TrainingViewState {
  const eye = currentEyePosition(runtime, view, layout);
  const clamped = clampOutsideOuterFrame(eye, runtime.table);
  return {
    ...view,
    mode: "free",
    yawDeg: (Math.atan2(clamped.y, clamped.x) * 180) / Math.PI,
    stanceDistanceMm: nearestStanceDistanceMm(runtime, clamped),
    lookCustomized: true,
    reviewTopDown: false,
    approachT: 0,
  };
}

export function releaseAddressToApproach(
  runtime: RuntimeConfig,
  view: TrainingViewState,
  layout: TrainingLayoutPose,
): TrainingViewState {
  if (view.mode !== "address" && view.approachT <= 0) {
    return view;
  }
  const eye = currentEyePosition(runtime, view, layout);
  const look = currentLookTarget(runtime, view, layout);
  const heading = lookToward(eye, look);
  const yawDeg =
    Math.hypot(eye.x, eye.y) > 1
      ? (Math.atan2(eye.y, eye.x) * 180) / Math.PI
      : view.yawDeg;
  return {
    ...view,
    mode: "free",
    yawDeg,
    stanceDistanceMm: Math.max(
      FREE_STANCE_MIN_MM,
      nearestStanceDistanceMm(runtime, eye),
    ),
    lookHeadingDeg: heading.headingDeg,
    lookPitchDeg: heading.pitchDeg,
    lookCustomized: true,
    reviewTopDown: false,
    reviewEye: null,
    approachT: Math.max(view.approachT, view.mode === "address" ? 1 : 0),
  };
}

export function canApproachShotLine(
  runtime: RuntimeConfig,
  view: TrainingViewState,
  layout: TrainingLayoutPose,
): boolean {
  const direction = cueToObjectDirection(layout);
  if (!direction) {
    return false;
  }
  const outer = freeEyePosition(runtime, {
    yawDeg: view.yawDeg,
    stanceDistanceMm: view.stanceDistanceMm,
    eyeHeightMm: view.eyeHeightMm,
  });
  const fromCue = {
    x: outer.x - layout.cue.x,
    y: outer.y - layout.cue.y,
  };
  const behindMm = -(fromCue.x * direction.x + fromCue.y * direction.y);
  if (behindMm < APPROACH_MIN_BEHIND_MM) {
    return false;
  }
  const mag = Math.hypot(fromCue.x, fromCue.y) || 1;
  const cosine = Math.min(
    1,
    Math.max(
      -1,
      (fromCue.x / mag) * -direction.x + (fromCue.y / mag) * -direction.y,
    ),
  );
  return (Math.acos(cosine) * 180) / Math.PI <= APPROACH_CONE_DEG;
}

export function adjustObserveDistance(
  runtime: RuntimeConfig,
  view: TrainingViewState,
  layout: TrainingLayoutPose,
  deltaMm: number,
  reviewing: boolean,
): TrainingViewState {
  let next = view.mode === "address" ? releaseAddressToApproach(runtime, view, layout) : view;
  if (reviewing) {
    return {
      ...next,
      mode: "review",
      reviewTopDown: false,
      reviewEye: null,
      approachT: 0,
      stanceDistanceMm: clamp(next.stanceDistanceMm + deltaMm, 0, FREE_STANCE_MAX_MM),
    };
  }

  if (deltaMm < 0) {
    const closerMm = -deltaMm;
    if (next.approachT > 0 || canApproachShotLine(runtime, next, layout)) {
      return {
        ...next,
        mode: "free",
        reviewTopDown: false,
        reviewEye: null,
        stanceDistanceMm: next.stanceDistanceMm,
        approachT: clamp(next.approachT + closerMm / APPROACH_RANGE_MM, 0, 1),
      };
    }
    return {
      ...next,
      mode: "free",
      reviewTopDown: false,
      reviewEye: null,
      approachT: 0,
      stanceDistanceMm: clamp(
        next.stanceDistanceMm + deltaMm,
        FREE_STANCE_MIN_MM,
        FREE_STANCE_MAX_MM,
      ),
    };
  }

  if (next.approachT > 0) {
    const remaining = next.approachT - deltaMm / APPROACH_RANGE_MM;
    if (remaining > 0) {
      return {
        ...next,
        mode: "free",
        reviewTopDown: false,
        reviewEye: null,
        approachT: remaining,
      };
    }
    return {
      ...next,
      mode: "free",
      reviewTopDown: false,
      reviewEye: null,
      approachT: 0,
      lookCustomized: false,
      stanceDistanceMm: clamp(
        next.stanceDistanceMm + deltaMm * (1 - next.approachT),
        FREE_STANCE_MIN_MM,
        FREE_STANCE_MAX_MM,
      ),
    };
  }

  return {
    ...next,
    mode: "free",
    reviewTopDown: false,
    reviewEye: null,
    approachT: 0,
    stanceDistanceMm: clamp(
      next.stanceDistanceMm + deltaMm,
      FREE_STANCE_MIN_MM,
      FREE_STANCE_MAX_MM,
    ),
  };
}

export function turnObserveLook(
  view: TrainingViewState,
  deltaDeg: number,
): TrainingViewState {
  return {
    ...view,
    lookHeadingDeg: view.lookHeadingDeg + deltaDeg,
    lookCustomized: true,
  };
}

export function isShotLineApproach(view: TrainingViewState): boolean {
  return view.mode === "address" || view.approachT > 0;
}

export function enterTopDownView(view: TrainingViewState): TrainingViewState {
  return {
    ...view,
    mode: "review",
    reviewTopDown: true,
    reviewEye: null,
    topDownCenter: { x: 0, y: 0 },
    topDownHeightMm: DEFAULT_TOP_DOWN_HEIGHT_MM,
  };
}

export function isDefaultTopDownView(view: TrainingViewState): boolean {
  return (
    view.reviewTopDown &&
    Math.abs(view.topDownCenter.x) < 0.5 &&
    Math.abs(view.topDownCenter.y) < 0.5 &&
    Math.abs(view.topDownHeightMm - DEFAULT_TOP_DOWN_HEIGHT_MM) < 0.5
  );
}

export function panTopDownView(
  view: TrainingViewState,
  dxMm: number,
  dyMm: number,
): TrainingViewState {
  return {
    ...view,
    topDownCenter: {
      x: clamp(view.topDownCenter.x + dxMm, -TOP_DOWN_PAN_LIMIT_MM, TOP_DOWN_PAN_LIMIT_MM),
      y: clamp(view.topDownCenter.y + dyMm, -TOP_DOWN_PAN_LIMIT_MM, TOP_DOWN_PAN_LIMIT_MM),
    },
  };
}

export function zoomTopDownView(
  view: TrainingViewState,
  deltaMm: number,
): TrainingViewState {
  return {
    ...view,
    topDownHeightMm: clamp(
      view.topDownHeightMm + deltaMm,
      MIN_TOP_DOWN_HEIGHT_MM,
      MAX_TOP_DOWN_HEIGHT_MM,
    ),
  };
}

export function topDownPanFromDrag(
  dxPx: number,
  dyPx: number,
  heightMm: number,
  fovDeg: number,
  viewportHeightPx: number,
): Vec2 {
  const visibleHeightMm =
    2 * heightMm * Math.tan((fovDeg * Math.PI) / 360);
  const mmPerPx = visibleHeightMm / Math.max(viewportHeightPx, 1);
  return {
    x: -dxPx * mmPerPx,
    y: dyPx * mmPerPx,
  };
}

export function orbitViewYaw(
  view: TrainingViewState,
  deltaDeg: number,
): TrainingViewState {
  return {
    ...view,
    yawDeg: view.yawDeg + deltaDeg,
  };
}

export function applyTrainingCamera(
  camera: THREE.PerspectiveCamera,
  runtime: RuntimeConfig,
  view: TrainingViewState,
  layout: TrainingLayoutPose,
): void {
  const eye = currentEyePosition(runtime, view, layout);
  const target = currentLookTarget(runtime, view, layout);
  const topDown = view.mode === "review" && view.reviewTopDown;
  camera.up.set(0, topDown ? 1 : 0, topDown ? 0 : 1);
  camera.fov = view.fovDeg;
  camera.near = 20;
  camera.far = 20000;
  camera.position.set(eye.x, eye.y, eye.z);
  camera.lookAt(target.x, target.y, target.z);
  camera.updateProjectionMatrix();
}

export function lookToward(
  eye: Vec3,
  target: Vec3,
): { headingDeg: number; pitchDeg: number } {
  const dx = target.x - eye.x;
  const dy = target.y - eye.y;
  const dz = target.z - eye.z;
  const horizontal = Math.hypot(dx, dy) || 1;
  return {
    headingDeg: (Math.atan2(dy, dx) * 180) / Math.PI,
    pitchDeg: (Math.atan2(dz, horizontal) * 180) / Math.PI,
  };
}

export function directionFromHeadingPitch(
  headingDeg: number,
  pitchDeg: number,
): Vec3 {
  const heading = (headingDeg * Math.PI) / 180;
  const pitch = (pitchDeg * Math.PI) / 180;
  return {
    x: Math.cos(heading) * Math.cos(pitch),
    y: Math.sin(heading) * Math.cos(pitch),
    z: Math.sin(pitch),
  };
}

export function defaultLookPoint(
  runtime: RuntimeConfig,
  layout: TrainingLayoutPose,
): Vec3 {
  return {
    x: (layout.cue.x + layout.object.x) / 2,
    y: (layout.cue.y + layout.object.y) / 2,
    z: runtime.table.ballCenterFromFloorMm,
  };
}

function lookPlaneHit(eye: Vec3, look: Vec3, zMm: number): Vec2 | null {
  const dz = look.z - eye.z;
  if (Math.abs(dz) < 1e-6) {
    return null;
  }
  const t = (zMm - eye.z) / dz;
  if (t <= 0) {
    return null;
  }
  return {
    x: eye.x + (look.x - eye.x) * t,
    y: eye.y + (look.y - eye.y) * t,
  };
}

function distanceToSegmentMm(point: Vec2, start: Vec2, end: Vec2): number {
  const vx = end.x - start.x;
  const vy = end.y - start.y;
  const mag2 = vx * vx + vy * vy;
  if (mag2 < 1e-9) {
    return Math.hypot(point.x - start.x, point.y - start.y);
  }
  const t = Math.min(
    1,
    Math.max(0, ((point.x - start.x) * vx + (point.y - start.y) * vy) / mag2),
  );
  return Math.hypot(point.x - (start.x + vx * t), point.y - (start.y + vy * t));
}

function standPointOnRail(
  runtime: RuntimeConfig,
  yaw: number,
  distanceMm: number,
): Vec2 {
  const dirX = Math.cos(yaw);
  const dirY = Math.sin(yaw);
  const halfLength = runtime.table.outerLengthMm / 2;
  const halfWidth = runtime.table.outerWidthMm / 2;
  const radius = Math.max(0, distanceMm);
  let bestT = Number.POSITIVE_INFINITY;

  const consider = (t: number): void => {
    if (t > 1e-6 && t < bestT) {
      bestT = t;
    }
  };

  if (Math.abs(dirX) > 1e-9) {
    const rightT = (halfLength + radius) / dirX;
    if (rightT > 0 && Math.abs(dirY * rightT) <= halfWidth + 1e-6) {
      consider(rightT);
    }
    const leftT = -(halfLength + radius) / dirX;
    if (leftT > 0 && Math.abs(dirY * leftT) <= halfWidth + 1e-6) {
      consider(leftT);
    }
  }
  if (Math.abs(dirY) > 1e-9) {
    const topT = (halfWidth + radius) / dirY;
    if (topT > 0 && Math.abs(dirX * topT) <= halfLength + 1e-6) {
      consider(topT);
    }
    const bottomT = -(halfWidth + radius) / dirY;
    if (bottomT > 0 && Math.abs(dirX * bottomT) <= halfLength + 1e-6) {
      consider(bottomT);
    }
  }

  if (radius > 1e-6) {
    const corners: Array<[number, number, number, number]> = [
      [halfLength, halfWidth, 1, 1],
      [halfLength, -halfWidth, 1, -1],
      [-halfLength, halfWidth, -1, 1],
      [-halfLength, -halfWidth, -1, -1],
    ];
    for (const [cx, cy, sx, sy] of corners) {
      const hitT = outerCornerHitT(dirX, dirY, cx, cy, radius);
      if (hitT === null) {
        continue;
      }
      const x = dirX * hitT;
      const y = dirY * hitT;
      if (x * sx >= halfLength - 1e-6 && y * sy >= halfWidth - 1e-6) {
        consider(hitT);
      }
    }
  }

  if (!Number.isFinite(bestT)) {
    const fallback = Math.hypot(halfLength, halfWidth) + radius;
    return { x: dirX * fallback, y: dirY * fallback };
  }
  return { x: dirX * bestT, y: dirY * bestT };
}

function outerCornerHitT(
  dirX: number,
  dirY: number,
  cx: number,
  cy: number,
  radius: number,
): number | null {
  const projected = dirX * cx + dirY * cy;
  const constant = cx * cx + cy * cy - radius * radius;
  const discriminant = projected * projected - constant;
  if (discriminant < 0) {
    return null;
  }
  const root = Math.sqrt(discriminant);
  const farT = projected + root;
  const nearT = projected - root;
  if (farT > 1e-6) {
    return farT;
  }
  if (nearT > 1e-6) {
    return nearT;
  }
  return null;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function nearestStanceDistanceMm(runtime: RuntimeConfig, point: Vec2): number {
  const halfLength = runtime.table.outerLengthMm / 2;
  const halfWidth = runtime.table.outerWidthMm / 2;
  const dx = Math.max(0, Math.abs(point.x) - halfLength);
  const dy = Math.max(0, Math.abs(point.y) - halfWidth);
  return Math.min(800, Math.max(200, Math.hypot(dx, dy) || 400));
}

export { CROUCH_MIN_EYE_HEIGHT_MM };
