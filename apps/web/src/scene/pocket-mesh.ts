import {
  pocketProfileById,
  sampleArc,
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

const CUSHION_DEPTH_MM = 46;
const LEATHER_THICKNESS_MM = 8;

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
  const xMin = side.tangentPoints[0].x - 140;

  const bedShape = quarterClothShape(runtime, corner, side, xMin);
  root.add(createCutBed(materials, clothZ, bedShape));
  root.add(createSupport(materials, clothZ, bedShape));

  const cushionProfile = sampleCushionProfile(railHeight);
  const jaws = [...corner.jaws, ...side.jaws];
  for (const path of quarterCushionPaths(runtime, corner, side, xMin)) {
    root.add(sweepProfile(path, cushionProfile, clothZ, materials.cloth, true, jaws));
  }
  root.add(
    createWoodRails(runtime, materials.wood, clothZ, railHeight, railX, railY, corner, side, xMin),
  );

  root.add(createLeatherBinding(corner, clothZ, railHeight, materials.leather));
  root.add(createLeatherBinding(side, clothZ, railHeight, materials.leather));
  root.add(createPocketNet(corner, clothZ, materials.net));
  root.add(createPocketNet(side, clothZ, materials.net));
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
    { x: a, y: corner.tangentPoints[1].y },
  ];
  appendPoints(points, clothMouthArc(corner));
  appendPoints(points, linePoints(corner.tangentPoints[0], side.tangentPoints[1], 20));
  appendPoints(points, clothMouthArc(side));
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
): Vec2[][] {
  const a = runtime.table.halfLengthMm;
  const b = runtime.table.halfWidthMm;

  const leftOfSide: Vec2[] = [];
  appendPoints(leftOfSide, linePoints({ x: xMin, y: b }, side.tangentPoints[0], 8));
  appendPoints(leftOfSide, side.jawArcs[0]);

  const between: Vec2[] = [];
  appendPoints(between, [...side.jawArcs[1]].reverse());
  appendPoints(between, linePoints(side.tangentPoints[1], corner.tangentPoints[0], 24));
  appendPoints(between, corner.jawArcs[0]);

  const right: Vec2[] = [];
  appendPoints(right, [...corner.jawArcs[1]].reverse());
  appendPoints(right, linePoints(corner.tangentPoints[1], { x: a, y: 0 }, 16));
  return [leftOfSide, between, right];
}

function clothMouthArc(profile: PocketProfile): Vec2[] {
  const center = {
    x: (profile.endpoints[0].x + profile.endpoints[1].x) / 2,
    y: (profile.endpoints[0].y + profile.endpoints[1].y) / 2,
  };
  const inward = {
    x: center.x + profile.inwardNormal.x * (profile.mouthWidthMm / 2),
    y: center.y + profile.inwardNormal.y * (profile.mouthWidthMm / 2),
  };
  const radius = profile.mouthWidthMm / 2;
  const start = profile.tangentPoints[1];
  const end = profile.tangentPoints[0];
  return [
    ...sampleArc(center, radius, angleOf(center, start), angleOf(center, inward), 12),
    ...sampleArc(center, radius, angleOf(center, inward), angleOf(center, end), 12).slice(1),
  ];
}

function angleOf(center: Vec2, point: Vec2): number {
  return Math.atan2(point.y - center.y, point.x - center.x);
}

