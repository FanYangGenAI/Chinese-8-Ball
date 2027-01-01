import {
  CUSHION_DEPTH_MM,
  cushionLoftOffset,
  offsetContourByNormal,
  offsetContourByNormalTapered,
  fullClothOutline,
  fullCushionNosePaths,
  fullRailOutlines,
  pocketProfileById,
  pocketProfiles,
  visualLeatherCapRing,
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

export function createPocketTable(
  runtime: RuntimeConfig,
  materials: PocketMeshMaterials,
): THREE.Group {
  const root = new THREE.Group();
  root.name = "pocket-table";
  const clothZ = runtime.table.clothFromFloorMm;
  const railHeight = Math.max(
    runtime.table.cushionTopFromFloorMm - clothZ,
    runtime.table.cushionNoseFallbackMm,
  );
  const profiles = pocketProfiles(runtime.table);
  const bedShape = shapeFrom(fullClothOutline(runtime.table));
  root.add(createCutBed(materials, clothZ, bedShape));
  root.add(createSupport(materials, clothZ, bedShape));

  for (const profile of profiles) {
    const wrap = createClothWrap(profile, clothZ, materials.cloth);
    wrap.name = `${profile.id}-cloth-wrap`;
    root.add(wrap);
    const liner = createPocketLiner(profile, clothZ, materials.slate);
    liner.name = `${profile.id}-liner`;
    liner.userData.pocketId = profile.id;
    root.add(liner);
  }

  const cushionProfile = sampleCushionProfile(railHeight);
  for (const rail of fullCushionNosePaths(runtime.table)) {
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
    mesh.userData.railOutward = rail.outward;
    orientCushionFaces(mesh);
    root.add(mesh);
  }

  for (const rail of fullRailOutlines(runtime.table)) {
    const wood = createWoodRails(
      materials.wood,
      clothZ,
      railHeight,
      shapeFrom(rail.points),
      rail.grainAxis,
    );
    wood.name = "wood-rails";
    wood.userData.railId = rail.id;
    root.add(wood);
  }

  for (const profile of profiles) {
    if (profile.kind === "corner") {
      const cornerCap = createCornerLeatherBody(
        materials.leather,
        clothZ,
        railHeight,
        visualLeatherCapRing(profile),
      );
      cornerCap.name = `${profile.id}-leather-cap`;
      root.add(cornerCap);
      const cornerWall = createLeatherWall(profile, clothZ, railHeight, materials.leather);
      cornerWall.name = `${profile.id}-leather-wall`;
      root.add(cornerWall);
      root.add(createCornerThroatCloth(profile, clothZ, railHeight, materials.cloth));
      addCornerJawWraps(root, profile, clothZ, railHeight, materials.cloth);
    } else {
      const sideCap = createLeatherCap(
        materials.leather,
        clothZ,
        railHeight,
        localLeatherShape(profile),
        profile.leatherCapRing,
      );
      sideCap.name = `${profile.id}-leather-cap`;
      root.add(sideCap);
      const sideWall = createLeatherWall(profile, clothZ, railHeight, materials.leather);
      sideWall.name = `${profile.id}-leather-wall`;
      root.add(sideWall);
    }
    const net = createPocketNet(profile, clothZ, runtime.table.netExitDiameterMm, materials.net);
    net.name = "pocket-net";
    root.add(net);
    const shade = createContactShade(profile, clothZ);
    shade.name = "contact-shade";
    shade.userData.pocketId = profile.id;
    root.add(shade);
  }

  assertMeshIntegrity(root);
  return root;
}

export function createQuarterPocketTable(
  runtime: RuntimeConfig,
  materials: PocketMeshMaterials,
): THREE.Group {
  return createPocketTable(runtime, materials);
}

export type LeatherMeshMetrics = {
  cornerInnerRadiusMm: number;
  cornerTopMm: number;
  cornerBottomMm: number;
  cornerExpectedTopMm: number;
  sideCapTopMm: number;
  sideCapBottomMm: number;
  sideCapExpectedTopMm: number;
  sideCapExpectedBottomMm: number;
  leatherDegenerateTriangles: number;
};

export function measurePocketLeatherMeshes(
  root: THREE.Object3D,
  runtime: RuntimeConfig,
): LeatherMeshMetrics {
  const clothZ = runtime.table.clothFromFloorMm;
  const railHeight = Math.max(
    runtime.table.cushionTopFromFloorMm - clothZ,
    runtime.table.cushionNoseFallbackMm,
  );
  const corner = pocketProfileById("top-right", runtime.table);
  const outward = {
    x: -corner.inwardNormal.x,
    y: -corner.inwardNormal.y,
  };
  const leatherCenter = {
    x: corner.openingCenter.x + outward.x * runtime.table.cornerLeatherCenterOffsetMm,
    y: corner.openingCenter.y + outward.y * runtime.table.cornerLeatherCenterOffsetMm,
  };
  const leatherArc = corner.leatherContour.filter(
    (point) =>
      Math.abs(
        Math.hypot(point.x - leatherCenter.x, point.y - leatherCenter.y) -
          runtime.table.cornerLeatherRadiusMm,
      ) < 0.4,
  );
  const cornerMesh = namedMesh(root, "top-right-leather-cap");
  const sideMesh = namedMesh(root, "top-side-leather-cap");
  const cornerBox = worldBox(cornerMesh);
  const sideBox = worldBox(sideMesh);
  return {
    cornerInnerRadiusMm: measureInnerRadiusMm(cornerMesh, leatherArc, leatherCenter),
    cornerTopMm: cornerBox.max.z,
    cornerBottomMm: cornerBox.min.z,
    cornerExpectedTopMm: clothZ + railHeight + 8,
    sideCapTopMm: sideBox.max.z,
    sideCapBottomMm: sideBox.min.z,
    sideCapExpectedTopMm: clothZ + railHeight + 8.1 + LEATHER_THICKNESS_MM,
    sideCapExpectedBottomMm: clothZ + railHeight + 8.1,
    leatherDegenerateTriangles:
      inspectMeshIntegrity(cornerMesh.geometry).degenerateTriangles +
      inspectMeshIntegrity(sideMesh.geometry).degenerateTriangles,
  };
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

function addCornerJawWraps(
  root: THREE.Group,
  corner: PocketProfile,
  clothZ: number,
  railHeight: number,
  material: THREE.Material,
): void {
  const longJawIndex =
    Math.hypot(
      corner.jawArcs[0][0].x - corner.leatherContour[0].x,
      corner.jawArcs[0][0].y - corner.leatherContour[0].y,
    ) <=
    Math.hypot(
      corner.jawArcs[1][0].x - corner.leatherContour[0].x,
      corner.jawArcs[1][0].y - corner.leatherContour[0].y,
    )
      ? 0
      : 1;
  const shortJawIndex = longJawIndex === 0 ? 1 : 0;
  const longReach = nearestContourIndex(
    corner.jawArcs[longJawIndex][corner.jawArcs[longJawIndex].length - 1],
    corner.leatherContour,
  );
  const shortReach = nearestContourIndex(
    corner.jawArcs[shortJawIndex][corner.jawArcs[shortJawIndex].length - 1],
    corner.leatherContour,
  );
  root.add(
    createJawWrap(
      corner.jawArcs[longJawIndex],
      corner.leatherContour.slice(0, Math.min(corner.leatherContour.length, longReach + 10)),
      clothZ,
      railHeight,
      material,
    ),
  );
  root.add(
    createJawWrap(
      corner.jawArcs[shortJawIndex],
      corner.leatherContour.slice(Math.max(0, shortReach - 9)),
      clothZ,
      railHeight,
      material,
    ),
  );
}

function assertMeshIntegrity(root: THREE.Object3D): void {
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
  const clothGeometry = extrudeShape(shape, 2);
  applyPlanarUVs(clothGeometry, 42);
  const cloth = new THREE.Mesh(clothGeometry, materials.cloth);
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
  const mesh = meshFrom(positions, indices, uvs, material);
  orientFacesToward(mesh, {
    x: -profile.inwardNormal.x,
    y: -profile.inwardNormal.y,
    z: 0,
  });
  return mesh;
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

function localLeatherShape(profile: PocketProfile): THREE.Shape {
  return shapeFrom(profile.leatherCapRing);
}

function createCornerLeatherBody(
  material: THREE.Material,
  clothZ: number,
  railHeight: number,
  capRing: Vec2[],
): THREE.Mesh {
  const bevelMm = 2.5;
  const geometry = extrudeShape(shapeFrom(capRing), railHeight + 8, bevelMm);
  applyLeatherUVs(geometry, 28, capRing);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.z = clothZ + bevelMm;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function nearestContourIndex(point: Vec2, contour: readonly Vec2[]): number {
  let best = 0;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (let i = 0; i < contour.length; i += 1) {
    const distance = Math.hypot(contour[i].x - point.x, contour[i].y - point.y);
    if (distance < bestDistance) {
      best = i;
      bestDistance = distance;
    }
  }
  return best;
}

function createJawWrap(
  arc: Vec2[],
  leatherSlice: Vec2[],
  clothZ: number,
  railHeight: number,
  material: THREE.Material,
): THREE.Mesh {
  const samples = 24;
  const outer = resamplePath(arc, samples);
  const aligned =
    Math.hypot(leatherSlice[0].x - outer[0].x, leatherSlice[0].y - outer[0].y) <=
    Math.hypot(
      leatherSlice[leatherSlice.length - 1].x - outer[0].x,
      leatherSlice[leatherSlice.length - 1].y - outer[0].y,
    )
      ? leatherSlice
      : [...leatherSlice].reverse();
  const inner = resamplePath(aligned, samples);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const top = clothZ + railHeight * 0.42;
  for (let i = 0; i < samples; i += 1) {
    const t = i / Math.max(samples - 1, 1);
    const jawPoint = outer[i];
    const leatherPoint = inner[i];
    const start = {
      x: jawPoint.x + (leatherPoint.x - jawPoint.x) * 0.12,
      y: jawPoint.y + (leatherPoint.y - jawPoint.y) * 0.12,
    };
    const mid = {
      x: jawPoint.x + (leatherPoint.x - jawPoint.x) * 0.62,
      y: jawPoint.y + (leatherPoint.y - jawPoint.y) * 0.62,
    };
    positions.push(start.x, start.y, top);
    positions.push(mid.x, mid.y, clothZ + railHeight * 0.16);
    positions.push(leatherPoint.x, leatherPoint.y, clothZ - 0.6);
    uvs.push(t, 1, t, 0.5, t, 0);
  }
  const stride = 3;
  for (let i = 0; i < samples - 1; i += 1) {
    const a = i * stride;
    addQuad(indices, a, a + 1, a + stride + 1, a + stride);
    addQuad(indices, a + 1, a + 2, a + stride + 2, a + stride + 1);
  }
  const mesh = meshFrom(positions, indices, uvs, material);
  mesh.name = "corner-jaw-wrap";
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function createCornerThroatCloth(
  profile: PocketProfile,
  clothZ: number,
  railHeight: number,
  material: THREE.Material,
): THREE.Mesh {
  const clothSide = {
    x: profile.openingCenter.x + profile.inwardNormal.x * 80,
    y: profile.openingCenter.y + profile.inwardNormal.y * 80,
  };
  const leather = profile.leatherContour;
  const facing = offsetContourByNormalTapered(leather, -7, clothSide, 12);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const top = clothZ + railHeight * 0.55;
  for (let i = 0; i < leather.length; i += 1) {
    positions.push(facing[i].x, facing[i].y, top);
    positions.push(leather[i].x, leather[i].y, clothZ - 1.4);
    uvs.push(i / Math.max(leather.length - 1, 1), 1, i / Math.max(leather.length - 1, 1), 0);
  }
  for (let i = 0; i < leather.length - 1; i += 1) {
    const a = i * 2;
    addQuad(indices, a, a + 2, a + 3, a + 1);
  }
  const mesh = meshFrom(positions, indices, uvs, material);
  mesh.name = "corner-throat-cloth";
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function resamplePath(path: Vec2[], count: number): Vec2[] {
  if (path.length === 0 || count <= 1) {
    return path.map((point) => ({ x: point.x, y: point.y }));
  }
  const lengths = [0];
  for (let i = 1; i < path.length; i += 1) {
    lengths.push(
      lengths[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y),
    );
  }
  const total = lengths[lengths.length - 1] || 1;
  const points: Vec2[] = [];
  for (let i = 0; i < count; i += 1) {
    const target = (total * i) / (count - 1);
    let cursor = 1;
    while (cursor < lengths.length - 1 && lengths[cursor] < target) {
      cursor += 1;
    }
    const start = path[cursor - 1];
    const end = path[cursor];
    const span = lengths[cursor] - lengths[cursor - 1] || 1;
    const t = (target - lengths[cursor - 1]) / span;
    points.push({
      x: start.x + (end.x - start.x) * t,
      y: start.y + (end.y - start.y) * t,
    });
  }
  return points;
}

function createWoodRails(
  material: THREE.Material,
  clothZ: number,
  railHeight: number,
  shape: THREE.Shape,
  grainAxis: "x" | "y",
): THREE.Mesh {
  const geometry = extrudeShape(shape, railHeight + 8);
  applyRailWoodUVs(geometry, grainAxis);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.z = clothZ;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function applyRailWoodUVs(geometry: THREE.BufferGeometry, grainAxis: "x" | "y"): void {
  const position = geometry.getAttribute("position");
  const uvs = new Float32Array(position.count * 2);
  for (let i = 0; i < position.count; i += 1) {
    const along = grainAxis === "y" ? position.getY(i) : position.getX(i);
    const across = grainAxis === "y" ? position.getX(i) : position.getY(i);
    uvs[i * 2] = along / 280;
    uvs[i * 2 + 1] = across / 94;
  }
  geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
}

function createLeatherCap(
  material: THREE.Material,
  clothZ: number,
  railHeight: number,
  shape: THREE.Shape,
  contour: Vec2[],
): THREE.Mesh {
  const bevelMm = 1.6;
  const geometry = extrudeShape(shape, LEATHER_THICKNESS_MM, bevelMm);
  applyLeatherUVs(geometry, 28, contour);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.z = clothZ + railHeight + 8.1 + bevelMm;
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
  const colors: number[] = [];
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
    colors.push(0.62, 0.64, 0.6, 0.16, 0.17, 0.16);
  }
  for (let i = 0; i < path.length - 1; i += 1) {
    const a = i * 2;
    addQuad(indices, a, a + 2, a + 3, a + 1);
  }
  const mesh = meshFrom(positions, indices, uvs, material);
  mesh.geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  orientFacesToward(mesh, {
    x: -profile.inwardNormal.x,
    y: -profile.inwardNormal.y,
    z: 0,
  });
  return mesh;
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
  const top =
    profile.kind === "corner"
      ? clothZ + railHeight + 8
      : clothZ + railHeight + 8.1 + LEATHER_THICKNESS_MM;
  const clothSide = {
    x: profile.openingCenter.x + profile.inwardNormal.x * 80,
    y: profile.openingCenter.y + profile.inwardNormal.y * 80,
  };
  const innerPath = offsetContourByNormal(path, -0.6, clothSide);
  let distance = 0;
  for (let i = 0; i < path.length; i += 1) {
    if (i > 0) {
      distance += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
    }
    const inner = innerPath[i];
    positions.push(inner.x, inner.y, top);
    positions.push(inner.x, inner.y, clothZ - 2);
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
  exitDiameterMm: number,
  material: THREE.Material,
): THREE.Mesh {
  const mouthLength = closedPathLength(profile.netMouthContour);
  const columns = Math.max(18, Math.round(mouthLength / 12));
  const mouth = resampleClosedPath(profile.netMouthContour, columns);
  const hang = {
    x: profile.openingCenter.x - profile.inwardNormal.x * 18,
    y: profile.openingCenter.y - profile.inwardNormal.y * 18,
  };
  const rings = 10;
  const slateBottomZ = clothZ - CLOTH_WRAP_MM;
  const leatherBottomZ = clothZ - 2;
  const bottomZ = clothZ - 118;
  const exitRadius = exitDiameterMm / 2;
  const circle = alignedExitCircle(mouth, hang, exitRadius);
  const grid: Array<Array<{ x: number; y: number; z: number }>> = [];
  for (let ring = 0; ring <= rings; ring += 1) {
    const t = ring / rings;
    const blend = t * t * (3 - 2 * t);
    const row: Array<{ x: number; y: number; z: number }> = [];
    for (let i = 0; i < mouth.length; i += 1) {
      const top = mouth[i];
      const exit = circle[i];
      const topZ = netMouthTopZ(top, profile, slateBottomZ, leatherBottomZ);
      row.push({
        x: top.x + (exit.x - top.x) * blend,
        y: top.y + (exit.y - top.y) * blend,
        z: topZ + (bottomZ - topZ) * t,
      });
    }
    grid.push(row);
  }
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const ropeRadius = 1.4;
  for (let ring = 0; ring < grid.length; ring += 1) {
    appendRopeTube(positions, uvs, indices, [...grid[ring], grid[ring][0]], ropeRadius);
  }
  for (let i = 0; i < mouth.length; i += 1) {
    appendRopeTube(
      positions,
      uvs,
      indices,
      grid.map((row) => row[i]),
      ropeRadius,
    );
  }
  const mesh = meshFrom(positions, indices, uvs, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function closedPathLength(path: Vec2[]): number {
  const open =
    path.length > 1 &&
    Math.hypot(path[0].x - path[path.length - 1].x, path[0].y - path[path.length - 1].y) < 0.05
      ? path.slice(0, -1)
      : path;
  let length = 0;
  for (let i = 0; i < open.length; i += 1) {
    const next = open[(i + 1) % open.length];
    length += Math.hypot(next.x - open[i].x, next.y - open[i].y);
  }
  return length;
}

function appendRopeTube(
  positions: number[],
  uvs: number[],
  indices: number[],
  path: Array<{ x: number; y: number; z: number }>,
  radius: number,
): void {
  if (path.length < 2) {
    return;
  }
  const radial = 5;
  const base = positions.length / 3;
  let distance = 0;
  for (let i = 0; i < path.length; i += 1) {
    if (i > 0) {
      distance += Math.hypot(
        path[i].x - path[i - 1].x,
        path[i].y - path[i - 1].y,
        path[i].z - path[i - 1].z,
      );
    }
    const prev = path[Math.max(i - 1, 0)];
    const next = path[Math.min(i + 1, path.length - 1)];
    const tangent = normalize3({
      x: next.x - prev.x,
      y: next.y - prev.y,
      z: next.z - prev.z,
    });
    const helper = Math.abs(tangent.z) < 0.9 ? { x: 0, y: 0, z: 1 } : { x: 1, y: 0, z: 0 };
    const normal = normalize3(cross3(tangent, helper));
    const binormal = normalize3(cross3(tangent, normal));
    for (let k = 0; k < radial; k += 1) {
      const angle = (Math.PI * 2 * k) / radial;
      const cx = Math.cos(angle);
      const sy = Math.sin(angle);
      positions.push(
        path[i].x + (normal.x * cx + binormal.x * sy) * radius,
        path[i].y + (normal.y * cx + binormal.y * sy) * radius,
        path[i].z + (normal.z * cx + binormal.z * sy) * radius,
      );
      uvs.push(distance / 18, k / radial);
    }
  }
  for (let i = 0; i < path.length - 1; i += 1) {
    for (let k = 0; k < radial; k += 1) {
      const next = (k + 1) % radial;
      const a = base + i * radial + k;
      const b = base + i * radial + next;
      const c = base + (i + 1) * radial + next;
      const d = base + (i + 1) * radial + k;
      addQuad(indices, a, b, c, d);
    }
  }
}

function normalize3(vector: { x: number; y: number; z: number }): {
  x: number;
  y: number;
  z: number;
} {
  const mag = Math.hypot(vector.x, vector.y, vector.z) || 1;
  return { x: vector.x / mag, y: vector.y / mag, z: vector.z / mag };
}

function cross3(
  a: { x: number; y: number; z: number },
  b: { x: number; y: number; z: number },
): { x: number; y: number; z: number } {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function resampleClosedPath(path: Vec2[], count: number): Vec2[] {
  const open =
    path.length > 1 &&
    Math.hypot(path[0].x - path[path.length - 1].x, path[0].y - path[path.length - 1].y) < 0.05
      ? path.slice(0, -1)
      : path;
  const closed = [...open, open[0]];
  return resamplePath(closed, count + 1).slice(0, count);
}

function alignedExitCircle(mouth: Vec2[], hang: Vec2, radius: number): Vec2[] {
  const startAngle = Math.atan2(mouth[0].y - hang.y, mouth[0].x - hang.x);
  const area = mouth.reduce((sum, point, index) => {
    const next = mouth[(index + 1) % mouth.length];
    return sum + point.x * next.y - next.x * point.y;
  }, 0);
  const direction = area >= 0 ? 1 : -1;
  return mouth.map((_, index) => {
    const angle = startAngle + direction * ((Math.PI * 2 * index) / mouth.length);
    return {
      x: hang.x + Math.cos(angle) * radius,
      y: hang.y + Math.sin(angle) * radius,
    };
  });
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
  const mesh = meshFrom(positions, indices, uvs, material);
  orientFacesToward(mesh, { x: 0, y: 0, z: 1 });
  return mesh;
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
    { u: 0, v: -1.4 },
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
    { u: CUSHION_DEPTH_MM, v: -1.4 },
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

function extrudeShape(
  shape: THREE.Shape,
  depth: number,
  bevelMm = 0,
): THREE.BufferGeometry {
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: bevelMm > 0 ? Math.max(depth - 2 * bevelMm, 0.4) : depth,
    bevelEnabled: bevelMm > 0,
    bevelThickness: bevelMm,
    bevelSize: bevelMm,
    bevelOffset: bevelMm > 0 ? -bevelMm : 0,
    bevelSegments: 2,
    curveSegments: 24,
  });
  geometry.computeVertexNormals();
  return geometry;
}

function applyPlanarUVs(geometry: THREE.BufferGeometry, tileMm: number): void {
  const position = geometry.getAttribute("position");
  const uvs = new Float32Array(position.count * 2);
  for (let i = 0; i < position.count; i += 1) {
    uvs[i * 2] = position.getX(i) / tileMm;
    uvs[i * 2 + 1] = position.getY(i) / tileMm;
  }
  geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
}

function applyLeatherUVs(
  geometry: THREE.BufferGeometry,
  tileMm: number,
  contour: readonly Vec2[],
): void {
  const position = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal");
  const uvs = new Float32Array(position.count * 2);
  const arc = contourArcLengths(contour);
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    if (!normal || Math.abs(normal.getZ(i)) >= 0.55) {
      uvs[i * 2] = x / tileMm;
      uvs[i * 2 + 1] = y / tileMm;
    } else {
      uvs[i * 2] = nearestContourArcMm({ x, y }, contour, arc) / tileMm;
      uvs[i * 2 + 1] = z / tileMm;
    }
  }
  geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
}

function contourArcLengths(contour: readonly Vec2[]): number[] {
  const lengths = [0];
  for (let i = 1; i < contour.length; i += 1) {
    lengths.push(
      lengths[i - 1] +
        Math.hypot(contour[i].x - contour[i - 1].x, contour[i].y - contour[i - 1].y),
    );
  }
  return lengths;
}

function nearestContourArcMm(
  point: Vec2,
  contour: readonly Vec2[],
  arc: readonly number[],
): number {
  let best = 0;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (let i = 0; i < contour.length - 1; i += 1) {
    const start = contour[i];
    const end = contour[i + 1];
    const vx = end.x - start.x;
    const vy = end.y - start.y;
    const span = vx * vx + vy * vy;
    const t =
      span <= 1e-8
        ? 0
        : Math.max(0, Math.min(1, ((point.x - start.x) * vx + (point.y - start.y) * vy) / span));
    const projected = { x: start.x + vx * t, y: start.y + vy * t };
    const distance = Math.hypot(point.x - projected.x, point.y - projected.y);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = arc[i] + Math.hypot(projected.x - start.x, projected.y - start.y);
    }
  }
  return best;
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

function appendPoints(target: Vec2[], points: readonly Vec2[]): void {
  for (const point of points) {
    const prev = target[target.length - 1];
    if (!prev || Math.hypot(prev.x - point.x, prev.y - point.y) > 0.05) {
      target.push(point);
    }
  }
}

function orientFacesToward(
  mesh: THREE.Mesh,
  desired: { x: number; y: number; z: number },
): void {
  const geometry = mesh.geometry;
  const position = geometry.getAttribute("position");
  const index = geometry.getIndex();
  if (!index) {
    return;
  }
  for (let t = 0; t < index.count; t += 3) {
    const ia = index.getX(t);
    const ib = index.getX(t + 1);
    const ic = index.getX(t + 2);
    const normal = triangleNormal(position, ia, ib, ic);
    if (normal.x * desired.x + normal.y * desired.y + normal.z * desired.z < 0) {
      index.setX(t + 1, ic);
      index.setX(t + 2, ib);
    }
  }
  index.needsUpdate = true;
  geometry.computeVertexNormals();
}

function orientCushionFaces(mesh: THREE.Mesh): void {
  const geometry = mesh.geometry;
  const position = geometry.getAttribute("position");
  const index = geometry.getIndex();
  if (!index) {
    return;
  }
  let topNormalZ = 0;
  let topCount = 0;
  let maxZ = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < position.count; i += 1) {
    maxZ = Math.max(maxZ, position.getZ(i));
  }
  for (let t = 0; t < index.count; t += 3) {
    const ia = index.getX(t);
    const ib = index.getX(t + 1);
    const ic = index.getX(t + 2);
    const centroidZ =
      (position.getZ(ia) + position.getZ(ib) + position.getZ(ic)) / 3;
    if (centroidZ < maxZ - 4) {
      continue;
    }
    topNormalZ += triangleNormal(position, ia, ib, ic).z;
    topCount += 1;
  }
  if (topCount > 0 && topNormalZ < 0) {
    for (let t = 0; t < index.count; t += 3) {
      const ib = index.getX(t + 1);
      index.setX(t + 1, index.getX(t + 2));
      index.setX(t + 2, ib);
    }
    index.needsUpdate = true;
  }
  geometry.computeVertexNormals();
}

function triangleNormal(
  position: THREE.BufferAttribute | THREE.InterleavedBufferAttribute,
  ia: number,
  ib: number,
  ic: number,
): { x: number; y: number; z: number } {
  const abx = position.getX(ib) - position.getX(ia);
  const aby = position.getY(ib) - position.getY(ia);
  const abz = position.getZ(ib) - position.getZ(ia);
  const acx = position.getX(ic) - position.getX(ia);
  const acy = position.getY(ic) - position.getY(ia);
  const acz = position.getZ(ic) - position.getZ(ia);
  return {
    x: aby * acz - abz * acy,
    y: abz * acx - abx * acz,
    z: abx * acy - aby * acx,
  };
}

export function averageFaceNormal(mesh: THREE.Mesh): { x: number; y: number; z: number } {
  const geometry = mesh.geometry;
  const position = geometry.getAttribute("position");
  const index = geometry.getIndex();
  const sum = { x: 0, y: 0, z: 0 };
  const triangleCount = index ? index.count / 3 : position.count / 3;
  for (let t = 0; t < triangleCount; t += 1) {
    const ia = index ? index.getX(t * 3) : t * 3;
    const ib = index ? index.getX(t * 3 + 1) : t * 3 + 1;
    const ic = index ? index.getX(t * 3 + 2) : t * 3 + 2;
    const normal = triangleNormal(position, ia, ib, ic);
    sum.x += normal.x;
    sum.y += normal.y;
    sum.z += normal.z;
  }
  return sum;
}

export function averageOuterFaceOutwardDot(mesh: THREE.Mesh): number {
  const outward = mesh.userData.railOutward as { x: number; y: number } | undefined;
  const geometry = mesh.geometry;
  const position = geometry.getAttribute("position");
  const index = geometry.getIndex();
  if (!outward || !index) {
    return 0;
  }
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < position.count; i += 1) {
    cx += position.getX(i);
    cy += position.getY(i);
  }
  cx /= position.count;
  cy /= position.count;
  let sum = 0;
  let count = 0;
  for (let t = 0; t < index.count; t += 3) {
    const ia = index.getX(t);
    const ib = index.getX(t + 1);
    const ic = index.getX(t + 2);
    const centroidX =
      (position.getX(ia) + position.getX(ib) + position.getX(ic)) / 3;
    const centroidY =
      (position.getY(ia) + position.getY(ib) + position.getY(ic)) / 3;
    const along =
      (centroidX - cx) * outward.x + (centroidY - cy) * outward.y;
    if (along <= 0) {
      continue;
    }
    const normal = triangleNormal(position, ia, ib, ic);
    if (Math.abs(normal.z) > 0.55) {
      continue;
    }
    sum += normal.x * outward.x + normal.y * outward.y;
    count += 1;
  }
  return count === 0 ? 0 : sum / count;
}

export function averageTopFaceNormalZ(mesh: THREE.Mesh): number {
  const geometry = mesh.geometry;
  const position = geometry.getAttribute("position");
  const index = geometry.getIndex();
  if (!index) {
    return 0;
  }
  let maxZ = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < position.count; i += 1) {
    maxZ = Math.max(maxZ, position.getZ(i));
  }
  let sum = 0;
  let count = 0;
  for (let t = 0; t < index.count; t += 3) {
    const ia = index.getX(t);
    const ib = index.getX(t + 1);
    const ic = index.getX(t + 2);
    const centroidZ =
      (position.getZ(ia) + position.getZ(ib) + position.getZ(ic)) / 3;
    if (centroidZ < maxZ - 4) {
      continue;
    }
    sum += triangleNormal(position, ia, ib, ic).z;
    count += 1;
  }
  return count === 0 ? 0 : sum / count;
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

function namedMesh(root: THREE.Object3D, name: string): THREE.Mesh {
  let found: THREE.Mesh | null = null;
  root.traverse((node) => {
    if (node instanceof THREE.Mesh && node.name === name) {
      found = node;
    }
  });
  if (!found) {
    throw new Error(`Missing mesh ${name}`);
  }
  return found;
}

function worldBox(mesh: THREE.Mesh): THREE.Box3 {
  mesh.updateWorldMatrix(true, false);
  return new THREE.Box3().setFromObject(mesh);
}

function measureInnerRadiusMm(
  mesh: THREE.Mesh,
  leatherContour: readonly Vec2[],
  center: Vec2,
): number {
  const position = mesh.geometry.getAttribute("position");
  const radii: number[] = [];
  mesh.updateWorldMatrix(true, false);
  const vertex = new THREE.Vector3();
  for (let i = 0; i < position.count; i += 1) {
    vertex.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
    const nearest = nearestContourDistance({ x: vertex.x, y: vertex.y }, leatherContour);
    if (nearest <= 0.35) {
      radii.push(Math.hypot(vertex.x - center.x, vertex.y - center.y));
    }
  }
  if (radii.length === 0) {
    throw new Error("No leather inner-edge vertices were found.");
  }
  radii.sort((a, b) => a - b);
  return radii[Math.floor(radii.length / 2)];
}
