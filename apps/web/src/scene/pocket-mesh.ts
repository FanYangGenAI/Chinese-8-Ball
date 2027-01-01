import {
  CUSHION_DEPTH_MM,
  cushionLoftOffset,
  pocketProfileById,
  quarterCushionNosePaths,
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

const CLOTH_WRAP_MM = 11;
const LEATHER_THICKNESS_MM = 7;
const LEATHER_BAND_MM = 34;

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
  for (const rail of quarterCushionNosePaths(runtime.table, xMin)) {
    const mesh = sweepProfile(
      rail.path,
      cushionProfile,
      clothZ,
      materials.cloth,
      true,
      rail.outward,
      runtime.table,
    );
    mesh.name = "cushion-sweep";
    mesh.userData.profileStride = cushionProfile.length;
    root.add(mesh);
  }
  const woodShape = quarterWoodShape(runtime, railX, railY, corner, side, xMin);
  root.add(createWoodRails(materials.wood, clothZ, railHeight, woodShape));
  root.add(createLeatherCap(materials.leather, clothZ, railHeight, localLeatherShape(side)));
  root.add(createLeatherCap(materials.leather, clothZ, railHeight, localLeatherShape(corner)));
  root.add(createLeatherWall(corner, clothZ, railHeight, materials.leather));
  root.add(createLeatherWall(side, clothZ, railHeight, materials.leather));
  const cornerNet = createPocketNet(corner, clothZ, materials.net);
  cornerNet.name = "pocket-net";
  const sideNet = createPocketNet(side, clothZ, materials.net);
  sideNet.name = "pocket-net";
  root.add(cornerNet);
  root.add(sideNet);
  root.add(createContactShade(corner, clothZ));
  root.add(createContactShade(side, clothZ));
  assertQuarterMeshIntegrity(root);
  return root;
}

export function extractCushionNosePaths(root: THREE.Object3D): Vec2[][] {
  const paths: Vec2[][] = [];
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh) || node.name !== "cushion-sweep") {
      return;
    }
    const stride = Number(node.userData.profileStride);
    const position = node.geometry.getAttribute("position");
    if (!stride || !position) {
      return;
    }
    const path: Vec2[] = [];
    for (let i = 0; i < position.count; i += stride) {
      path.push({ x: position.getX(i), y: position.getY(i) });
    }
    if (path.length > 1) {
      paths.push(path);
    }
  });
  return paths;
}

export function extractedJawNosesMatchContour(
  paths: Vec2[][],
  profile: PocketProfile,
  toleranceMm = 0.8,
): { checked: number; unmatched: number } {
  let checked = 0;
  let unmatched = 0;
  for (const path of paths) {
    for (const point of path) {
      const nearJaw = profile.jawArcs.some((arc) =>
        arc.some((candidate) => Math.hypot(candidate.x - point.x, candidate.y - point.y) <= 8),
      );
      if (!nearJaw) {
        continue;
      }
      checked += 1;
      const onContour = profile.jawContour.some(
        (candidate) => Math.hypot(candidate.x - point.x, candidate.y - point.y) <= toleranceMm,
      );
      if (!onContour) {
        unmatched += 1;
      }
    }
  }
  return { checked, unmatched };
}

export function inspectMeshIntegrity(geometry: THREE.BufferGeometry): {
  degenerateTriangles: number;
  invalidNormals: number;
  nonFiniteVertices: number;
} {
  const position = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal");
  const index = geometry.getIndex();
  let degenerateTriangles = 0;
  let invalidNormals = 0;
  let nonFiniteVertices = 0;
  for (let i = 0; i < position.count; i += 1) {
    if (![position.getX(i), position.getY(i), position.getZ(i)].every(Number.isFinite)) {
      nonFiniteVertices += 1;
    }
  }
  if (normal) {
    for (let i = 0; i < normal.count; i += 1) {
      const length = Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i));
      if (!Number.isFinite(length) || length < 0.5) {
        invalidNormals += 1;
      }
    }
  } else {
    invalidNormals = position.count;
  }
  const triangleCount = index ? index.count / 3 : position.count / 3;
  for (let t = 0; t < triangleCount; t += 1) {
    const ia = index ? index.getX(t * 3) : t * 3;
    const ib = index ? index.getX(t * 3 + 1) : t * 3 + 1;
    const ic = index ? index.getX(t * 3 + 2) : t * 3 + 2;
    const abx = position.getX(ib) - position.getX(ia);
    const aby = position.getY(ib) - position.getY(ia);
    const abz = position.getZ(ib) - position.getZ(ia);
    const acx = position.getX(ic) - position.getX(ia);
    const acy = position.getY(ic) - position.getY(ia);
    const acz = position.getZ(ic) - position.getZ(ia);
    const area = Math.hypot(
      aby * acz - abz * acy,
      abz * acx - abx * acz,
      abx * acy - aby * acx,
    ) * 0.5;
    if (area < 1e-4) {
      degenerateTriangles += 1;
    }
  }
  return { degenerateTriangles, invalidNormals, nonFiniteVertices };
}

