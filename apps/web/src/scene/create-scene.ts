import {
  pocketGeometries,
  type RuntimeConfig,
  type Vec2,
} from "@chinese-8-ball/geometry";
import * as THREE from "three";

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
  dispose: () => void;
};

const RAIL_WIDTH_MM = 120;
const RAIL_HEIGHT_MM = 36;

export function createTableScene(runtime: RuntimeConfig): TableScene {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#0d1410");
  scene.up.set(0, 0, 1);

  const hemi = new THREE.HemisphereLight("#f4f1e6", "#1a241c", 0.85);
  const key = new THREE.DirectionalLight("#fff6dd", 1.15);
  key.position.set(-800, -1200, 2200);
  scene.add(hemi, key);

  const root = new THREE.Group();
  scene.add(root);

  const ballMeshes = new Map<string, THREE.Mesh>();
  let clothHeightMm = runtime.table.clothFromFloorMm;
  let ballCenterZMm = runtime.table.ballCenterFromFloorMm;

  const rebuildTable = (next: RuntimeConfig) => {
    disposeGroup(root);
    clothHeightMm = next.table.clothFromFloorMm;
    ballCenterZMm = next.table.ballCenterFromFloorMm;
    root.add(createFloor());
    root.add(createCloth(next));
    root.add(createRails(next));
    root.add(createPockets(next));
    for (const mesh of ballMeshes.values()) {
      root.add(mesh);
    }
  };

  const setBalls = (balls: BallPose[]) => {
    for (const ball of balls) {
      let mesh = ballMeshes.get(ball.id);
      if (!mesh) {
        mesh = createBall(ball.id, runtime.table.ballRadiusMm);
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
    rebuildTable,
    dispose: () => disposeGroup(root),
  };
}

function createFloor(): THREE.Mesh {
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(8000, 8000),
    new THREE.MeshStandardMaterial({ color: "#1b1712", roughness: 0.95 }),
  );
  floor.position.z = 0;
  return floor;
}

function createCloth(runtime: RuntimeConfig): THREE.Mesh {
  const cloth = new THREE.Mesh(
    new THREE.BoxGeometry(runtime.table.lengthMm, runtime.table.widthMm, 8),
    new THREE.MeshStandardMaterial({ color: "#1f7a45", roughness: 0.82 }),
  );
  cloth.position.z = runtime.table.clothFromFloorMm - 4;
  return cloth;
}

function createRails(runtime: RuntimeConfig): THREE.Group {
  const group = new THREE.Group();
  const material = new THREE.MeshStandardMaterial({
    color: "#6b3b22",
    roughness: 0.55,
  });
  const a = runtime.table.halfLengthMm;
  const b = runtime.table.halfWidthMm;
  const z = runtime.table.clothFromFloorMm + RAIL_HEIGHT_MM / 2;
  const pockets = pocketGeometries(runtime.table);

  const topRight = pocketBy(pockets, "top-right");
  const topLeft = pocketBy(pockets, "top-left");
  const bottomRight = pocketBy(pockets, "bottom-right");
  const bottomLeft = pocketBy(pockets, "bottom-left");
  const topSide = pocketBy(pockets, "top-side");
  const bottomSide = pocketBy(pockets, "bottom-side");

  addRail(group, material, topLeft.endpoints[0], topSide.endpoints[0], z, "y+");
  addRail(group, material, topSide.endpoints[1], topRight.endpoints[0], z, "y+");
  addRail(group, material, bottomLeft.endpoints[0], bottomSide.endpoints[0], z, "y-");
  addRail(group, material, bottomSide.endpoints[1], bottomRight.endpoints[0], z, "y-");
  addRail(group, material, topRight.endpoints[1], bottomRight.endpoints[1], z, "x+");
  addRail(group, material, topLeft.endpoints[1], bottomLeft.endpoints[1], z, "x-");

  const apron = new THREE.Mesh(
    new THREE.BoxGeometry(
      runtime.table.lengthMm + RAIL_WIDTH_MM * 2,
      runtime.table.widthMm + RAIL_WIDTH_MM * 2,
      runtime.table.clothFromFloorMm - 40,
    ),
    new THREE.MeshStandardMaterial({ color: "#3d2618", roughness: 0.7 }),
  );
  apron.position.z = (runtime.table.clothFromFloorMm - 40) / 2;
  group.add(apron);
  void a;
  void b;
  return group;
}

function createPockets(runtime: RuntimeConfig): THREE.Group {
  const group = new THREE.Group();
  const holeMaterial = new THREE.MeshStandardMaterial({
    color: "#090909",
    roughness: 1,
  });
  const jawMaterial = new THREE.MeshStandardMaterial({
    color: "#2a2a2a",
    roughness: 0.6,
  });
  for (const pocket of pocketGeometries(runtime.table)) {
    const hole = new THREE.Mesh(
      new THREE.CylinderGeometry(
        runtime.table.pocketMouthWidthMm / 2,
        runtime.table.pocketMouthWidthMm / 2.4,
        70,
        24,
      ),
      holeMaterial,
    );
    hole.rotation.x = Math.PI / 2;
    hole.position.set(
      pocket.aimPoint.x,
      pocket.aimPoint.y,
      runtime.table.clothFromFloorMm - 20,
    );
    group.add(hole);
    for (const jaw of pocket.jaws) {
      if (jaw.radiusMm <= 0) {
        continue;
      }
      const knuckle = new THREE.Mesh(
        new THREE.CylinderGeometry(jaw.radiusMm, jaw.radiusMm, RAIL_HEIGHT_MM, 18),
        jawMaterial,
      );
      knuckle.rotation.x = Math.PI / 2;
      knuckle.position.set(
        jaw.center.x,
        jaw.center.y,
        runtime.table.clothFromFloorMm + RAIL_HEIGHT_MM / 2,
      );
      group.add(knuckle);
    }
  }
  return group;
}

function createBall(id: BallPose["id"], radiusMm: number): THREE.Mesh {
  const color = id === "cue" ? "#f4f0e4" : id === "ghost" ? "#d7f3ff" : "#d9a441";
  const ball = new THREE.Mesh(
    new THREE.SphereGeometry(radiusMm, 32, 24),
    new THREE.MeshStandardMaterial({
      color,
      roughness: 0.28,
      metalness: 0.05,
      transparent: id === "ghost",
      opacity: id === "ghost" ? 0.38 : 1,
    }),
  );
  ball.castShadow = false;
  ball.visible = id !== "ghost";
  return ball;
}

function addRail(
  group: THREE.Group,
  material: THREE.Material,
  start: Vec2,
  end: Vec2,
  z: number,
  outward: "x+" | "x-" | "y+" | "y-",
): void {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const length = Math.hypot(dx, dy);
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(
      outward.startsWith("x") ? RAIL_WIDTH_MM : length,
      outward.startsWith("y") ? RAIL_WIDTH_MM : length,
      RAIL_HEIGHT_MM,
    ),
    material,
  );
  const midX = (start.x + end.x) / 2;
  const midY = (start.y + end.y) / 2;
  const offset = RAIL_WIDTH_MM / 2;
  mesh.position.set(
    midX + (outward === "x+" ? offset : outward === "x-" ? -offset : 0),
    midY + (outward === "y+" ? offset : outward === "y-" ? -offset : 0),
    z,
  );
  group.add(mesh);
}

function pocketBy(
  pockets: ReturnType<typeof pocketGeometries>,
  id: ReturnType<typeof pocketGeometries>[number]["id"],
) {
  const pocket = pockets.find((item) => item.id === id);
  if (!pocket) {
    throw new Error(`Missing pocket ${id}`);
  }
  return pocket;
}

function disposeGroup(group: THREE.Group): void {
  for (const child of [...group.children]) {
    group.remove(child);
    child.traverse((node) => {
      if (node instanceof THREE.Mesh) {
        node.geometry.dispose();
        const material = node.material;
        if (Array.isArray(material)) {
          material.forEach((item) => item.dispose());
        } else {
          material.dispose();
        }
      }
    });
  }
}
