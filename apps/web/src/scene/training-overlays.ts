import type { Vec2 } from "@chinese-8-ball/geometry";
import * as THREE from "three";

export type OverlayState = {
  estimate: Vec2 | null;
  trueGhost: Vec2 | null;
  cue: Vec2;
  object: Vec2;
  pocketAim: Vec2;
  pocketOpening: Vec2 | null;
  windowLeftEnd: Vec2 | null;
  windowRightEnd: Vec2 | null;
  estimatePathEnd: Vec2 | null;
  estimateHitPoint: Vec2 | null;
  showEstimateGhost: boolean;
  showBlindMarker: boolean;
  showTrueGhost: boolean;
  showHelpers: boolean;
  showPottingGuide: boolean;
  showDistanceCircle: boolean;
  showTargetPocket: boolean;
  ballDiameterMm: number;
};

export type TrainingOverlays = {
  group: THREE.Group;
  update: (state: OverlayState, ballCenterZMm: number) => void;
  dispose: () => void;
};

export function createTrainingOverlays(ballRadiusMm: number): TrainingOverlays {
  const group = new THREE.Group();
  group.name = "training-overlays";

  const estimateGhost = new THREE.Mesh(
    new THREE.SphereGeometry(ballRadiusMm, 32, 24),
    new THREE.MeshPhysicalMaterial({
      color: "#1eb6ff",
      emissive: "#0a6ea8",
      emissiveIntensity: 0.45,
      roughness: 0.22,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    }),
  );
  const trueGhost = new THREE.Mesh(
    new THREE.SphereGeometry(ballRadiusMm, 32, 24),
    new THREE.MeshPhysicalMaterial({
      color: "#ff9a1f",
      emissive: "#a85a00",
      emissiveIntensity: 0.4,
      roughness: 0.24,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    }),
  );
  const marker = new THREE.Group();
  const markerMat = new THREE.LineBasicMaterial({ color: "#ffe08a" });
  marker.add(
    lineFromPoints(
      [
        [-10, 0, 0],
        [10, 0, 0],
      ],
      markerMat,
    ),
    lineFromPoints(
      [
        [0, -10, 0],
        [0, 10, 0],
      ],
      markerMat,
    ),
  );

  const pottingLine = makeLine("#f0d48a");
  const pottingGuide = makeLine("#f0d48a");
  const distanceCircle = makeCircle("#9fd4b4");
  const trueAimLine = makeLine("#ff9a1f");
  const estimateAimLine = makeLine("#1eb6ff");
  const errorLine = makeLine("#ff8f8f");
  const windowLeftLine = makeLine("#9dffb0");
  const windowRightLine = makeLine("#9dffb0");
  const estimatePathLine = makeLine("#7ad7ff");
  const hitMarker = new THREE.Mesh(
    new THREE.SphereGeometry(8, 16, 12),
    new THREE.MeshBasicMaterial({ color: "#7ad7ff" }),
  );
  hitMarker.name = "estimate-hit-marker";
  const targetPocket = new THREE.Mesh(
    new THREE.RingGeometry(70, 96, 48),
    new THREE.MeshBasicMaterial({
      color: "#d7ff6a",
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.95,
      depthTest: false,
      depthWrite: false,
    }),
  );
  targetPocket.name = "target-pocket-marker";
  targetPocket.renderOrder = 8;

  group.add(
    estimateGhost,
    trueGhost,
    marker,
    pottingLine,
    pottingGuide,
    distanceCircle,
    trueAimLine,
    estimateAimLine,
    errorLine,
    windowLeftLine,
    windowRightLine,
    estimatePathLine,
    hitMarker,
    targetPocket,
  );

  return {
    group,
    update: (state, ballCenterZMm) => {
      estimateGhost.visible = Boolean(state.estimate) && state.showEstimateGhost;
      trueGhost.visible = Boolean(state.trueGhost) && state.showTrueGhost;
      marker.visible = Boolean(state.estimate) && state.showBlindMarker;
      targetPocket.visible = Boolean(state.pocketOpening) && state.showTargetPocket;
      if (state.pocketOpening) {
        targetPocket.position.set(
          state.pocketOpening.x,
          state.pocketOpening.y,
          ballCenterZMm - ballRadiusMm + 8,
        );
      }
      if (state.estimate) {
        estimateGhost.position.set(state.estimate.x, state.estimate.y, ballCenterZMm);
        marker.position.set(state.estimate.x, state.estimate.y, ballCenterZMm + 2);
      }
      if (state.trueGhost) {
        trueGhost.position.set(state.trueGhost.x, state.trueGhost.y, ballCenterZMm);
      }

      const helpers = state.showHelpers;
      setLine(
        pottingLine,
        helpers,
        state.object,
        state.pocketAim,
        ballCenterZMm + 1,
      );
      const reverseEnd = reverseGuideEnd(
        state.object,
        state.pocketAim,
        state.ballDiameterMm,
      );
      setLine(
        pottingGuide,
        state.showPottingGuide && !helpers,
        state.pocketAim,
        reverseEnd,
        ballCenterZMm + 1,
      );
      setCircle(
        distanceCircle,
        state.showDistanceCircle,
        state.object,
        state.ballDiameterMm,
        ballCenterZMm + 1.2,
      );
      setLine(
        trueAimLine,
        helpers && Boolean(state.trueGhost),
        state.cue,
        state.trueGhost ?? state.cue,
        ballCenterZMm + 1.4,
      );
      setLine(
        estimateAimLine,
        helpers && Boolean(state.estimate),
        state.cue,
        state.estimate ?? state.cue,
        ballCenterZMm + 1.8,
      );
      setLine(
        errorLine,
        helpers && Boolean(state.estimate) && Boolean(state.trueGhost),
        state.estimate ?? state.cue,
        state.trueGhost ?? state.cue,
        ballCenterZMm + 2.2,
      );
      setLine(
        windowLeftLine,
        helpers && Boolean(state.windowLeftEnd),
        state.object,
        state.windowLeftEnd ?? state.object,
        ballCenterZMm + 2.6,
      );
      setLine(
        windowRightLine,
        helpers && Boolean(state.windowRightEnd),
        state.object,
        state.windowRightEnd ?? state.object,
        ballCenterZMm + 2.6,
      );
      setLine(
        estimatePathLine,
        helpers && Boolean(state.estimatePathEnd),
        state.object,
        state.estimatePathEnd ?? state.object,
        ballCenterZMm + 3,
      );
      hitMarker.visible = helpers && Boolean(state.estimateHitPoint);
      if (state.estimateHitPoint) {
        hitMarker.position.set(
          state.estimateHitPoint.x,
          state.estimateHitPoint.y,
          ballCenterZMm,
        );
      }
    },
    dispose: () => {
      group.traverse((node) => {
        if (node instanceof THREE.Mesh || node instanceof THREE.Line) {
          node.geometry.dispose();
          const material = node.material;
          if (Array.isArray(material)) {
            material.forEach((item) => item.dispose());
          } else {
            material.dispose();
          }
        }
      });
    },
  };
}

