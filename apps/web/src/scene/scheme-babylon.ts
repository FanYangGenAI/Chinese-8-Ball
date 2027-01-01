import {
  cushionSegments,
  pocketGeometries,
  type RuntimeConfig,
} from "@chinese-8-ball/geometry";
import {
  Color3,
  Color4,
  DirectionalLight,
  Engine,
  FreeCamera,
  HemisphericLight,
  MeshBuilder,
  Scene,
  StandardMaterial,
  Vector3,
  type Mesh,
} from "@babylonjs/core";

export type BabylonTableView = {
  setCamera: (
    eye: { x: number; y: number; z: number },
    target: { x: number; y: number; z: number },
    up: { x: number; y: number; z: number },
    fovDeg: number,
  ) => void;
  setBalls: (
    balls: Array<{ id: "cue" | "object" | "ghost"; x: number; y: number }>,
    ballZ: number,
    ghostVisible: boolean,
  ) => void;
  resize: () => void;
  render: () => void;
  dispose: () => void;
};

export function createBabylonTableView(
  canvas: HTMLCanvasElement,
  runtime: RuntimeConfig,
): BabylonTableView {
  const engine = new Engine(canvas, true, { preserveDrawingBuffer: true, stencil: true });
  const scene = new Scene(engine);
  scene.clearColor = new Color4(0.07, 0.06, 0.05, 1);
  scene.useRightHandedSystem = false;

  const hemi = new HemisphericLight("hemi", new Vector3(0, 1, 0), scene);
  hemi.intensity = 0.45;
  hemi.groundColor = new Color3(0.16, 0.12, 0.1);
  const key = new DirectionalLight("key", new Vector3(-0.15, -1, 0.1), scene);
  key.intensity = 0.7;

  const camera = new FreeCamera("compare-camera", new Vector3(0, 1600, -1800), scene);
  camera.minZ = 20;
  camera.maxZ = 20000;
  camera.fovMode = FreeCamera.FOVMODE_VERTICAL_FIXED;
  scene.activeCamera = camera;

  buildTable(scene, runtime);
  const balls = createBalls(scene, runtime);

  return {
    setCamera: (eye, target, up, fovDeg) => {
      camera.position = toBabylon(eye.x, eye.y, eye.z);
      camera.upVector = toBabylon(up.x, up.y, up.z);
      camera.setTarget(toBabylon(target.x, target.y, target.z));
      camera.fov = (fovDeg * Math.PI) / 180;
    },
    setBalls: (poses, ballZ, ghostVisible) => {
      for (const pose of poses) {
        const mesh = balls.get(pose.id);
        if (!mesh) {
          continue;
        }
        mesh.position = toBabylon(pose.x, pose.y, ballZ);
        mesh.setEnabled(pose.id !== "ghost" || ghostVisible);
      }
    },
    resize: () => engine.resize(),
    render: () => scene.render(),
    dispose: () => {
      scene.dispose();
      engine.dispose();
    },
  };
}

