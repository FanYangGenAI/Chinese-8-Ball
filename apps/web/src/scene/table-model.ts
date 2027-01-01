import {
  cushionSegments,
  pocketGeometries,
  type RuntimeConfig,
  type Vec2,
} from "@chinese-8-ball/geometry";
import * as THREE from "three";
import type { TableMaterials } from "./materials";

export function createTableModel(
  runtime: RuntimeConfig,
  materials: TableMaterials,
): THREE.Group {
  const group = new THREE.Group();
  const clothZ = runtime.table.clothFromFloorMm;
  const railHeight = Math.max(
    runtime.table.cushionTopFromFloorMm - clothZ,
    runtime.table.cushionNoseFallbackMm,
  );
  const railX = Math.max(
    (runtime.table.outerLengthMm - runtime.table.lengthMm) / 2,
    80,
  );
  const railY = Math.max(
    (runtime.table.outerWidthMm - runtime.table.widthMm) / 2,
    80,
  );

  group.add(createCarpet(materials));
  group.add(createClothBed(runtime, materials, clothZ));
  group.add(createCushions(runtime, materials, clothZ, railHeight, railX, railY));
  group.add(createCabinet(runtime, materials, clothZ, railX, railY));
  group.add(createLegs(runtime, materials, clothZ));
  group.add(createPockets(runtime, materials, clothZ, railHeight, railX, railY));
  return group;
}

function createCarpet(materials: TableMaterials): THREE.Mesh {
  const carpet = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), materials.carpet);
  carpet.receiveShadow = true;
  return carpet;
}

function createClothBed(
  runtime: RuntimeConfig,
  materials: TableMaterials,
  clothZ: number,
): THREE.Group {
  const group = new THREE.Group();
  const bed = new THREE.Mesh(
    new THREE.BoxGeometry(runtime.table.lengthMm, runtime.table.widthMm, 28),
    materials.cloth,
  );
  bed.position.z = clothZ - 14;
  bed.receiveShadow = true;
  bed.castShadow = true;
  group.add(bed);

  const cloth = new THREE.Mesh(
    new THREE.PlaneGeometry(runtime.table.lengthMm, runtime.table.widthMm),
    materials.cloth,
  );
  cloth.position.z = clothZ + 0.4;
  cloth.receiveShadow = true;
  group.add(cloth);
  return group;
}

function createCushions(
  runtime: RuntimeConfig,
  materials: TableMaterials,
  clothZ: number,
  railHeight: number,
  railX: number,
  railY: number,
): THREE.Group {
  const group = new THREE.Group();
  for (const segment of cushionSegments(runtime.table)) {
    const alongX =
      Math.abs(segment.end.x - segment.start.x) >=
      Math.abs(segment.end.y - segment.start.y);
    const outward = outwardFromSegment(segment.start, segment.end, runtime);
    const railDepth = alongX ? railY : railX;
    const length = Math.hypot(
      segment.end.x - segment.start.x,
      segment.end.y - segment.start.y,
    );
    const midX = (segment.start.x + segment.end.x) / 2;
    const midY = (segment.start.y + segment.end.y) / 2;
    const cushionDepth = 46;

    const cushion = new THREE.Mesh(
      new THREE.BoxGeometry(
        alongX ? length : cushionDepth,
        alongX ? cushionDepth : length,
        railHeight,
      ),
      materials.cloth,
    );
    cushion.position.set(
      midX + outward.x * (cushionDepth / 2),
      midY + outward.y * (cushionDepth / 2),
      clothZ + railHeight / 2,
    );
    cushion.castShadow = true;
    cushion.receiveShadow = true;
    group.add(cushion);

    const nose = new THREE.Mesh(
      new THREE.CylinderGeometry(7, 7, length, 12),
      materials.cloth,
    );
    if (alongX) {
      nose.rotation.z = Math.PI / 2;
    }
    nose.position.set(midX, midY, clothZ + railHeight - 7);
    group.add(nose);

    const woodDepth = Math.max(railDepth - 28, 70);
    const wood = new THREE.Mesh(
      new THREE.BoxGeometry(
        alongX ? length : woodDepth,
        alongX ? woodDepth : length,
        16,
      ),
      materials.wood,
    );
    wood.position.set(
      midX + outward.x * (28 + woodDepth / 2),
      midY + outward.y * (28 + woodDepth / 2),
      clothZ + railHeight + 2,
    );
    wood.castShadow = true;
    wood.receiveShadow = true;
    group.add(wood);
  }
  return group;
}

function createCabinet(
  runtime: RuntimeConfig,
  materials: TableMaterials,
  clothZ: number,
  railX: number,
  railY: number,
): THREE.Group {
  const group = new THREE.Group();
  const outerL = runtime.table.lengthMm + railX * 2;
  const outerW = runtime.table.widthMm + railY * 2;
  const apronTop = clothZ - 8;
  const darkHeight = 150;
  const trimHeight = 36;
  const dark = new THREE.Mesh(
    new THREE.BoxGeometry(outerL - 8, outerW - 8, darkHeight),
    materials.apron,
  );
  dark.position.z = apronTop - darkHeight / 2;
  dark.castShadow = true;
  dark.receiveShadow = true;
  group.add(dark);

  const trim = new THREE.Mesh(
    new THREE.BoxGeometry(outerL + 6, outerW + 6, trimHeight),
    materials.trim,
  );
  trim.position.z = apronTop - darkHeight - trimHeight / 2;
  trim.castShadow = true;
  group.add(trim);

  const skirt = new THREE.Mesh(
    new THREE.BoxGeometry(outerL - 40, outerW - 40, 28),
    materials.apron,
  );
  skirt.position.z = apronTop - darkHeight - trimHeight - 14;
  group.add(skirt);
  return group;
}