function makeLine(color: string): THREE.Line {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(6), 3));
  return new THREE.Line(geometry, new THREE.LineBasicMaterial({ color }));
}

function makeCircle(color: string): THREE.LineLoop {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.BufferAttribute(new Float32Array(64 * 3), 3),
  );
  return new THREE.LineLoop(geometry, new THREE.LineBasicMaterial({ color }));
}

function reverseGuideEnd(object: Vec2, pocketAim: Vec2, diameterMm: number): Vec2 {
  const dx = object.x - pocketAim.x;
  const dy = object.y - pocketAim.y;
  const mag = Math.hypot(dx, dy) || 1;
  const extend = diameterMm * 2.4;
  return {
    x: object.x + (dx / mag) * extend,
    y: object.y + (dy / mag) * extend,
  };
}

function setCircle(
  line: THREE.LineLoop,
  visible: boolean,
  center: Vec2,
  radiusMm: number,
  z: number,
): void {
  line.visible = visible;
  const positions = line.geometry.getAttribute("position") as THREE.BufferAttribute;
  for (let index = 0; index < 64; index += 1) {
    const angle = (index / 64) * Math.PI * 2;
    positions.setXYZ(
      index,
      center.x + Math.cos(angle) * radiusMm,
      center.y + Math.sin(angle) * radiusMm,
      z,
    );
  }
  positions.needsUpdate = true;
}

function setLine(
  line: THREE.Line,
  visible: boolean,
  start: Vec2,
  end: Vec2,
  z: number,
): void {
  line.visible = visible;
  const positions = line.geometry.getAttribute("position") as THREE.BufferAttribute;
  positions.setXYZ(0, start.x, start.y, z);
  positions.setXYZ(1, end.x, end.y, z);
  positions.needsUpdate = true;
}

function lineFromPoints(
  points: Array<[number, number, number]>,
  material: THREE.LineBasicMaterial,
): THREE.Line {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(points.flat(), 3),
  );
  return new THREE.Line(geometry, material);
}
