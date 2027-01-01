import {
  pocketProfileById,
  type PocketProfile,
  type RuntimeConfig,
  type Vec2,
} from "@chinese-8-ball/geometry";
import * as THREE from "three";

export type PocketMeshMaterials = {
  cloth: THREE.Material;
  wood: THREE.Material;
  leather: THREE.Material;
  net: THREE.Material;
  slate: THREE.Material;
};

type ProfilePoint = { u: number; v: number };
type SweepJaw = { center: Vec2; radiusMm: number; outward: Vec2 };
type SweepFrame = {
  point: Vec2;
  outward: Vec2;
  maxOutwardU: number;
  distance: number;
  jaw?: SweepJaw;
};

const CUSHION_DEPTH_MM = 46;
const CLOTH_WRAP_MM = 11;
const LEATHER_THICKNESS_MM = 7;

export function createQuarterPocketTable(
  runtime: RuntimeConfig,
  materials: PocketMeshMaterials,
): THREE.Group {
  const root = new THREE.Group();
  root.name = "pocket-quarter";
  const clothZ = runtime.table.clothFromFloorMm;
  const railHeight = Math.max(
    runtime.table.cushionTopFromFloorMm - clothZ,
    runtime.table.cushionNoseFallbackMm,
  );
  const railX = Math.max((runtime.table.outerLengthMm - runtime.table.lengthMm) / 2, 80);
  const railY = Math.max((runtime.table.outerWidthMm - runtime.table.widthMm) / 2, 80);
  const corner = pocketProfileById("top-right", runtime.table);
  const side = pocketProfileById("top-side", runtime.table);
  const xMin = side.slateContour[side.slateContour.length - 1].x - 140;

  const bedShape = quarterClothShape(runtime, corner, side, xMin);
  root.add(createCutBed(materials, clothZ, bedShape));
  root.add(createClothWrap(corner, clothZ, materials.cloth));
  root.add(createClothWrap(side, clothZ, materials.cloth));
  root.add(createPocketLiner(corner, clothZ, materials.slate));
  root.add(createPocketLiner(side, clothZ, materials.slate));
  root.add(createSupport(materials, clothZ, bedShape));

  const cushionProfile = sampleCushionProfile(railHeight);
  const jaws = [...sweepJaws(corner), ...sweepJaws(side)];
  for (const rail of quarterCushionPaths(runtime, corner, side, xMin)) {
    root.add(
      sweepProfile(
        rail.path,
        cushionProfile,
        clothZ,
        materials.cloth,
        true,
        jaws,
        undefined,
        rail.outward,
      ),
    );
  }
  const woodShape = quarterWoodShape(runtime, railX, railY, corner, side, xMin);
  root.add(createWoodRails(materials.wood, clothZ, railHeight, woodShape));
  root.add(createLeatherCap(materials.leather, clothZ, railHeight, woodShape));
  root.add(createLeatherWall(corner, clothZ, railHeight, materials.leather));
  root.add(createLeatherWall(side, clothZ, railHeight, materials.leather));
  root.add(createPocketNet(corner, clothZ, materials.net));
  root.add(createPocketNet(side, clothZ, materials.net));
  root.add(createContactShade(corner, clothZ));
  root.add(createContactShade(side, clothZ));
  return root;
}

function createCutBed(
  materials: PocketMeshMaterials,
  clothZ: number,
  shape: THREE.Shape,
): THREE.Group {
  const group = new THREE.Group();
  const cloth = new THREE.Mesh(extrudeShape(shape, 2), materials.cloth);
  cloth.position.z = clothZ - 2;
  cloth.receiveShadow = true;
  cloth.castShadow = true;
  group.add(cloth);

  const slate = new THREE.Mesh(extrudeShape(shape, 34), materials.slate);
  slate.position.z = clothZ - 36;
  slate.receiveShadow = true;
  slate.castShadow = true;
  group.add(slate);
  return group;
}

