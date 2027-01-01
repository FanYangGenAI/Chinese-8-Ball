import type { Vec2 } from "@chinese-8-ball/geometry";
import * as THREE from "three";

export function pickBallCenterPlane(
  camera: THREE.Camera,
  ndc: { x: number; y: number },
  ballCenterZMm: number,
): Vec2 | null {
  return pickHorizontalPlane(camera, ndc, ballCenterZMm);
}

export function pickHorizontalPlane(
  camera: THREE.Camera,
  ndc: { x: number; y: number },
  zMm: number,
): Vec2 | null {
  const raycaster = new THREE.Raycaster();
  raycaster.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), camera);
  const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -zMm);
  const hit = new THREE.Vector3();
  const point = raycaster.ray.intersectPlane(plane, hit);
  if (!point) {
    return null;
  }
  return { x: point.x, y: point.y };
}

export function pointerNdc(
  event: PointerEvent,
  element: HTMLElement,
): { x: number; y: number } {
  const rect = element.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1,
    y: -((event.clientY - rect.top) / Math.max(rect.height, 1)) * 2 + 1,
  };
}
