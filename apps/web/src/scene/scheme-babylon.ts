import {
  cushionSegments,
  pocketGeometries,
  type PocketGeometry,
  type RuntimeConfig,
} from "@chinese-8-ball/geometry";
import {
  Color3,
  Color4,
  DirectionalLight,
  Engine,
  FreeCamera,
  HemisphericLight,
  Mesh,
  MeshBuilder,
  Scene,
  StandardMaterial,
  Vector3,
  VertexData,
} from "@babylonjs/core";
import earcut, { refine } from "earcut";

type JawCircle = PocketGeometry["jaws"][number];

type Point2 = { x: number; y: number };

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
  const pockets = pocketGeometries(runtime.table);
  const pocketById = new Map(pockets.map((pocket) => [pocket.id, pocket]));

  const cloth = material(scene, "cloth", new Color3(0.08, 0.52, 0.2));
  const wood = material(scene, "wood", new Color3(0.16, 0.09, 0.07));
  const apron = material(scene, "apron", new Color3(0.89, 0.72, 0.66));
  const dark = material(scene, "dark", new Color3(0.12, 0.08, 0.06));
  const trim = material(scene, "trim", new Color3(0.93, 0.84, 0.78));
  const leather = material(scene, "leather", new Color3(0.9, 0.8, 0.62));
  const hole = material(scene, "hole", new Color3(0.04, 0.04, 0.04));

  extrudePolygon(
    scene,
    "bed",
    clothBedOutline(runtime, pocketById),
    clothZ - 36,
    36,
    cloth,
  );

  const cushionThickness = 48;
  for (const segment of cushionSegments(runtime.table)) {
    const alongX =
      Math.abs(segment.end.x - segment.start.x) >= Math.abs(segment.end.y - segment.start.y);
    const midX = (segment.start.x + segment.end.x) / 2;
    const midY = (segment.start.y + segment.end.y) / 2;
    const outward =
      Math.abs(midY) >= runtime.table.halfWidthMm - 1
        ? { x: 0, y: Math.sign(midY) || 1 }
        : { x: Math.sign(midX) || 1, y: 0 };
    const railDepth = alongX ? railY : railX;
    const woodDepth = Math.max(railDepth - 40, 72);

    extrudePolygon(
      scene,
      "cushion",
      roundedRailOutline(segment.start, segment.end, outward, 0, cushionThickness, 22),
      clothZ,
      railHeight,
      cloth,
    );
    extrudePolygon(
      scene,
      "rail",
      roundedRailOutline(segment.start, segment.end, outward, 40, woodDepth, 26),
      clothZ + railHeight,
      22,
      wood,
    );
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

  for (const pocket of pockets) {
    const outward = { x: -pocket.inwardNormal.x, y: -pocket.inwardNormal.y };
    const well = MeshBuilder.CreateCylinder(
      "well",
      {
        height: 100,
        diameterTop: runtime.table.pocketMouthWidthMm * 0.78,
        diameterBottom: runtime.table.pocketMouthWidthMm * 0.52,
        tessellation: 28,
      },
      scene,
    );
    well.position = toBabylon(
      pocket.aimPoint.x + outward.x * 6,
      pocket.aimPoint.y + outward.y * 6,
      clothZ - 30,
    );
    well.material = hole;

    const lip = MeshBuilder.CreateTorus(
      "lip",
      { diameter: runtime.table.pocketMouthWidthMm * 0.82, thickness: 12, tessellation: 28 },
      scene,
    );
    lip.position = toBabylon(
      pocket.aimPoint.x + outward.x * 14,
      pocket.aimPoint.y + outward.y * 14,
      clothZ + 2,
    );
    lip.material = leather;

    for (const jaw of pocket.jaws) {
      if (jaw.radiusMm <= 0) {
        continue;
      }
      addRoundedJaw(scene, cloth, jaw, clothZ, railHeight, pocket);
    }
  }
}

