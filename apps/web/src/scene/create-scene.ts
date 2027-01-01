import { pocketProfileById, type RuntimeConfig } from "@chinese-8-ball/geometry";
import * as THREE from "three";
import { createTableMaterials, type TableMaterials } from "./materials";
import { createJoyFurniture } from "./joy-furniture";
import {
  extractCushionNosePaths,
  extractedJawNosesMatchContour,
} from "./pocket-mesh";
import { createPocketDebugOverlay, type OverlayFocus } from "./pocket-overlay";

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
  setReviewVisibility: (options: { hideNet?: boolean; hideShade?: boolean }) => void;
} {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#16110e");
  scene.up.set(0, 0, 1);

  const hemi = new THREE.HemisphereLight("#fff4dc", "#2a2118", 0.55);
  const key = new THREE.DirectionalLight("#fff6e4", 0.95);
  key.position.set(0, -200, 2800);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.radius = 3;
  key.shadow.bias = -0.0004;
  key.shadow.camera.near = 200;
  key.shadow.camera.far = 5000;
  key.shadow.camera.left = -2200;
  key.shadow.camera.right = 2200;
  key.shadow.camera.top = 2200;
  key.shadow.camera.bottom = -2200;
  const fill = new THREE.DirectionalLight("#d7e7ff", 0.28);
  fill.position.set(900, 700, 1400);
  scene.add(hemi, key, fill);

  const materials = createTableMaterials();
  const root = new THREE.Group();
  scene.add(root);
  let overlayFocus: OverlayFocus = "corner";
  let currentRuntime = runtime;
  let furniture = new THREE.Group();
  let overlay = createPocketDebugOverlay(currentRuntime, overlayFocus);
  overlay.visible = false;
  scene.add(overlay);

  const ballMeshes = new Map<string, THREE.Mesh>();
  let clothHeightMm = runtime.table.clothFromFloorMm;
  let ballCenterZMm = runtime.table.ballCenterFromFloorMm;

  const rebuildTable = (next: RuntimeConfig) => {
    for (const mesh of ballMeshes.values()) {
      root.remove(mesh);
    }
    disposeGroup(root);
    currentRuntime = next;
    clothHeightMm = next.table.clothFromFloorMm;
    ballCenterZMm = next.table.ballCenterFromFloorMm;
    furniture = createJoyFurniture(next);
    root.add(furniture);
    const nosePaths = extractCushionNosePaths(furniture);
    for (const pocketId of ["top-right", "top-side"] as const) {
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
    }
  };

  const setGhostVisible = (visible: boolean) => {
    const ghost = ballMeshes.get("ghost");
    if (ghost) {
      ghost.visible = visible;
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
    setReviewVisibility: ({ hideNet = false, hideShade = false }) => {
      furniture.traverse((node) => {
        if (node.name === "pocket-net") {
          node.visible = !hideNet;
        }
        if (node.name === "contact-shade") {
          node.visible = !hideShade;
        }
      });
    },
    rebuildTable,
    setEnvironment: (texture) => {
      scene.environment = texture;
      scene.environmentIntensity = 0.18;
    },
    dispose: () => {
      disposeGroup(root);
      materials.dispose();
    },
  };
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
