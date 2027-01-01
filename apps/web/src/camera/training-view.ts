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
export const ADDRESS_LOOK_CORRIDOR_MM = 180;
export const OUTER_FRAME_MARGIN_MM = 40;
export const DEFAULT_TOP_DOWN_HEIGHT_MM = 2200;
export const MIN_TOP_DOWN_HEIGHT_MM = 700;
export const MAX_TOP_DOWN_HEIGHT_MM = 4200;
export const TOP_DOWN_PAN_LIMIT_MM = 900;
export const TOP_DOWN_PAN_STEP_MM = 80;
export const TOP_DOWN_ZOOM_STEP_MM = 140;
export const VIEW_YAW_STEP_DEG = 4;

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
  const eye = freeEyePosition(runtime, view);
  const clamped = clampOutsideOuterFrame(eye, runtime.table);
  return { x: clamped.x, y: clamped.y, z: view.eyeHeightMm };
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
  const addressed =
    lateralMm <= ADDRESS_LATERAL_TOLERANCE_MM &&
    headingErrorDeg <= ADDRESS_HEADING_TOLERANCE_DEG &&
    behindMm >= ADDRESS_BEHIND_MIN_MM &&
    behindMm <= ADDRESS_BEHIND_MAX_MM &&
    lookOnCorridor;
  return {
    addressed,
    lateralMm,
    headingErrorDeg,
    behindMm,
    lookOnCorridor,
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
  };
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
  const tx =
    Math.abs(dirX) < 1e-6
      ? Number.POSITIVE_INFINITY
      : runtime.table.outerLengthMm / 2 / Math.abs(dirX);
  const ty =
    Math.abs(dirY) < 1e-6
      ? Number.POSITIVE_INFINITY
      : runtime.table.outerWidthMm / 2 / Math.abs(dirY);
  const halfLength = runtime.table.outerLengthMm / 2;
  const halfWidth = runtime.table.outerWidthMm / 2;
  if (tx <= ty) {
    const signX = dirX >= 0 ? 1 : -1;
    return {
      x: signX * (halfLength + distanceMm),
      y: dirY * tx,
    };
  }
  const signY = dirY >= 0 ? 1 : -1;
  return {
    x: dirX * ty,
    y: signY * (halfWidth + distanceMm),
  };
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