function assertQuarterMeshIntegrity(root: THREE.Object3D): void {
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) {
      return;
    }
    const report = inspectMeshIntegrity(node.geometry);
    if (
      report.degenerateTriangles > 0 ||
      report.invalidNormals > 0 ||
      report.nonFiniteVertices > 0
    ) {
      console.warn("mesh integrity", node.name || node.type, report);
    }
  });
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
  return shapeFrom(points);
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
  appendPoints(
    points,
    linePoints({ x: xMin, y: innerY }, side.leatherContour[side.leatherContour.length - 1], 8),
  );
  appendPoints(points, [...side.leatherContour].reverse());
  appendPoints(
    points,
    linePoints(side.leatherContour[0], { x: corner.leatherContour[corner.leatherContour.length - 1].x, y: innerY }, 12),
  );
  appendPoints(points, [...corner.leatherContour].reverse());
  appendPoints(points, linePoints(corner.leatherContour[0], { x: innerX, y: 0 }, 12));
  points.push({ x: outerX, y: 0 }, { x: outerX, y: outerY }, { x: xMin, y: outerY });
  return shapeFrom(points);
}

function localLeatherShape(profile: PocketProfile): THREE.Shape {
  const inner = profile.leatherContour;
  const origin = {
    x: profile.openingCenter.x - profile.inwardNormal.x * CUSHION_DEPTH_MM,
    y: profile.openingCenter.y - profile.inwardNormal.y * CUSHION_DEPTH_MM,
  };
  const outer = inner.map((point) => {
    const dir = normalize({ x: point.x - origin.x, y: point.y - origin.y });
    return {
      x: point.x + dir.x * LEATHER_BAND_MM,
      y: point.y + dir.y * LEATHER_BAND_MM,
    };
  });
  return shapeFrom([...inner, ...[...outer].reverse()]);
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

function createPocketNet(
  profile: PocketProfile,
  clothZ: number,
  material: THREE.Material,
): THREE.Mesh {
  const mouth = profile.netMouthContour;
  const hang = {
    x: profile.openingCenter.x - profile.inwardNormal.x * 22,
    y: profile.openingCenter.y - profile.inwardNormal.y * 22,
  };
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const rings = 9;
  const slateBottomZ = clothZ - CLOTH_WRAP_MM;
  const leatherBottomZ = clothZ - 2;
  const bottomZ = clothZ - 118;
  for (let ring = 0; ring <= rings; ring += 1) {
    const t = ring / rings;
    const shrink = 1 - t * 0.26;
    for (let i = 0; i < mouth.length; i += 1) {
      const point = mouth[i];
      const topZ = netMouthTopZ(point, profile, slateBottomZ, leatherBottomZ);
      const z = topZ + (bottomZ - topZ) * t;
      positions.push(
        hang.x + (point.x - hang.x) * shrink,
        hang.y + (point.y - hang.y) * shrink,
        z,
      );
      uvs.push(i / Math.max(mouth.length - 1, 1), t);
    }
  }
  const stride = mouth.length;
  for (let ring = 0; ring < rings; ring += 1) {
    for (let i = 0; i < stride - 1; i += 1) {
      addQuad(
        indices,
        ring * stride + i,
        ring * stride + i + 1,
        (ring + 1) * stride + i + 1,
        (ring + 1) * stride + i,
      );
    }
  }
  const bottomCenter = positions.length / 3;
  positions.push(hang.x, hang.y, bottomZ + 6);
  uvs.push(0.5, 1);
  const bottomRing = rings * stride;
  for (let i = 0; i < stride - 1; i += 1) {
    indices.push(bottomRing + i, bottomRing + i + 1, bottomCenter);
  }
  const mesh = meshFrom(positions, indices, uvs, material);
  mesh.castShadow = true;
  return mesh;
}

function createContactShade(profile: PocketProfile, clothZ: number): THREE.Mesh {
  const path = profile.slateContour;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i < path.length; i += 1) {
    const inward = profile.inwardNormal;
    positions.push(
      path[i].x + inward.x * 1.5,
      path[i].y + inward.y * 1.5,
      clothZ + 0.35,
    );
    positions.push(
      path[i].x + inward.x * 12,
      path[i].y + inward.y * 12,
      clothZ + 0.35,
    );
    uvs.push(i / Math.max(path.length - 1, 1), 0, i / Math.max(path.length - 1, 1), 1);
  }
  for (let i = 0; i < path.length - 1; i += 1) {
    const a = i * 2;
    addQuad(indices, a, a + 2, a + 3, a + 1);
  }
  const material = new THREE.MeshBasicMaterial({
    color: "#000000",
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
  });
  return meshFrom(positions, indices, uvs, material);
}

