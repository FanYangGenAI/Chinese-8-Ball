import type { RuntimeConfig } from "@chinese-8-ball/geometry";
import * as THREE from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createTableMaterials } from "./materials";
import { createJoyFurniture } from "./joy-furniture";
import type { BallPose, TableScene } from "./create-scene";

export async function createGlbTableScene(runtime: RuntimeConfig): Promise<TableScene> {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#16110e");
  scene.up.set(0, 0, 1);
  const hemi = new THREE.HemisphereLight("#fff4dc", "#2a2118", 0.55);
  const key = new THREE.DirectionalLight("#fff6e4", 0.95);
  key.position.set(0, -200, 2800);
  scene.add(hemi, key);

  const materials = createTableMaterials();
  const root = new THREE.Group();
  scene.add(root);
  const ballMeshes = new Map<string, THREE.Mesh>();
  let clothHeightMm = runtime.table.clothFromFloorMm;
  let ballCenterZMm = runtime.table.ballCenterFromFloorMm;

  const mountTable = async (next: RuntimeConfig) => {
    for (const mesh of ballMeshes.values()) {
      root.remove(mesh);
    }
    disposeGroup(root);
    clothHeightMm = next.table.clothFromFloorMm;
    ballCenterZMm = next.table.ballCenterFromFloorMm;
    root.add(await loadJoyGlbTable(next));
    for (const mesh of ballMeshes.values()) {
      mesh.position.z = ballCenterZMm;
      root.add(mesh);
    }
  };

  await mountTable(runtime);

  return {
    scene,
    get clothHeightMm() {
      return clothHeightMm;
    },
    get ballCenterZMm() {
      return ballCenterZMm;
    },
    setBalls: (balls: BallPose[]) => {
      for (const ball of balls) {
        let mesh = ballMeshes.get(ball.id);
        if (!mesh) {
          const material =
            ball.id === "cue"
              ? materials.cue
              : ball.id === "ghost"
                ? materials.ghost
                : materials.object;
          mesh = new THREE.Mesh(
            new THREE.SphereGeometry(runtime.table.ballRadiusMm, 32, 24),
            material,
          );
          mesh.visible = ball.id !== "ghost";
          ballMeshes.set(ball.id, mesh);
          root.add(mesh);
        }
        mesh.position.set(ball.x, ball.y, ballCenterZMm);
      }
    },
    setGhostVisible: (visible: boolean) => {
      const ghost = ballMeshes.get("ghost");
      if (ghost) {
        ghost.visible = visible;
      }
    },
    rebuildTable: (next: RuntimeConfig) => {
      void mountTable(next);
    },
    setEnvironment: (texture: THREE.Texture) => {
      scene.environment = texture;
      scene.environmentIntensity = 0.18;
    },
    dispose: () => {
      disposeGroup(root);
      materials.dispose();
    },
  };
}

export async function loadJoyGlbTable(runtime: RuntimeConfig): Promise<THREE.Group> {
  const source = createJoyFurniture(runtime);
  const exporter = new GLTFExporter();
  const exported = await exporter.parseAsync(source, { binary: true });
  if (!(exported instanceof ArrayBuffer)) {
    throw new Error("GLB export did not return binary data.");
  }
  const url = URL.createObjectURL(new Blob([exported], { type: "model/gltf-binary" }));
  try {
    const gltf = await new GLTFLoader().loadAsync(url);
    const table = gltf.scene;
    table.name = "joy-q8-glb";
    table.traverse((node) => {
      if (node instanceof THREE.Mesh) {
        node.castShadow = true;
        node.receiveShadow = true;
      }
    });
    return table;
  } finally {
    URL.revokeObjectURL(url);
    disposeObject(source);
  }
}

function disposeObject(root: THREE.Object3D): void {
  root.traverse((node) => {
    if (node instanceof THREE.Mesh) {
      node.geometry.dispose();
    }
  });
}

function disposeGroup(group: THREE.Group): void {
  for (const child of [...group.children]) {
    group.remove(child);
    disposeObject(child);
  }
}