function clothBedOutline(
  runtime: RuntimeConfig,
  pocketById: Map<string, PocketGeometry>,
): Point2[] {
  const outline: Point2[] = [];
  const bottomLeft = pocketById.get("bottom-left");
  const bottomRight = pocketById.get("bottom-right");
  const topRight = pocketById.get("top-right");
  const topLeft = pocketById.get("top-left");
  const bottomSide = pocketById.get("bottom-side");
  const topSide = pocketById.get("top-side");
  if (!bottomLeft || !bottomRight || !topRight || !topLeft || !bottomSide || !topSide) {
    throw new Error("Missing pocket geometry for the cloth outline.");
  }

  const mouthR = runtime.table.pocketMouthWidthMm / 2;
  pushPoint(outline, bottomLeft.endpoints[0]);
  pushPoint(outline, bottomSide.endpoints[0]);
  appendArcThrough(
    outline,
    bottomSide.endpoints[0],
    bottomSide.endpoints[1],
    bottomSide.aimPoint,
    mouthR,
    inwardPoint(bottomSide, mouthR),
    14,
  );
  pushPoint(outline, bottomRight.endpoints[0]);
  appendArcThrough(
    outline,
    bottomRight.endpoints[0],
    bottomRight.endpoints[1],
    bottomRight.aimPoint,
    mouthR,
    inwardPoint(bottomRight, mouthR),
    16,
  );
  pushPoint(outline, topRight.endpoints[1]);
  appendArcThrough(
    outline,
    topRight.endpoints[1],
    topRight.endpoints[0],
    topRight.aimPoint,
    mouthR,
    inwardPoint(topRight, mouthR),
    16,
  );
  pushPoint(outline, topSide.endpoints[1]);
  appendArcThrough(
    outline,
    topSide.endpoints[1],
    topSide.endpoints[0],
    topSide.aimPoint,
    mouthR,
    inwardPoint(topSide, mouthR),
    14,
  );
  pushPoint(outline, topLeft.endpoints[0]);
  appendArcThrough(
    outline,
    topLeft.endpoints[0],
    topLeft.endpoints[1],
    topLeft.aimPoint,
    mouthR,
    inwardPoint(topLeft, mouthR),
    16,
  );
  pushPoint(outline, bottomLeft.endpoints[1]);
  appendArcThrough(
    outline,
    bottomLeft.endpoints[1],
    bottomLeft.endpoints[0],
    bottomLeft.aimPoint,
    mouthR,
    inwardPoint(bottomLeft, mouthR),
    16,
  );
  return outline;
}

function roundedRailOutline(
  start: Point2,
  end: Point2,
  outward: Point2,
  innerOffset: number,
  thickness: number,
  noseRadius: number,
): Point2[] {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const length = Math.hypot(dx, dy) || 1;
  const dir = { x: dx / length, y: dy / length };
  const nose = Math.min(noseRadius, Math.max(length / 2 - 1, 4), thickness / 2 + 4);
  const innerStart = {
    x: start.x + dir.x * nose + outward.x * innerOffset,
    y: start.y + dir.y * nose + outward.y * innerOffset,
  };
  const innerEnd = {
    x: end.x - dir.x * nose + outward.x * innerOffset,
    y: end.y - dir.y * nose + outward.y * innerOffset,
  };
  const outerStart = {
    x: innerStart.x + outward.x * thickness,
    y: innerStart.y + outward.y * thickness,
  };
  const outerEnd = {
    x: innerEnd.x + outward.x * thickness,
    y: innerEnd.y + outward.y * thickness,
  };
  const startCenter = {
    x: start.x + dir.x * nose + outward.x * (innerOffset + thickness / 2),
    y: start.y + dir.y * nose + outward.y * (innerOffset + thickness / 2),
  };
  const endCenter = {
    x: end.x - dir.x * nose + outward.x * (innerOffset + thickness / 2),
    y: end.y - dir.y * nose + outward.y * (innerOffset + thickness / 2),
  };
  const startTip = {
    x: start.x + outward.x * (innerOffset + thickness / 2),
    y: start.y + outward.y * (innerOffset + thickness / 2),
  };
  const endTip = {
    x: end.x + outward.x * (innerOffset + thickness / 2),
    y: end.y + outward.y * (innerOffset + thickness / 2),
  };

  const outline: Point2[] = [];
  pushPoint(outline, innerStart);
  pushPoint(outline, innerEnd);
  appendArcThrough(outline, innerEnd, outerEnd, endCenter, nose, endTip, 10);
  pushPoint(outline, outerStart);
  appendArcThrough(outline, outerStart, innerStart, startCenter, nose, startTip, 10);
  return outline;
}

function addRoundedJaw(
  scene: Scene,
  cloth: StandardMaterial,
  jaw: JawCircle,
  clothZ: number,
  railHeight: number,
  pocket: PocketGeometry,
): void {
  const visualRadius = Math.max(jaw.radiusMm, 20);
  const jawMesh = MeshBuilder.CreateCylinder(
    "jaw",
    { height: railHeight + 2, diameter: visualRadius * 2, tessellation: 32 },
    scene,
  );
  jawMesh.position = toBabylon(jaw.center.x, jaw.center.y, clothZ + railHeight / 2);
  jawMesh.material = cloth;

  const wrap = MeshBuilder.CreateSphere(
    "jaw-wrap",
    { diameter: visualRadius * 2.15, segments: 20 },
    scene,
  );
  wrap.position = toBabylon(
    jaw.center.x + pocket.inwardNormal.x * visualRadius * 0.18,
    jaw.center.y + pocket.inwardNormal.y * visualRadius * 0.18,
    clothZ + railHeight * 0.62,
  );
  wrap.scaling.y = 0.82;
  wrap.material = cloth;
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
  mat.backFaceCulling = false;
  return mat;
}