function buildTable(scene: Scene, runtime: RuntimeConfig): void {
  const clothZ = runtime.table.clothFromFloorMm;
  const railHeight = Math.max(
    runtime.table.cushionTopFromFloorMm - clothZ,
    runtime.table.cushionNoseFallbackMm,
  );
  const railX = Math.max((runtime.table.outerLengthMm - runtime.table.lengthMm) / 2, 80);
  const railY = Math.max((runtime.table.outerWidthMm - runtime.table.widthMm) / 2, 80);

  const cloth = material(scene, "cloth", new Color3(0.08, 0.52, 0.2));
  const wood = material(scene, "wood", new Color3(0.16, 0.09, 0.07));
  const apron = material(scene, "apron", new Color3(0.89, 0.72, 0.66));
  const dark = material(scene, "dark", new Color3(0.12, 0.08, 0.06));
  const trim = material(scene, "trim", new Color3(0.93, 0.84, 0.78));
  const leather = material(scene, "leather", new Color3(0.9, 0.8, 0.62));
  const hole = material(scene, "hole", new Color3(0.04, 0.04, 0.04));

  const bed = MeshBuilder.CreateBox(
    "bed",
    {
      width: runtime.table.lengthMm,
      height: 36,
      depth: runtime.table.widthMm,
    },
    scene,
  );
  bed.position = toBabylon(0, 0, clothZ - 18);
  bed.material = cloth;

  for (const segment of cushionSegments(runtime.table)) {
    const alongX =
      Math.abs(segment.end.x - segment.start.x) >= Math.abs(segment.end.y - segment.start.y);
    const length = Math.hypot(segment.end.x - segment.start.x, segment.end.y - segment.start.y);
    const midX = (segment.start.x + segment.end.x) / 2;
    const midY = (segment.start.y + segment.end.y) / 2;
    const outward =
      Math.abs(midY) >= runtime.table.halfWidthMm - 1
        ? { x: 0, y: Math.sign(midY) || 1 }
        : { x: Math.sign(midX) || 1, y: 0 };
    const railDepth = alongX ? railY : railX;

    const cushion = MeshBuilder.CreateBox(
      "cushion",
      {
        width: alongX ? length : 48,
        height: railHeight,
        depth: alongX ? 48 : length,
      },
      scene,
    );
    cushion.position = toBabylon(
      midX + outward.x * 24,
      midY + outward.y * 24,
      clothZ + railHeight / 2,
    );
    cushion.material = cloth;

    const rail = MeshBuilder.CreateBox(
      "rail",
      {
        width: alongX ? length : Math.max(railDepth - 40, 72),
        height: 22,
        depth: alongX ? Math.max(railDepth - 40, 72) : length,
      },
      scene,
    );
    rail.position = toBabylon(
      midX + outward.x * (40 + Math.max(railDepth - 40, 72) / 2),
      midY + outward.y * (40 + Math.max(railDepth - 40, 72) / 2),
      clothZ + railHeight + 2,
    );
    rail.material = wood;
  }

  const outerL = runtime.table.lengthMm + railX * 2;
  const outerW = runtime.table.widthMm + railY * 2;
  addBabylonBox(scene, wood, outerL, outerW, 34, 0, 0, clothZ - 33);
  addBabylonBox(scene, apron, outerL - 8, outerW - 8, 46, 0, 0, clothZ - 73);
  addBabylonBox(scene, dark, outerL - 16, outerW - 16, 126, 0, 0, clothZ - 159);
  addBabylonBox(scene, apron, outerL - 6, outerW - 6, 26, 0, 0, clothZ - 235);

  const legH = clothZ - 236;
  const lx = runtime.table.outerLengthMm / 2 - 118;
  const ly = runtime.table.outerWidthMm / 2 - 118;
  for (const [px, py] of [
    [lx, ly],
    [lx, -ly],
    [-lx, ly],
    [-lx, -ly],
    [0, ly],
    [0, -ly],
  ] as Array<[number, number]>) {
    const leg = MeshBuilder.CreateCylinder(
      "leg",
      { height: legH, diameterTop: 78, diameterBottom: 96, tessellation: 20 },
      scene,
    );
    leg.position = toBabylon(px, py, legH / 2);
    leg.material = trim;
  }

  for (const pocket of pocketGeometries(runtime.table)) {
    const outward = { x: -pocket.inwardNormal.x, y: -pocket.inwardNormal.y };
    const well = MeshBuilder.CreateCylinder(
      "well",
      {
        height: 100,
        diameterTop: runtime.table.pocketMouthWidthMm * 0.8,
        diameterBottom: runtime.table.pocketMouthWidthMm * 0.56,
        tessellation: 24,
      },
      scene,
    );
    well.position = toBabylon(
      pocket.aimPoint.x + outward.x * 8,
      pocket.aimPoint.y + outward.y * 8,
      clothZ - 30,
    );
    well.material = hole;

    const lip = MeshBuilder.CreateTorus(
      "lip",
      { diameter: runtime.table.pocketMouthWidthMm * 0.86, thickness: 14, tessellation: 24 },
      scene,
    );
    lip.position = toBabylon(
      pocket.aimPoint.x + outward.x * 16,
      pocket.aimPoint.y + outward.y * 16,
      clothZ + 2,
    );
    lip.material = leather;
  }
}

function createBalls(
  scene: Scene,
  runtime: RuntimeConfig,
): Map<"cue" | "object" | "ghost", Mesh> {
  const balls = new Map<"cue" | "object" | "ghost", Mesh>();
  const specs: Array<["cue" | "object" | "ghost", Color3, number]> = [
    ["cue", new Color3(0.96, 0.94, 0.9), 1],
    ["object", new Color3(0.85, 0.64, 0.25), 1],
    ["ghost", new Color3(0.84, 0.95, 1), 0.38],
  ];
  for (const [id, color, alpha] of specs) {
    const mesh = MeshBuilder.CreateSphere(
      id,
      { diameter: runtime.table.ballDiameterMm, segments: 24 },
      scene,
    );
    const mat = material(scene, `${id}-ball`, color);
    mat.alpha = alpha;
    mesh.material = mat;
    balls.set(id, mesh);
  }
  return balls;
}

function addBabylonBox(
  scene: Scene,
  mat: StandardMaterial,
  length: number,
  width: number,
  height: number,
  x: number,
  y: number,
  z: number,
): void {
  const mesh = MeshBuilder.CreateBox("cabinet", { width: length, height, depth: width }, scene);
  mesh.position = toBabylon(x, y, z);
  mesh.material = mat;
}

function material(scene: Scene, name: string, color: Color3): StandardMaterial {
  const mat = new StandardMaterial(name, scene);
  mat.diffuseColor = color;
  mat.specularColor = new Color3(0.18, 0.18, 0.18);
  return mat;
}

function toBabylon(x: number, y: number, z: number): Vector3 {
  return new Vector3(x, z, y);
}
