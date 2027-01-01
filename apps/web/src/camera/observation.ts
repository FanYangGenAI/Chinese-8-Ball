import {
  shotGeometry,
  type PocketId,
  type RuntimeConfig,
  type Vec2,
} from "@chinese-8-ball/geometry";
import * as THREE from "three";

export type ObservationMode = "natural" | "basic" | "aim-line" | "top-down";

export type ViewState = {
  mode: ObservationMode;
  yawDeg: number;
  eyeHeightMm: number;
  stanceDistanceMm: number;
  leanMm: number;
  fovDeg: number;
  clothHeightMm: number;
};

/** Minimum crouch eye height used by training observation. */
export const CROUCH_MIN_EYE_HEIGHT_MM = 980;

export function clampTrainingEyeHeight(
  eyeHeightMm: number,
  standingMaxMm: number,
): number {
  return Math.min(
    standingMaxMm,
    Math.max(CROUCH_MIN_EYE_HEIGHT_MM, eyeHeightMm),
  );
}

export function defaultNaturalYawDeg(): number {
  // Stand on the near long rail, offset from the table center so the default
  // view is not parked on a potting line or aim line.
  return -68;
}

export function distanceToLineMm(
  point: Vec2,
  start: Vec2,
  end: Vec2,
): number {
  const vx = end.x - start.x;
  const vy = end.y - start.y;
  const mag = Math.hypot(vx, vy) || 1;
  return Math.abs((point.x - start.x) * vy - (point.y - start.y) * vx) / mag;
}

export function naturalObservationLineDistances(
  runtime: RuntimeConfig,
  view: ViewState,
  layout: { cue: Vec2; object: Vec2; pocketId: PocketId },
): { aimLineMm: number; pottingLineMm: number } {
  const pose = observationPose(runtime, view, layout);
  const pocketAim =
    runtime.pockets.find((pocket) => pocket.id === layout.pocketId)?.aimPoint ??
    layout.object;
  const shot = shotGeometry(layout.object, pocketAim, runtime.table);
  const ghost = shot?.ghostCenter ?? layout.object;
  return {
    aimLineMm: distanceToLineMm(pose.eye, layout.cue, ghost),
    pottingLineMm: distanceToLineMm(pose.eye, layout.object, pocketAim),
  };
}

export function observationPose(
  runtime: RuntimeConfig,
  view: ViewState,
  layout: { cue: Vec2; object: Vec2; pocketId: PocketId },
): {
  eye: { x: number; y: number; z: number };
  target: { x: number; y: number; z: number };
  up: { x: number; y: number; z: number };
} {
  const target = lookTarget(runtime, layout, view.mode);
  return {
    eye: eyePosition(runtime, view, layout, target),
    target,
    up:
      view.mode === "top-down"
        ? { x: 0, y: 1, z: 0 }
        : { x: 0, y: 0, z: 1 },
  };
}

export function applyObservationCamera(
  camera: THREE.PerspectiveCamera,
  runtime: RuntimeConfig,
  view: ViewState,
  layout: { cue: Vec2; object: Vec2; pocketId: PocketId },
): void {
  camera.up.set(0, view.mode === "top-down" ? 1 : 0, view.mode === "top-down" ? 0 : 1);
  camera.fov = view.fovDeg;
  camera.near = 20;
  camera.far = 20000;

  const target = lookTarget(runtime, layout, view.mode);
  const eye = eyePosition(runtime, view, layout, target);
  camera.position.set(eye.x, eye.y, eye.z);
  camera.lookAt(target.x, target.y, target.z);
  camera.updateProjectionMatrix();
}

function eyePosition(
  runtime: RuntimeConfig,
  view: ViewState,
  layout: { cue: Vec2; object: Vec2; pocketId: PocketId },
  target: { x: number; y: number; z: number },
): { x: number; y: number; z: number } {
  const eyeZ = view.eyeHeightMm - view.leanMm * 0.15;
  if (view.mode === "top-down") {
    return { x: 0, y: 0, z: view.clothHeightMm + 2200 };
  }

  if (view.mode === "basic" || view.mode === "aim-line") {
    const shot = shotGeometry(
      layout.object,
      runtime.pockets.find((pocket) => pocket.id === layout.pocketId)?.aimPoint ??
        layout.object,
      runtime.table,
    );
    if (shot) {
      if (view.mode === "basic") {
        const back = {
          x: shot.ghostCenter.x - shot.pottingDirection.x * 900,
          y: shot.ghostCenter.y - shot.pottingDirection.y * 900,
        };
        return placeOutsideTable(runtime, back, view.stanceDistanceMm, eyeZ);
      }
      const aim = {
        x: shot.ghostCenter.x - layout.cue.x,
        y: shot.ghostCenter.y - layout.cue.y,
      };
      const mag = Math.hypot(aim.x, aim.y) || 1;
      const back = {
        x: layout.cue.x - (aim.x / mag) * 800,
        y: layout.cue.y - (aim.y / mag) * 800,
      };
      return placeOutsideTable(runtime, back, view.stanceDistanceMm, eyeZ);
    }
  }

  const yaw = (view.yawDeg * Math.PI) / 180;
  const stand = standPointOnRail(runtime, yaw, view.stanceDistanceMm + view.leanMm);
  void target;
  return { x: stand.x, y: stand.y, z: eyeZ };
}

function lookTarget(
  runtime: RuntimeConfig,
  layout: { cue: Vec2; object: Vec2; pocketId: PocketId },
  mode: ObservationMode,
): { x: number; y: number; z: number } {
  const z = runtime.table.ballCenterFromFloorMm;
  if (mode === "top-down") {
    return { x: 0, y: 0, z: runtime.table.clothFromFloorMm };
  }
  if (mode === "aim-line") {
    return { x: layout.object.x, y: layout.object.y, z };
  }
  if (mode === "basic") {
    return { x: layout.object.x, y: layout.object.y, z };
  }
  return {
    x: (layout.cue.x + layout.object.x) / 2,
    y: (layout.cue.y + layout.object.y) / 2,
    z,
  };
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

function placeOutsideTable(
  runtime: RuntimeConfig,
  hint: Vec2,
  stanceMm: number,
  eyeZ: number,
): { x: number; y: number; z: number } {
  const yaw = Math.atan2(hint.y, hint.x);
  const stand = standPointOnRail(runtime, yaw, stanceMm);
  return { x: stand.x, y: stand.y, z: eyeZ };
}