function extrudePolygon(
  scene: Scene,
  name: string,
  outline: Point2[],
  zBottom: number,
  height: number,
  mat: StandardMaterial,
): Mesh {
  const points = sanitizeOutline(outline);
  if (signedArea(points) < 0) {
    points.reverse();
  }
  const flat = points.flatMap((point) => [point.x, point.y]);
  const faces = earcut(flat);
  refine(faces, flat);
  const positions: number[] = [];
  const indices: number[] = [];
  const top = zBottom + height;

  for (const point of points) {
    const vertex = toBabylon(point.x, point.y, top);
    positions.push(vertex.x, vertex.y, vertex.z);
  }
  for (const point of points) {
    const vertex = toBabylon(point.x, point.y, zBottom);
    positions.push(vertex.x, vertex.y, vertex.z);
  }

  const count = points.length;
  for (let i = 0; i < faces.length; i += 3) {
    indices.push(faces[i], faces[i + 1], faces[i + 2]);
    indices.push(count + faces[i], count + faces[i + 2], count + faces[i + 1]);
  }
  for (let i = 0; i < count; i += 1) {
    const next = (i + 1) % count;
    const topA = i;
    const topB = next;
    const botA = count + i;
    const botB = count + next;
    indices.push(topA, botA, topB);
    indices.push(topB, botA, botB);
  }

  const normals: number[] = [];
  VertexData.ComputeNormals(positions, indices, normals);
  const mesh = new Mesh(name, scene);
  const vertexData = new VertexData();
  vertexData.positions = positions;
  vertexData.indices = indices;
  vertexData.normals = normals;
  vertexData.applyToMesh(mesh);
  mesh.material = mat;
  return mesh;
}

function signedArea(points: Point2[]): number {
  let area = 0;
  for (let i = 0; i < points.length; i += 1) {
    const current = points[i];
    const next = points[(i + 1) % points.length];
    area += current.x * next.y - next.x * current.y;
  }
  return area / 2;
}

function sanitizeOutline(outline: Point2[]): Point2[] {
  const cleaned: Point2[] = [];
  for (const point of outline) {
    const prev = cleaned[cleaned.length - 1];
    if (!prev || distance(prev, point) > 0.05) {
      cleaned.push({ x: point.x, y: point.y });
    }
  }
  if (cleaned.length > 2 && distance(cleaned[0], cleaned[cleaned.length - 1]) <= 0.05) {
    cleaned.pop();
  }
  return cleaned;
}

function appendArcThrough(
  outline: Point2[],
  from: Point2,
  to: Point2,
  center: Point2,
  radius: number,
  through: Point2,
  steps: number,
): void {
  const start = Math.atan2(from.y - center.y, from.x - center.x);
  const end = Math.atan2(to.y - center.y, to.x - center.x);
  const mid = Math.atan2(through.y - center.y, through.x - center.x);
  const ccwDelta = normalizeAngle(end - start);
  const ccwMid = normalizeAngle(mid - start);
  const useCcw = ccwMid <= ccwDelta + 1e-4;
  const sweep = useCcw ? ccwDelta : ccwDelta - Math.PI * 2;
  pushPoint(outline, from);
  for (let i = 1; i < steps; i += 1) {
    const angle = start + (sweep * i) / steps;
    pushPoint(outline, {
      x: center.x + Math.cos(angle) * radius,
      y: center.y + Math.sin(angle) * radius,
    });
  }
  pushPoint(outline, to);
}

function inwardPoint(pocket: PocketGeometry, distanceMm: number): Point2 {
  return {
    x: pocket.aimPoint.x + pocket.inwardNormal.x * distanceMm,
    y: pocket.aimPoint.y + pocket.inwardNormal.y * distanceMm,
  };
}

function pushPoint(outline: Point2[], point: Point2): void {
  outline.push({ x: point.x, y: point.y });
}

function normalizeAngle(angle: number): number {
  const tau = Math.PI * 2;
  return ((angle % tau) + tau) % tau;
}

function distance(a: Point2, b: Point2): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function toBabylon(x: number, y: number, z: number): Vector3 {
  return new Vector3(x, z, y);
}