function createWoodRails(
  runtime: RuntimeConfig,
  material: THREE.Material,
  clothZ: number,
  railHeight: number,
  railX: number,
  railY: number,
  corner: PocketProfile,
  side: PocketProfile,
  xMin: number,
): THREE.Mesh {
  const a = runtime.table.halfLengthMm;
  const b = runtime.table.halfWidthMm;
  const innerY = b + CUSHION_DEPTH_MM;
  const innerX = a + CUSHION_DEPTH_MM;
  const outerY = b + railY;
  const outerX = a + railX;
  const points: Vec2[] = [{ x: xMin, y: innerY }];
  appendPoints(points, linePoints({ x: xMin, y: innerY }, offsetPoint(side, side.tangentPoints[0], 22), 6));
  appendPoints(points, offsetMouth(side, 22));
  appendPoints(
    points,
    linePoints(offsetPoint(side, side.tangentPoints[1], 22), offsetPoint(corner, corner.tangentPoints[0], 22), 16),
  );
  appendPoints(points, offsetMouth(corner, 22));
  appendPoints(points, linePoints(offsetPoint(corner, corner.tangentPoints[1], 22), { x: innerX, y: 0 }, 10));
  points.push({ x: outerX, y: 0 }, { x: outerX, y: outerY }, { x: xMin, y: outerY });

  const shape = new THREE.Shape();
  shape.moveTo(points[0].x, points[0].y);
  for (const point of points.slice(1)) {
    shape.lineTo(point.x, point.y);
  }
  shape.closePath();
  const mesh = new THREE.Mesh(extrudeShape(shape, railHeight + 8), material);
  mesh.position.z = clothZ;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function offsetMouth(profile: PocketProfile, distance: number): Vec2[] {
  return profile.mouthContour.map((point) => offsetPoint(profile, point, distance));
}

function offsetPoint(profile: PocketProfile, point: Vec2, distance: number): Vec2 {
  const away = normalize({
    x: point.x - profile.aimPoint.x,
    y: point.y - profile.aimPoint.y,
  });
  const jaw = profile.jaws.find(
    (item) => Math.abs(Math.hypot(point.x - item.center.x, point.y - item.center.y) - item.radiusMm) < 0.8,
  );
  if (jaw) {
    const fromCenter = normalize({
      x: point.x - jaw.center.x,
      y: point.y - jaw.center.y,
    });
    const maxU = Math.max(jaw.radiusMm - 1.2, 2);
    const u = Math.min(distance, maxU);
    return { x: point.x - fromCenter.x * u, y: point.y - fromCenter.y * u };
  }
  return { x: point.x + away.x * distance, y: point.y + away.y * distance };
}

function createLeatherBinding(
  profile: PocketProfile,
  clothZ: number,
  railHeight: number,
  material: THREE.Material,
): THREE.Mesh {
  const path = profile.mouthContour;
  const positions: number[] = [];
  const indices: number[] = [];
  const height = Math.max(railHeight * 0.62, 18);
  for (const point of path) {
    const innerPt = offsetPoint(profile, point, 1.4);
    const outerPt = offsetPoint(profile, point, 1.4 + LEATHER_THICKNESS_MM);
    const inner = innerPt;
    const outer = outerPt;
    positions.push(inner.x, inner.y, clothZ - 1);
    positions.push(outer.x, outer.y, clothZ - 1);
    positions.push(outer.x, outer.y, clothZ + height);
    positions.push(inner.x, inner.y, clothZ + height);
  }
  for (let i = 0; i < path.length - 1; i += 1) {
    const a = i * 4;
    const b = (i + 1) * 4;
    addQuad(indices, a, b, b + 1, a + 1);
    addQuad(indices, a + 1, b + 1, b + 2, a + 2);
    addQuad(indices, a + 2, b + 2, b + 3, a + 3);
    addQuad(indices, a + 3, b + 3, b, a);
  }
  return meshFrom(positions, indices, material);
}

function createPocketNet(
  profile: PocketProfile,
  clothZ: number,
  material: THREE.Material,
): THREE.Mesh {
  const outward = { x: -profile.inwardNormal.x, y: -profile.inwardNormal.y };
  const geometry = new THREE.CylinderGeometry(
    profile.mouthWidthMm * 0.36,
    profile.mouthWidthMm * 0.18,
    160,
    20,
    6,
    true,
  );
  const mesh = new THREE.Mesh(geometry, material);
  mesh.rotation.x = Math.PI / 2;
  mesh.position.set(
    profile.aimPoint.x + outward.x * 28,
    profile.aimPoint.y + outward.y * 28,
    clothZ - 96,
  );
  return mesh;
}

function sweepProfile(
  path: Vec2[],
  profile: ProfilePoint[],
  clothZ: number,
  material: THREE.Material,
  castShadow: boolean,
  jaws: ReadonlyArray<{ center: Vec2; radiusMm: number }> = [],
): THREE.Mesh {
  const positions: number[] = [];
  const indices: number[] = [];
  const frames = pathFrames(path, jaws);
  for (const frame of frames) {
    for (const point of profile) {
      const u = clampProfileU(point.u, frame.maxOutwardU);
      positions.push(
        frame.point.x + frame.outward.x * u,
        frame.point.y + frame.outward.y * u,
        clothZ + point.v,
      );
    }
  }
  const stride = profile.length;
  for (let i = 0; i < frames.length - 1; i += 1) {
    for (let j = 0; j < stride; j += 1) {
      const next = (j + 1) % stride;
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + next;
      const d = i * stride + next;
      addQuad(indices, a, b, c, d);
    }
  }
  capSweep(indices, 0, stride, true);
  capSweep(indices, (frames.length - 1) * stride, stride, false);
  const mesh = meshFrom(positions, indices, material);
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
  jaws: ReadonlyArray<{ center: Vec2; radiusMm: number }> = [],
): Array<{ point: Vec2; outward: Vec2; maxOutwardU: number }> {
  return path.map((point, index) => {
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
      : { x: tangent.y, y: -tangent.x };
    if (!jaw && outward.x * point.x + outward.y * point.y < 0) {
      outward = { x: -outward.x, y: -outward.y };
    }
    return {
      point,
      outward,
      maxOutwardU: localOutwardLimit(prev, point, next, outward),
    };
  });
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
  return [
    { u: 0, v: 0.4 },
    { u: 0, v: railHeight * 0.42 },
    { u: 3, v: railHeight * 0.72 },
    { u: 8, v: railHeight * 0.92 },
    { u: 14, v: railHeight },
    { u: 28, v: railHeight * 0.84 },
    { u: 40, v: railHeight * 0.7 },
    { u: CUSHION_DEPTH_MM, v: 6 },
    { u: CUSHION_DEPTH_MM, v: 0.4 },
  ];
}

function extrudeShape(shape: THREE.Shape, depth: number): THREE.BufferGeometry {
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    curveSegments: 16,
  });
  return geometry.toNonIndexed();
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
  material: THREE.Material,
): THREE.Mesh {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  const flat = geometry.toNonIndexed();
  flat.computeVertexNormals();
  return new THREE.Mesh(flat, material);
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

function normalize(vector: Vec2): Vec2 {
  const mag = Math.hypot(vector.x, vector.y) || 1;
  return { x: vector.x / mag, y: vector.y / mag };
}