function createClothWrap(
  profile: PocketProfile,
  clothZ: number,
  material: THREE.Material,
): THREE.Mesh {
  const path = profile.slateContour;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let distance = 0;
  for (let i = 0; i < path.length; i += 1) {
    if (i > 0) {
      distance += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
    }
    const inward = profile.inwardNormal;
    positions.push(path[i].x, path[i].y, clothZ);
    positions.push(
      path[i].x - inward.x * 0.4,
      path[i].y - inward.y * 0.4,
      clothZ - CLOTH_WRAP_MM,
    );
    uvs.push(distance / 80, 1, distance / 80, 0);
  }
  for (let i = 0; i < path.length - 1; i += 1) {
    const a = i * 2;
    addQuad(indices, a, a + 2, a + 3, a + 1);
  }
  return meshFrom(positions, indices, uvs, material);
}

function createSupport(
  materials: PocketMeshMaterials,
  clothZ: number,
  shape: THREE.Shape,
): THREE.Mesh {
  const mesh = new THREE.Mesh(extrudeShape(shape, 28), materials.wood);
  mesh.position.z = clothZ - 64;
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  return mesh;
}

function quarterClothShape(
  runtime: RuntimeConfig,
  corner: PocketProfile,
  side: PocketProfile,
  xMin: number,
): THREE.Shape {
  const a = runtime.table.halfLengthMm;
  const points: Vec2[] = [
    { x: xMin, y: 0 },
    { x: a, y: 0 },
    { x: a, y: corner.slateContour[0].y },
  ];
  appendPoints(points, corner.slateContour);
  appendPoints(
    points,
    linePoints(corner.slateContour[corner.slateContour.length - 1], side.slateContour[0], 20),
  );
  appendPoints(points, side.slateContour);
  points.push({ x: xMin, y: runtime.table.halfWidthMm });
  const shape = new THREE.Shape();
  shape.moveTo(points[0].x, points[0].y);
  for (const point of points.slice(1)) {
    shape.lineTo(point.x, point.y);
  }
  shape.closePath();
  return shape;
}

function quarterCushionPaths(
  runtime: RuntimeConfig,
  corner: PocketProfile,
  side: PocketProfile,
  xMin: number,
): Array<{ path: Vec2[]; outward: Vec2 }> {
  const a = runtime.table.halfLengthMm;
  const b = runtime.table.halfWidthMm;

  const leftOfSide: Vec2[] = [];
  appendPoints(leftOfSide, linePoints({ x: xMin, y: b }, side.tangentPoints[0], 12));
  appendPoints(leftOfSide, side.jawArcs[0]);

  const between: Vec2[] = [];
  appendPoints(between, [...side.jawArcs[1]].reverse());
  appendPoints(between, linePoints(side.tangentPoints[1], corner.tangentPoints[0], 32));
  appendPoints(between, corner.jawArcs[0]);

  const right: Vec2[] = [];
  appendPoints(right, [...corner.jawArcs[1]].reverse());
  appendPoints(right, linePoints(corner.tangentPoints[1], { x: a, y: 0 }, 24));
  return [
    { path: leftOfSide, outward: { x: 0, y: 1 } },
    { path: between, outward: { x: 0, y: 1 } },
    { path: right, outward: { x: 1, y: 0 } },
  ];
}

function quarterWoodShape(
  runtime: RuntimeConfig,
  railX: number,
  railY: number,
  corner: PocketProfile,
  side: PocketProfile,
  xMin: number,
): THREE.Shape {
  const a = runtime.table.halfLengthMm;
  const b = runtime.table.halfWidthMm;
  const innerY = b + CUSHION_DEPTH_MM;
  const innerX = a + CUSHION_DEPTH_MM;
  const outerY = b + railY;
  const outerX = a + railX;
  const points: Vec2[] = [{ x: xMin, y: innerY }];
  appendPoints(points, linePoints({ x: xMin, y: innerY }, side.leatherContour[side.leatherContour.length - 1], 8));
  appendPoints(points, [...side.leatherContour].reverse());
  appendPoints(
    points,
    linePoints(side.leatherContour[0], corner.leatherContour[corner.leatherContour.length - 1], 18),
  );
  appendPoints(points, [...corner.leatherContour].reverse());
  appendPoints(points, linePoints(corner.leatherContour[0], { x: innerX, y: 0 }, 12));
  points.push({ x: outerX, y: 0 }, { x: outerX, y: outerY }, { x: xMin, y: outerY });

  const shape = new THREE.Shape();
  shape.moveTo(points[0].x, points[0].y);
  for (const point of points.slice(1)) {
    shape.lineTo(point.x, point.y);
  }
  shape.closePath();
  return shape;
}

