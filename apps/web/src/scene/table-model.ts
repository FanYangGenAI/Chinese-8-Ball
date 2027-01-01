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
    const cushionDepth = 48;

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
      new THREE.CylinderGeometry(8, 8, length, 14),
      materials.cloth,
    );
    if (alongX) {
      nose.rotation.z = Math.PI / 2;
    }
    nose.position.set(midX, midY, clothZ + railHeight - 8);
    group.add(nose);

    const woodDepth = Math.max(railDepth - cushionDepth, 72);
    const woodTop = new THREE.Mesh(
      new THREE.BoxGeometry(
        alongX ? length : woodDepth,
        alongX ? woodDepth : length,
        18,
      ),
      materials.wood,
    );
    woodTop.position.set(
      midX + outward.x * (cushionDepth + woodDepth / 2),
      midY + outward.y * (cushionDepth + woodDepth / 2),
      clothZ + railHeight + 1,
    );
    woodTop.castShadow = true;
    woodTop.receiveShadow = true;
    group.add(woodTop);

    const fascia = new THREE.Mesh(
      new THREE.BoxGeometry(
        alongX ? length : 16,
        alongX ? 16 : length,
        52,
      ),
      materials.wood,
    );
    fascia.position.set(
      midX + outward.x * (railDepth - 8),
      midY + outward.y * (railDepth - 8),
      clothZ + railHeight - 18,
    );
    fascia.castShadow = true;
    group.add(fascia);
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
  const top = clothZ - 18;

  const railSkirt = new THREE.Mesh(
    new THREE.BoxGeometry(outerL, outerW, 36),
    materials.wood,
  );
  railSkirt.position.z = top - 18;
  railSkirt.castShadow = true;
  group.add(railSkirt);

  const pinkBand = new THREE.Mesh(
    new THREE.BoxGeometry(outerL - 10, outerW - 10, 42),
    materials.apron,
  );
  pinkBand.position.z = top - 57;
  pinkBand.castShadow = true;
  group.add(pinkBand);

  const darkPanel = new THREE.Mesh(
    new THREE.BoxGeometry(outerL - 18, outerW - 18, 118),
    materials.apronDark,
  );
  darkPanel.position.z = top - 137;
  darkPanel.castShadow = true;
  darkPanel.receiveShadow = true;
  group.add(darkPanel);

  const bottomTrim = new THREE.Mesh(
    new THREE.BoxGeometry(outerL - 8, outerW - 8, 28),
    materials.apron,
  );
  bottomTrim.position.z = top - 210;
  group.add(bottomTrim);
  return group;
}

function createLegs(
  runtime: RuntimeConfig,
  materials: TableMaterials,
  clothZ: number,
): THREE.Group {
  const group = new THREE.Group();
  const legTop = clothZ - 228;
  const x = runtime.table.outerLengthMm / 2 - 120;
  const y = runtime.table.outerWidthMm / 2 - 120;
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
    const railDepth = pocket.kind === "side" ? railY : Math.hypot(railX, railY) * 0.55;
    const mouthX = pocket.aimPoint.x + outward.x * 10;
    const mouthY = pocket.aimPoint.y + outward.y * 10;

    const well = new THREE.Mesh(
      new THREE.CylinderGeometry(mouth * 0.42, mouth * 0.3, 90, 28),
      materials.hole,
    );
    well.rotation.x = Math.PI / 2;
    well.position.set(mouthX, mouthY, clothZ - 28);
    group.add(well);

    const lip = new THREE.Mesh(
      new THREE.TorusGeometry(mouth * 0.42, 6, 10, 28),
      materials.leather,
    );
    lip.rotation.x = Math.PI / 2;
    lip.position.set(mouthX, mouthY, clothZ + 1);
    group.add(lip);

    const net = new THREE.Mesh(
      new THREE.CylinderGeometry(mouth * 0.4, mouth * 0.16, 170, 22, 1, true),
      materials.net,
    );
    net.rotation.x = Math.PI / 2;
    net.position.set(
      pocket.aimPoint.x + outward.x * (railDepth + 18),
      pocket.aimPoint.y + outward.y * (railDepth + 18),
      clothZ - 108,
    );
    group.add(net);

    const iron = new THREE.Mesh(
      new THREE.TorusGeometry(mouth * 0.34, 3.5, 8, 18),
      materials.gold,
    );
    iron.rotation.x = Math.PI / 2;
    iron.position.set(
      pocket.aimPoint.x + outward.x * (railDepth * 0.58),
      pocket.aimPoint.y + outward.y * (railDepth * 0.58),
      clothZ - 28,
    );
    group.add(iron);

    for (const jaw of pocket.jaws) {
      if (jaw.radiusMm <= 0) {
        continue;
      }
      const knuckle = new THREE.Mesh(
        new THREE.CylinderGeometry(jaw.radiusMm + 2, jaw.radiusMm + 2, railHeight, 18),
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
    [50, 0],
    [56, 18],
    [40, 48],
    [52, 86],
    [36, 128],
    [50, 176],
    [34, 222],
    [48, 270],
    [32, 318],
    [46, 362],
    [62, 392],
    [64, 420],
    [0, 420],
  ].map(([x, y]) => new THREE.Vector2(x * scale, y * scale));
  const leg = new THREE.Mesh(new THREE.LatheGeometry(points, 22), material);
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