function createLegs(
  runtime: RuntimeConfig,
  materials: TableMaterials,
  clothZ: number,
): THREE.Group {
  const group = new THREE.Group();
  const legTop = clothZ - 200;
  const x = runtime.table.outerLengthMm / 2 - 110;
  const y = runtime.table.outerWidthMm / 2 - 110;
  const positions: Array<[number, number]> = [
    [x, y],
    [x, -y],
    [-x, y],
    [-x, -y],
    [0, y],
    [0, -y],
  ];
  for (const [px, py] of positions) {
    const leg = createLeg(materials.trim, legTop);
    leg.position.set(px, py, 0);
    group.add(leg);
  }
  return group;
}

function createPockets(
  runtime: RuntimeConfig,
  materials: TableMaterials,
  clothZ: number,
  railHeight: number,
  railX: number,
  railY: number,
): THREE.Group {
  const group = new THREE.Group();
  const mouth = runtime.table.pocketMouthWidthMm;
  for (const pocket of pocketGeometries(runtime.table)) {
    const outward = {
      x: -pocket.inwardNormal.x,
      y: -pocket.inwardNormal.y,
    };
    const railDepth = pocket.kind === "side" ? railY : Math.min(railX, railY);
    const hole = new THREE.Mesh(
      new THREE.CylinderGeometry(mouth * 0.42, mouth * 0.28, 90, 24),
      materials.hole,
    );
    hole.rotation.x = Math.PI / 2;
    hole.position.set(
      pocket.aimPoint.x + outward.x * 8,
      pocket.aimPoint.y + outward.y * 8,
      clothZ - 28,
    );
    group.add(hole);

    const leather = new THREE.Mesh(
      new THREE.TorusGeometry(mouth * 0.5, 14, 12, 28, Math.PI * 1.25),
      materials.leather,
    );
    leather.rotation.x = Math.PI / 2;
    leather.rotation.z = Math.atan2(outward.y, outward.x) - Math.PI * 0.62;
    leather.position.set(
      pocket.aimPoint.x + outward.x * (railDepth * 0.38),
      pocket.aimPoint.y + outward.y * (railDepth * 0.38),
      clothZ + 4,
    );
    leather.castShadow = true;
    group.add(leather);

    const hood = new THREE.Mesh(
      new THREE.CylinderGeometry(mouth * 0.52, mouth * 0.46, 18, 24, 1, true, 0, Math.PI * 1.2),
      materials.leather,
    );
    hood.rotation.x = Math.PI / 2;
    hood.rotation.z = Math.atan2(outward.y, outward.x);
    hood.position.set(
      pocket.aimPoint.x + outward.x * (railDepth * 0.46),
      pocket.aimPoint.y + outward.y * (railDepth * 0.46),
      clothZ - 4,
    );
    group.add(hood);

    const net = new THREE.Mesh(
      new THREE.CylinderGeometry(mouth * 0.42, mouth * 0.2, 130, 18, 1, true),
      materials.net,
    );
    net.rotation.x = Math.PI / 2;
    net.position.set(
      pocket.aimPoint.x + outward.x * (railDepth * 0.52),
      pocket.aimPoint.y + outward.y * (railDepth * 0.52),
      clothZ - 78,
    );
    group.add(net);

    const iron = new THREE.Mesh(
      new THREE.TorusGeometry(mouth * 0.38, 4, 8, 20),
      materials.gold,
    );
    iron.rotation.x = Math.PI / 2;
    iron.position.set(
      pocket.aimPoint.x + outward.x * (railDepth * 0.48),
      pocket.aimPoint.y + outward.y * (railDepth * 0.48),
      clothZ - 36,
    );
    group.add(iron);

    for (const jaw of pocket.jaws) {
      if (jaw.radiusMm <= 0) {
        continue;
      }
      const knuckle = new THREE.Mesh(
        new THREE.CylinderGeometry(jaw.radiusMm, jaw.radiusMm, railHeight, 18),
        materials.cloth,
      );
      knuckle.rotation.x = Math.PI / 2;
      knuckle.position.set(jaw.center.x, jaw.center.y, clothZ + railHeight / 2);
      knuckle.castShadow = true;
      group.add(knuckle);
    }
  }
  return group;
}

function createLeg(material: THREE.Material, height: number): THREE.Mesh {
  const scale = height / 420;
  const points = [
    [0, 0],
    [54, 0],
    [58, 16],
    [42, 42],
    [50, 78],
    [36, 120],
    [48, 168],
    [34, 214],
    [46, 262],
    [32, 312],
    [44, 360],
    [60, 392],
    [62, 420],
    [0, 420],
  ].map(([x, y]) => new THREE.Vector2(x * scale, y * scale));
  const leg = new THREE.Mesh(new THREE.LatheGeometry(points, 20), material);
  leg.rotation.x = Math.PI / 2;
  leg.castShadow = true;
  return leg;
}

function outwardFromSegment(
  start: Vec2,
  end: Vec2,
  runtime: RuntimeConfig,
): Vec2 {
  const midX = (start.x + end.x) / 2;
  const midY = (start.y + end.y) / 2;
  if (Math.abs(midY) >= runtime.table.halfWidthMm - 1) {
    return { x: 0, y: Math.sign(midY) || 1 };
  }
  return { x: Math.sign(midX) || 1, y: 0 };
}