function createWoodRails(
  material: THREE.Material,
  clothZ: number,
  railHeight: number,
  shape: THREE.Shape,
): THREE.Mesh {
  const mesh = new THREE.Mesh(extrudeShape(shape, railHeight + 8), material);
  mesh.position.z = clothZ;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function createLeatherCap(
  material: THREE.Material,
  clothZ: number,
  railHeight: number,
  shape: THREE.Shape,
): THREE.Mesh {
  const mesh = new THREE.Mesh(extrudeShape(shape, LEATHER_THICKNESS_MM), material);
  mesh.position.z = clothZ + railHeight + 8.1;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function createPocketLiner(
  profile: PocketProfile,
  clothZ: number,
  material: THREE.Material,
): THREE.Mesh {
  const path = profile.slateContour;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let distance = 0;
  for (let i = 0; i < path.length; i += 1) {
    if (i > 0) {
      distance += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
    }
    const outward = {
      x: -profile.inwardNormal.x,
      y: -profile.inwardNormal.y,
    };
    positions.push(
      path[i].x + outward.x * 0.6,
      path[i].y + outward.y * 0.6,
      clothZ - CLOTH_WRAP_MM + 0.4,
    );
    positions.push(
      path[i].x + outward.x * 1.4,
      path[i].y + outward.y * 1.4,
      clothZ - 78,
    );
    uvs.push(distance / 80, 1, distance / 80, 0);
  }
  for (let i = 0; i < path.length - 1; i += 1) {
    const a = i * 2;
    addQuad(indices, a, a + 2, a + 3, a + 1);
  }
  return meshFrom(positions, indices, uvs, material);
}

function createLeatherWall(
  profile: PocketProfile,
  clothZ: number,
  railHeight: number,
  material: THREE.Material,
): THREE.Mesh {
  const path = profile.leatherContour;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const top = clothZ + railHeight + 8.1 + LEATHER_THICKNESS_MM;
  let distance = 0;
  for (let i = 0; i < path.length; i += 1) {
    if (i > 0) {
      distance += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
    }
    const inward = profile.inwardNormal;
    positions.push(
      path[i].x + inward.x * 0.4,
      path[i].y + inward.y * 0.4,
      top,
    );
    positions.push(
      path[i].x + inward.x * 0.4,
      path[i].y + inward.y * 0.4,
      clothZ - 2,
    );
    uvs.push(distance / 70, 1, distance / 70, 0);
  }
  for (let i = 0; i < path.length - 1; i += 1) {
    const a = i * 2;
    addQuad(indices, a, a + 1, a + 3, a + 2);
  }
  const mesh = meshFrom(positions, indices, uvs, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function sweepJaws(profile: PocketProfile): SweepJaw[] {
  const signX = Math.sign(profile.openingCenter.x) || 1;
  const signY = Math.sign(profile.openingCenter.y) || 1;
  if (profile.kind === "side") {
    return profile.jaws.map((jaw) => ({
      ...jaw,
      outward: { x: 0, y: signY },
    }));
  }
  return [
    { ...profile.jaws[0], outward: { x: 0, y: signY } },
    { ...profile.jaws[1], outward: { x: signX, y: 0 } },
  ];
}

function createPocketNet(
  profile: PocketProfile,
  clothZ: number,
  material: THREE.Material,
): THREE.Mesh {
  const outward = { x: -profile.inwardNormal.x, y: -profile.inwardNormal.y };
  const geometry = new THREE.CylinderGeometry(
    profile.slateCutRadiusMm * 0.7,
    profile.slateCutRadiusMm * 0.32,
    118,
    32,
    10,
    true,
  );
  const mesh = new THREE.Mesh(geometry, material);
  mesh.rotation.x = Math.PI / 2;
  mesh.position.set(
    profile.openingCenter.x + outward.x * 18,
    profile.openingCenter.y + outward.y * 18,
    clothZ - 78,
  );
  mesh.castShadow = true;
  return mesh;
}

function createContactShade(profile: PocketProfile, clothZ: number): THREE.Mesh {
  const geometry = new THREE.RingGeometry(
    profile.slateCutRadiusMm * 0.9,
    profile.slateCutRadiusMm * 1.08,
    32,
  );
  const material = new THREE.MeshBasicMaterial({
    color: "#000000",
    transparent: true,
    opacity: 0.1,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(profile.openingCenter.x, profile.openingCenter.y, clothZ + 0.4);
  return mesh;
}

function sweepProfile(
  path: Vec2[],
  profile: ProfilePoint[],
  clothZ: number,
  material: THREE.Material,
  castShadow: boolean,
  jaws: readonly SweepJaw[] = [],
  leatherProfile?: PocketProfile,
  railOutward?: Vec2,
): THREE.Mesh {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const frames = pathFrames(path, leatherProfile, jaws, railOutward);
  const profileLength = profileLengthMm(profile);
  for (const frame of frames) {
    let v = 0;
    for (let j = 0; j < profile.length; j += 1) {
      const point = profile[j];
      if (j > 0) {
        v += Math.hypot(point.u - profile[j - 1].u, point.v - profile[j - 1].v);
      }
      const u = clampProfileU(point.u, frame.maxOutwardU);
      const offset = jawSweepOffset(frame, u);
      positions.push(offset.x, offset.y, clothZ + point.v);
      uvs.push(frame.distance / 90, v / Math.max(profileLength, 1));
    }
  }
  const stride = profile.length;
  for (let i = 0; i < frames.length - 1; i += 1) {
    for (let j = 0; j < stride; j += 1) {
      const next = (j + 1) % stride;
      addQuad(indices, i * stride + j, (i + 1) * stride + j, (i + 1) * stride + next, i * stride + next);
    }
  }
  capSweep(indices, 0, stride, true);
  capSweep(indices, (frames.length - 1) * stride, stride, false);
  const mesh = meshFrom(positions, indices, uvs, material);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  return mesh;
}

function capSweep(
  indices: number[],
  start: number,
  stride: number,
  reverse: boolean,
): void {
  for (let j = 1; j < stride - 1; j += 1) {
    if (reverse) {
      indices.push(start, start + j + 1, start + j);
    } else {
      indices.push(start, start + j, start + j + 1);
    }
  }
}

function pathFrames(
  path: Vec2[],
  profile?: PocketProfile,
  jaws: readonly SweepJaw[] = [],
  railOutward?: Vec2,
): SweepFrame[] {
  let distance = 0;
  return path.map((point, index) => {
    if (index > 0) {
      distance += Math.hypot(point.x - path[index - 1].x, point.y - path[index - 1].y);
    }
    const prev = path[Math.max(index - 1, 0)];
    const next = path[Math.min(index + 1, path.length - 1)];
    const tangent = normalize({ x: next.x - prev.x, y: next.y - prev.y });
    const jaw = jaws.find(
      (item) =>
        Math.abs(Math.hypot(point.x - item.center.x, point.y - item.center.y) - item.radiusMm) <
        0.8,
    );
    let outward = jaw
      ? normalize({ x: jaw.center.x - point.x, y: jaw.center.y - point.y })
      : (railOutward ?? { x: tangent.y, y: -tangent.x });
    if (!jaw && !railOutward) {
      if (profile) {
        const anchor = {
          x: profile.openingCenter.x + profile.inwardNormal.x * 100,
          y: profile.openingCenter.y + profile.inwardNormal.y * 100,
        };
        outward = normalize({
          x: point.x - anchor.x,
          y: point.y - anchor.y,
        });
      } else if (outward.x * point.x + outward.y * point.y < 0) {
        outward = { x: -outward.x, y: -outward.y };
      }
    }
    return {
      point,
      outward,
      maxOutwardU: jaw
        ? Math.max(jaw.radiusMm - 0.6, 1.2)
        : profile || railOutward
          ? 200
          : localOutwardLimit(prev, point, next, outward),
      distance,
      jaw,
    };
  });
}

function jawSweepOffset(frame: SweepFrame, u: number): Vec2 {
  const offsetU = frame.jaw ? Math.min(u, Math.max(frame.jaw.radiusMm - 0.6, 1.2)) : u;
  return {
    x: frame.point.x + frame.outward.x * offsetU,
    y: frame.point.y + frame.outward.y * offsetU,
  };
}

function localOutwardLimit(
  prev: Vec2,
  point: Vec2,
  next: Vec2,
  outward: Vec2,
): number {
  const inVec = { x: point.x - prev.x, y: point.y - prev.y };
  const outVec = { x: next.x - point.x, y: next.y - point.y };
  const cross = inVec.x * outVec.y - inVec.y * outVec.x;
  const turnOutward = cross * (outward.x * inVec.y - outward.y * inVec.x) < 0;
  if (!turnOutward) {
    return 80;
  }
  const radius = circumradius(prev, point, next);
  return Number.isFinite(radius) ? Math.max(radius - 0.6, 1.2) : 80;
}

function circumradius(a: Vec2, b: Vec2, c: Vec2): number {
  const ab = Math.hypot(b.x - a.x, b.y - a.y);
  const bc = Math.hypot(c.x - b.x, c.y - b.y);
  const ca = Math.hypot(a.x - c.x, a.y - c.y);
  const area2 = Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
  if (area2 < 1e-6) {
    return Number.POSITIVE_INFINITY;
  }
  return (ab * bc * ca) / (2 * area2);
}

function clampProfileU(u: number, maxOutwardU: number): number {
  return Math.min(u, maxOutwardU);
}

function sampleCushionProfile(railHeight: number): ProfilePoint[] {
  const keys: ProfilePoint[] = [
    { u: 0, v: 0.4 },
    { u: 0, v: railHeight * 0.28 },
    { u: 0, v: railHeight * 0.5 },
    { u: 2.2, v: railHeight * 0.68 },
    { u: 5.5, v: railHeight * 0.84 },
    { u: 9, v: railHeight * 0.95 },
    { u: 14, v: railHeight },
    { u: 22, v: railHeight * 0.9 },
    { u: 30, v: railHeight * 0.8 },
    { u: 38, v: railHeight * 0.72 },
    { u: CUSHION_DEPTH_MM, v: 8 },
    { u: CUSHION_DEPTH_MM, v: 0.4 },
  ];
  const sampled: ProfilePoint[] = [];
  for (let i = 0; i < keys.length - 1; i += 1) {
    const steps = 3;
    for (let step = 0; step < steps; step += 1) {
      const t = step / steps;
      sampled.push({
        u: keys[i].u + (keys[i + 1].u - keys[i].u) * t,
        v: keys[i].v + (keys[i + 1].v - keys[i].v) * t,
      });
    }
  }
  sampled.push(keys[keys.length - 1]);
  return sampled;
}

function extrudeShape(shape: THREE.Shape, depth: number): THREE.BufferGeometry {
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    curveSegments: 24,
  });
  geometry.computeVertexNormals();
  return geometry;
}

function linePoints(start: Vec2, end: Vec2, steps: number): Vec2[] {
  const points: Vec2[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    points.push({
      x: start.x + (end.x - start.x) * t,
      y: start.y + (end.y - start.y) * t,
    });
  }
  return points;
}

function appendPoints(target: Vec2[], points: readonly Vec2[]): void {
  for (const point of points) {
    const prev = target[target.length - 1];
    if (!prev || Math.hypot(prev.x - point.x, prev.y - point.y) > 0.05) {
      target.push(point);
    }
  }
}

function meshFrom(
  positions: number[],
  indices: number[],
  uvs: number[],
  material: THREE.Material,
): THREE.Mesh {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, material);
}

function addQuad(
  indices: number[],
  a: number,
  b: number,
  c: number,
  d: number,
): void {
  indices.push(a, b, c, a, c, d);
}

function profileLengthMm(profile: ProfilePoint[]): number {
  let length = 0;
  for (let i = 1; i < profile.length; i += 1) {
    length += Math.hypot(profile[i].u - profile[i - 1].u, profile[i].v - profile[i - 1].v);
  }
  return length;
}

function normalize(vector: Vec2): Vec2 {
  const mag = Math.hypot(vector.x, vector.y) || 1;
  return { x: vector.x / mag, y: vector.y / mag };
}