function sweepProfile(
  path: Vec2[],
  profile: ProfilePoint[],
  clothZ: number,
  material: THREE.Material,
  castShadow: boolean,
  railOutward: Vec2,
  table: RuntimeConfig["table"],
): THREE.Mesh {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const profileLength = profileLengthMm(profile);
  let distance = 0;
  for (let i = 0; i < path.length; i += 1) {
    const point = path[i];
    if (i > 0) {
      distance += Math.hypot(point.x - path[i - 1].x, point.y - path[i - 1].y);
    }
    let v = 0;
    for (let j = 0; j < profile.length; j += 1) {
      const sample = profile[j];
      if (j > 0) {
        v += Math.hypot(sample.u - profile[j - 1].u, sample.v - profile[j - 1].v);
      }
      const offset = cushionLoftOffset(point, sample.u, railOutward, table);
      positions.push(offset.x, offset.y, clothZ + sample.v);
      uvs.push(distance / 90, v / Math.max(profileLength, 1));
    }
  }
  const stride = profile.length;
  for (let i = 0; i < path.length - 1; i += 1) {
    for (let j = 0; j < stride; j += 1) {
      const next = (j + 1) % stride;
      addQuad(indices, i * stride + j, (i + 1) * stride + j, (i + 1) * stride + next, i * stride + next);
    }
  }
  capSweep(positions, indices, 0, profile, true);
  capSweep(positions, indices, (path.length - 1) * stride, profile, false);
  const mesh = meshFrom(positions, indices, uvs, material);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  return mesh;
}

function capSweep(
  positions: number[],
  indices: number[],
  start: number,
  profile: ProfilePoint[],
  reverse: boolean,
): void {
  const contour = profile.map((point) => new THREE.Vector2(point.u, point.v));
  const faces = THREE.ShapeUtils.triangulateShape(contour, []);
  for (const face of faces) {
    const ia = start + face[0];
    const ib = start + face[1];
    const ic = start + face[2];
    if (triangleArea(positions, ia, ib, ic) < 1e-3) {
      continue;
    }
    if (reverse) {
      indices.push(ia, ic, ib);
    } else {
      indices.push(ia, ib, ic);
    }
  }
}

function triangleArea(
  positions: number[],
  ia: number,
  ib: number,
  ic: number,
): number {
  const ax = positions[ia * 3];
  const ay = positions[ia * 3 + 1];
  const az = positions[ia * 3 + 2];
  const bx = positions[ib * 3];
  const by = positions[ib * 3 + 1];
  const bz = positions[ib * 3 + 2];
  const cx = positions[ic * 3];
  const cy = positions[ic * 3 + 1];
  const cz = positions[ic * 3 + 2];
  return (
    Math.hypot(
      (by - ay) * (cz - az) - (bz - az) * (cy - ay),
      (bz - az) * (cx - ax) - (bx - ax) * (cz - az),
      (bx - ax) * (cy - ay) - (by - ay) * (cx - ax),
    ) * 0.5
  );
}

function netMouthTopZ(
  point: Vec2,
  profile: PocketProfile,
  slateBottomZ: number,
  leatherBottomZ: number,
): number {
  const slateDistance = nearestContourDistance(point, profile.slateContour);
  const leatherDistance = nearestContourDistance(point, profile.leatherContour);
  return slateDistance <= leatherDistance ? slateBottomZ : leatherBottomZ;
}

function nearestContourDistance(point: Vec2, contour: readonly Vec2[]): number {
  let best = Number.POSITIVE_INFINITY;
  for (const candidate of contour) {
    best = Math.min(best, Math.hypot(point.x - candidate.x, point.y - candidate.y));
  }
  return best;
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

function shapeFrom(points: Vec2[]): THREE.Shape {
  const shape = new THREE.Shape();
  shape.moveTo(points[0].x, points[0].y);
  for (const point of points.slice(1)) {
    shape.lineTo(point.x, point.y);
  }
  shape.closePath();
  return shape;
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
