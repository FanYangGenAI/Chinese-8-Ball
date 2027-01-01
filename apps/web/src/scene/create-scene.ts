import { POCKET_IDS, pocketProfileById, type RuntimeConfig } from "@chinese-8-ball/geometry";
import * as THREE from "three";
import { createTableMaterials, type TableMaterials } from "./materials";
import { createJoyFurniture, disposeFurnitureMaterials } from "./joy-furniture";
import {
  extractCushionNosePaths,
  extractedJawNosesMatchContour,
} from "./pocket-mesh";
import { createPocketDebugOverlay, type OverlayFocus } from "./pocket-overlay";
import { RectAreaLightUniformsLib } from "three/addons/lights/RectAreaLightUniformsLib.js";

RectAreaLightUniformsLib.init();

export type BallPose = {
  id: "cue" | "object" | "ghost";
  x: number;
  y: number;
};

export type TableScene = {
  scene: THREE.Scene;
  clothHeightMm: number;
  ballCenterZMm: number;
  setBalls: (balls: BallPose[]) => void;
  setGhostVisible: (visible: boolean) => void;
  rebuildTable: (runtime: RuntimeConfig) => void;
  setEnvironment: (texture: THREE.Texture) => void;
  dispose: () => void;
};

export function createTableScene(
  runtime: RuntimeConfig,
): TableScene & {
  setOverlayVisible: (visible: boolean, focus?: OverlayFocus) => void;
  setReviewVisibility: (options: {
    hideNet?: boolean;
    hideShade?: boolean;
    hideBallShadows?: boolean;
    orthoLighting?: boolean;
  }) => void;
} {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#16110e");
  scene.up.set(0, 0, 1);

  const hemi = new THREE.HemisphereLight("#fff3dc", "#4a4036", 0.62);
  const lamp = new THREE.RectAreaLight("#fff1d8", 3.05, 2460, 1280);
  lamp.position.set(0, 0, runtime.table.clothFromFloorMm + 1480);
  lamp.lookAt(0, 0, runtime.table.clothFromFloorMm);
  const orthoKey = new THREE.DirectionalLight("#ffe8d2", 0.92);
  orthoKey.position.set(0, 0, runtime.table.clothFromFloorMm + 2400);
  orthoKey.target.position.set(0, 0, runtime.table.clothFromFloorMm);
  orthoKey.visible = false;
  const key = new THREE.DirectionalLight("#fff4e4", 0.38);
  key.position.set(60, -40, 2600);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.radius = 8;
  key.shadow.normalBias = 0.4;
  key.shadow.bias = -0.00035;
  key.shadow.camera.near = 200;
  key.shadow.camera.far = 5000;
  key.shadow.camera.left = -2200;
  key.shadow.camera.right = 2200;
  key.shadow.camera.top = 2200;
  key.shadow.camera.bottom = -2200;
  const fill = new THREE.DirectionalLight("#e7eef8", 0.2);
  fill.position.set(-860, -920, 1180);
  const oppositeFill = new THREE.DirectionalLight("#ffe8d6", 0.2);
  oppositeFill.position.set(860, 920, 1180);
  const nearInnerFill = new THREE.DirectionalLight("#ffe4d0", 0.42);
  nearInnerFill.position.set(0, -1500, runtime.table.clothFromFloorMm + 280);
  nearInnerFill.target.position.set(0, 620, runtime.table.clothFromFloorMm + 28);
  const farInnerFill = new THREE.DirectionalLight("#ffe4d0", 0.42);
  farInnerFill.position.set(0, 1500, runtime.table.clothFromFloorMm + 280);
  farInnerFill.target.position.set(0, -620, runtime.table.clothFromFloorMm + 28);
  scene.add(
    hemi,
    lamp,
    orthoKey,
    orthoKey.target,
    key,
    fill,
    oppositeFill,
    nearInnerFill,
    nearInnerFill.target,
    farInnerFill,
    farInnerFill.target,
  );

  const materials = createTableMaterials();
  const root = new THREE.Group();
  scene.add(root);
  let overlayFocus: OverlayFocus = "top-right";
  let currentRuntime = runtime;
  let furniture = new THREE.Group();
  let overlay = createPocketDebugOverlay(currentRuntime, overlayFocus);
  overlay.visible = false;
  scene.add(overlay);

  const ballMeshes = new Map<string, THREE.Mesh>();
  const ballShadows = new Map<string, THREE.Mesh>();
  let clothHeightMm = runtime.table.clothFromFloorMm;
  let ballCenterZMm = runtime.table.ballCenterFromFloorMm;

  const rebuildTable = (next: RuntimeConfig) => {
    for (const mesh of ballMeshes.values()) {
      root.remove(mesh);
    }
    for (const mesh of ballShadows.values()) {
      root.remove(mesh);
    }
    disposeGroup(root);
    currentRuntime = next;
    clothHeightMm = next.table.clothFromFloorMm;
    ballCenterZMm = next.table.ballCenterFromFloorMm;
    furniture = createJoyFurniture(next);
    root.add(furniture);
    const nosePaths = extractCushionNosePaths(furniture);
    for (const pocketId of POCKET_IDS) {
      const report = extractedJawNosesMatchContour(
        nosePaths,
        pocketProfileById(pocketId, next.table),
      );
      if (report.unmatched > 0) {
        console.warn("extracted jaw nose mismatch", pocketId, report);
      }
    }
    scene.remove(overlay);
    overlay = createPocketDebugOverlay(next, overlayFocus, nosePaths);
    overlay.visible = false;
    scene.add(overlay);
    for (const mesh of ballMeshes.values()) {
      mesh.position.z = ballCenterZMm;
      root.add(mesh);
    }
    for (const mesh of ballShadows.values()) {
      mesh.position.z = clothHeightMm + 0.4;
      root.add(mesh);
    }
  };

  const setBalls = (balls: BallPose[]) => {
    for (const ball of balls) {
      let mesh = ballMeshes.get(ball.id);
      if (!mesh) {
        mesh = createBall(ball.id, runtime.table.ballRadiusMm, materials);
        ballMeshes.set(ball.id, mesh);
        root.add(mesh);
      }
      mesh.position.set(ball.x, ball.y, ballCenterZMm);
      let shadow = ballShadows.get(ball.id);
      if (!shadow) {
        shadow = createBallContactShadow(runtime.table.ballRadiusMm);
        ballShadows.set(ball.id, shadow);
        root.add(shadow);
      }
      shadow.position.set(ball.x, ball.y, clothHeightMm + 0.4);
      shadow.visible = ball.id !== "ghost" && Math.hypot(ball.x, ball.y) < 1800;
    }
  };

  const setGhostVisible = (visible: boolean) => {
    const ghost = ballMeshes.get("ghost");
    if (ghost) {
      ghost.visible = visible;
    }
    const ghostShadow = ballShadows.get("ghost");
    if (ghostShadow) {
      ghostShadow.visible = false;
    }
  };

  rebuildTable(runtime);

  return {
    scene,
    get clothHeightMm() {
      return clothHeightMm;
    },
    get ballCenterZMm() {
      return ballCenterZMm;
    },
    setBalls,
    setGhostVisible,
    setOverlayVisible: (visible, focus = overlayFocus) => {
      if (focus !== overlayFocus) {
        overlayFocus = focus;
        scene.remove(overlay);
        overlay = createPocketDebugOverlay(
          currentRuntime,
          overlayFocus,
          extractCushionNosePaths(furniture),
        );
        scene.add(overlay);
      }
      overlay.visible = visible;
    },
    setReviewVisibility: ({
      hideNet = false,
      hideShade = false,
      hideBallShadows = false,
      orthoLighting = false,
    }) => {
      furniture.traverse((node) => {
        if (node.name === "pocket-net") {
          node.visible = !hideNet;
        }
        if (node.name === "contact-shade") {
          node.visible = !hideShade;
        }
      });
      for (const [id, shadow] of ballShadows.entries()) {
        const ball = ballMeshes.get(id);
        shadow.visible =
          !hideBallShadows &&
          id !== "ghost" &&
          Boolean(ball) &&
          Math.hypot(ball?.position.x ?? 0, ball?.position.y ?? 0) < 1800;
      }
      lamp.visible = !orthoLighting;
      orthoKey.visible = orthoLighting;
    },
    rebuildTable,
    setEnvironment: (texture) => {
      scene.environment = texture;
      scene.environmentIntensity = 0.12;
      // RoomEnvironment is Y-up; the table scene is Z-up, so rotate the
      // room ceiling onto +Z instead of the far long rail.
      scene.environmentRotation.set(Math.PI / 2, 0, 0);
    },
    dispose: () => {
      disposeGroup(root);
      materials.dispose();
      disposeFurnitureMaterials();
    },
  };
}

function createBallContactShadow(radiusMm: number): THREE.Mesh {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas 2D context is unavailable.");
  }
  const gradient = ctx.createRadialGradient(32, 32, 6, 32, 32, 30);
  gradient.addColorStop(0, "rgba(0,0,0,0.34)");
  gradient.addColorStop(0.55, "rgba(0,0,0,0.12)");
  gradient.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  const material = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(radiusMm * 1.35, 24), material);
  mesh.name = "ball-contact-shadow";
  mesh.renderOrder = 1;
  return mesh;
}

function createBall(
  id: BallPose["id"],
  radiusMm: number,
  materials: TableMaterials,
): THREE.Mesh {
  const material =
    id === "cue" ? materials.cue : id === "ghost" ? materials.ghost : materials.object;
  const ball = new THREE.Mesh(new THREE.SphereGeometry(radiusMm, 48, 32), material);
  ball.castShadow = id !== "ghost";
  ball.receiveShadow = true;
  ball.visible = id !== "ghost";
  return ball;
}

function disposeGroup(group: THREE.Group): void {
  for (const child of [...group.children]) {
    group.remove(child);
    child.traverse((node) => {
      if (node instanceof THREE.Mesh) {
        node.geometry.dispose();
      }
    });
  }
}
