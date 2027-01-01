import {
  cushionSegments,
  pocketGeometries,
  type RuntimeConfig,
  type Vec2,
} from "@chinese-8-ball/geometry";
import * as THREE from "three";

export type FurnitureMaterials = {
  cloth: THREE.Material;
  wood: THREE.Material;
  apron: THREE.Material;
  apronDark: THREE.Material;
  trim: THREE.Material;
  leather: THREE.Material;
  net: THREE.Material;
  gold: THREE.Material;
  hole: THREE.Material;
  logo: THREE.Material;
};

export function createFurnitureMaterials(): FurnitureMaterials {
  const clothMap = paintCloth();
  const woodMap = paintWood();
  const logoMap = paintLogo();
  return {
    cloth: new THREE.MeshPhysicalMaterial({
      map: clothMap,
      color: "#1dcb4e",
      roughness: 0.74,
      sheen: 0.7,
      sheenColor: new THREE.Color("#e7ffd8"),
      sheenRoughness: 0.62,
    }),
    wood: new THREE.MeshPhysicalMaterial({
      map: woodMap,
      color: "#2b1812",
      roughness: 0.28,
      clearcoat: 0.72,
      clearcoatRoughness: 0.18,
    }),
    apron: new THREE.MeshPhysicalMaterial({
      color: "#e4b9aa",
      roughness: 0.42,
      clearcoat: 0.22,
    }),
    apronDark: new THREE.MeshPhysicalMaterial({
      map: woodMap,
      color: "#1d120e",
      roughness: 0.38,
      clearcoat: 0.3,
    }),
    trim: new THREE.MeshPhysicalMaterial({
      color: "#f0d8cc",
      roughness: 0.36,
      clearcoat: 0.28,
    }),
    leather: new THREE.MeshStandardMaterial({
      color: "#e6d0a6",
      roughness: 0.62,
    }),
    net: new THREE.MeshStandardMaterial({
      color: "#f4f1e8",
      roughness: 0.86,
      wireframe: true,
    }),
    gold: new THREE.MeshStandardMaterial({
      color: "#c4a15d",
      roughness: 0.3,
      metalness: 0.7,
    }),
    hole: new THREE.MeshStandardMaterial({ color: "#090909", roughness: 1 }),
    logo: new THREE.MeshBasicMaterial({ map: logoMap, transparent: true }),
  };
}

export function createJoyFurniture(runtime: RuntimeConfig): THREE.Group {
  const materials = createFurnitureMaterials();
  const root = new THREE.Group();
  root.name = "joy-q8-furniture";
  const clothZ = runtime.table.clothFromFloorMm;
  const railHeight = Math.max(
    runtime.table.cushionTopFromFloorMm - clothZ,
    runtime.table.cushionNoseFallbackMm,
  );
  const railX = Math.max((runtime.table.outerLengthMm - runtime.table.lengthMm) / 2, 80);
  const railY = Math.max((runtime.table.outerWidthMm - runtime.table.widthMm) / 2, 80);

  root.add(createBed(runtime, materials, clothZ));
  root.add(createRails(runtime, materials, clothZ, railHeight, railX, railY));
  root.add(createCabinet(runtime, materials, clothZ, railX, railY));
  root.add(createLegs(runtime, materials, clothZ));
  root.add(createPockets(runtime, materials, clothZ, railHeight, railX, railY));
  root.add(createLogos(runtime, materials, clothZ, railY));
  return root;
}

function createBed(
  runtime: RuntimeConfig,
  materials: FurnitureMaterials,
  clothZ: number,
): THREE.Group {
  const group = new THREE.Group();
  const slate = new THREE.Mesh(
    new THREE.BoxGeometry(runtime.table.lengthMm, runtime.table.widthMm, 36),
    materials.cloth,
  );
  slate.position.z = clothZ - 18;
  slate.castShadow = true;
  slate.receiveShadow = true;
  group.add(slate);
  return group;
}

function createRails(
  runtime: RuntimeConfig,
  materials: FurnitureMaterials,
  clothZ: number,
  railHeight: number,
  railX: number,
  railY: number,
): THREE.Group {
  const group = new THREE.Group();
  for (const segment of cushionSegments(runtime.table)) {
    const alongX =
      Math.abs(segment.end.x - segment.start.x) >= Math.abs(segment.end.y - segment.start.y);
    const outward = outwardOf(segment.start, segment.end, runtime);
    const railDepth = alongX ? railY : railX;
    const length = Math.hypot(segment.end.x - segment.start.x, segment.end.y - segment.start.y);
    const midX = (segment.start.x + segment.end.x) / 2;
    const midY = (segment.start.y + segment.end.y) / 2;

    group.add(
      extrudeRail(
        segment.start,
        segment.end,
        outward,
        clothZ,
        cushionProfile(railHeight),
        materials.cloth,
      ),
    );
    group.add(
      extrudeRail(
        segment.start,
        segment.end,
        outward,
        clothZ,
        woodProfile(railHeight, railDepth),
        materials.wood,
      ),
    );

    const sight = new THREE.Mesh(new THREE.SphereGeometry(7, 12, 10), materials.trim);
    sight.position.set(
      midX + outward.x * (railDepth - 18),
      midY + outward.y * (railDepth - 18),
      clothZ + railHeight + 8,
    );
    group.add(sight);
    void length;
  }
  return group;
}

function createCabinet(
  runtime: RuntimeConfig,
  materials: FurnitureMaterials,
  clothZ: number,
  railX: number,
  railY: number,
): THREE.Group {
  const group = new THREE.Group();
  const outerL = runtime.table.lengthMm + railX * 2;
  const outerW = runtime.table.widthMm + railY * 2;
  const top = clothZ - 16;

  addBox(group, materials.wood, outerL, outerW, 34, 0, 0, top - 17);
  addBox(group, materials.apron, outerL - 8, outerW - 8, 46, 0, 0, top - 57);
  addBox(group, materials.apronDark, outerL - 16, outerW - 16, 126, 0, 0, top - 143);
  addBox(group, materials.apron, outerL - 6, outerW - 6, 26, 0, 0, top - 219);

  const panelXs = [-outerL * 0.28, outerL * 0.28];
  for (const x of panelXs) {
    addBox(group, materials.apron, 210, 10, 96, x, outerW / 2 - 4, top - 143);
    addBox(group, materials.apron, 210, 10, 96, x, -outerW / 2 + 4, top - 143);
    addDiamond(group, materials.trim, x, outerW / 2 + 2, top - 143);
    addDiamond(group, materials.trim, x, -outerW / 2 - 2, top - 143);
  }
  return group;
}

function createLegs(
  runtime: RuntimeConfig,
  materials: FurnitureMaterials,
  clothZ: number,
): THREE.Group {
  const group = new THREE.Group();
  const height = clothZ - 236;
  const x = runtime.table.outerLengthMm / 2 - 118;
  const y = runtime.table.outerWidthMm / 2 - 118;
  for (const [px, py] of [
    [x, y],
    [x, -y],
    [-x, y],
    [-x, -y],
    [0, y],
    [0, -y],
  ] as Array<[number, number]>) {
    const leg = turnedLeg(materials.trim, height);
    leg.position.set(px, py, 0);
    group.add(leg);
  }
  return group;
}

function createPockets(
  runtime: RuntimeConfig,
  materials: FurnitureMaterials,
  clothZ: number,
  railHeight: number,
  railX: number,
  railY: number,
): THREE.Group {
  const group = new THREE.Group();
  const mouth = runtime.table.pocketMouthWidthMm;
  for (const pocket of pocketGeometries(runtime.table)) {
    const outward = { x: -pocket.inwardNormal.x, y: -pocket.inwardNormal.y };
    const railDepth = pocket.kind === "side" ? railY : Math.min(railX, railY);
    const mx = pocket.aimPoint.x + outward.x * 8;
    const my = pocket.aimPoint.y + outward.y * 8;

    const well = new THREE.Mesh(
      new THREE.CylinderGeometry(mouth * 0.4, mouth * 0.28, 100, 28),
      materials.hole,
    );
    well.rotation.x = Math.PI / 2;
    well.position.set(mx, my, clothZ - 30);
    group.add(well);

    const leather = new THREE.Mesh(
      new THREE.TorusGeometry(mouth * 0.43, 8, 12, 28, Math.PI * 1.35),
      materials.leather,
    );
    leather.rotation.x = Math.PI / 2;
    leather.rotation.z = Math.atan2(outward.y, outward.x) - Math.PI * 0.67;
    leather.position.set(
      mx + outward.x * 18,
      my + outward.y * 18,
      clothZ + 3,
    );
    group.add(leather);

    const net = new THREE.Mesh(
      new THREE.CylinderGeometry(mouth * 0.4, mouth * 0.16, 180, 16, 6, true),
      materials.net,
    );
    net.rotation.x = Math.PI / 2;
    net.position.set(
      pocket.aimPoint.x + outward.x * (railDepth + 22),
      pocket.aimPoint.y + outward.y * (railDepth + 22),
      clothZ - 112,
    );
    group.add(net);

    const iron = new THREE.Mesh(
      new THREE.TorusGeometry(mouth * 0.33, 3.2, 8, 18),
      materials.gold,
    );
    iron.rotation.x = Math.PI / 2;
    iron.position.set(
      pocket.aimPoint.x + outward.x * (railDepth + 8),
      pocket.aimPoint.y + outward.y * (railDepth + 8),
      clothZ - 34,
    );
    group.add(iron);

    for (const jaw of pocket.jaws) {
      if (jaw.radiusMm <= 0) {
        continue;
      }
      const knuckle = new THREE.Mesh(
        new THREE.SphereGeometry(jaw.radiusMm + 3, 16, 12),
        materials.cloth,
      );
      knuckle.scale.z = 1.15;
      knuckle.position.set(jaw.center.x, jaw.center.y, clothZ + railHeight * 0.55);
      group.add(knuckle);
    }
  }
  return group;
}

function createLogos(
  runtime: RuntimeConfig,
  materials: FurnitureMaterials,
  clothZ: number,
  railY: number,
): THREE.Group {
  const group = new THREE.Group();
  const logo = new THREE.Mesh(new THREE.PlaneGeometry(220, 36), materials.logo);
  logo.position.set(0, -(runtime.table.halfWidthMm + railY + 1), clothZ - 78);
  logo.rotation.x = Math.PI / 2;
  group.add(logo);
  return group;
}

function cushionProfile(railHeight: number): THREE.Shape {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.4);
  shape.lineTo(0, railHeight * 0.42);
  shape.quadraticCurveTo(3, railHeight + 1, 14, railHeight);
  shape.lineTo(40, railHeight * 0.7);
  shape.lineTo(46, 6);
  shape.lineTo(46, 0.4);
  shape.closePath();
  return shape;
}

function woodProfile(railHeight: number, railDepth: number): THREE.Shape {
  const shape = new THREE.Shape();
  const inner = 40;
  const outer = Math.max(railDepth, inner + 28);
  shape.moveTo(inner, railHeight - 6);
  shape.lineTo(inner, railHeight + 8);
  shape.lineTo(outer - 10, railHeight + 8);
  shape.quadraticCurveTo(outer + 2, railHeight + 4, outer, railHeight - 10);
  shape.lineTo(outer, 8);
  shape.lineTo(inner, 8);
  shape.closePath();
  return shape;
}

function extrudeRail(
  start: Vec2,
  end: Vec2,
  outward: Vec2,
  clothZ: number,
  shape: THREE.Shape,
  material: THREE.Material,
): THREE.Mesh {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const length = Math.hypot(dx, dy);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: length,
    bevelEnabled: false,
    curveSegments: 10,
  });
  const mesh = new THREE.Mesh(geometry, material);
  const xAxis = new THREE.Vector3(outward.x, outward.y, 0).normalize();
  const yAxis = new THREE.Vector3(0, 0, 1);
  const zAxis = new THREE.Vector3().crossVectors(xAxis, yAxis).normalize();
  const along = new THREE.Vector3(dx / length, dy / length, 0);
  const origin = zAxis.dot(along) >= 0 ? start : end;
  mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis));
  mesh.position.set(origin.x, origin.y, clothZ);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function turnedLeg(material: THREE.Material, height: number): THREE.Mesh {
  const scale = height / 420;
  const points = [
    [0, 0],
    [48, 0],
    [58, 16],
    [38, 40],
    [54, 78],
    [34, 118],
    [52, 164],
    [32, 210],
    [50, 258],
    [30, 306],
    [48, 352],
    [64, 388],
    [66, 420],
    [0, 420],
  ].map(([x, y]) => new THREE.Vector2(x * scale, y * scale));
  const leg = new THREE.Mesh(new THREE.LatheGeometry(points, 28), material);
  leg.rotation.x = Math.PI / 2;
  leg.castShadow = true;
  return leg;
}

function addBox(
  group: THREE.Group,
  material: THREE.Material,
  x: number,
  y: number,
  z: number,
  px: number,
  py: number,
  pz: number,
): void {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(x, y, z), material);
  mesh.position.set(px, py, pz);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
}

function addDiamond(
  group: THREE.Group,
  material: THREE.Material,
  x: number,
  y: number,
  z: number,
): void {
  const mesh = new THREE.Mesh(new THREE.OctahedronGeometry(16, 0), material);
  mesh.scale.set(0.7, 0.25, 1.3);
  mesh.position.set(x, y, z);
  group.add(mesh);
}

function outwardOf(start: Vec2, end: Vec2, runtime: RuntimeConfig): Vec2 {
  const midX = (start.x + end.x) / 2;
  const midY = (start.y + end.y) / 2;
  if (Math.abs(midY) >= runtime.table.halfWidthMm - 1) {
    return { x: 0, y: Math.sign(midY) || 1 };
  }
  return { x: Math.sign(midX) || 1, y: 0 };
}

function paintCloth(): THREE.CanvasTexture {
  return canvasTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = "#18c248";
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 12000; i += 1) {
      ctx.fillStyle = `rgba(255,255,255,${Math.random() * 0.08})`;
      ctx.fillRect(Math.random() * w, Math.random() * h, 1, 2);
    }
  }, 8, 4);
}

function paintWood(): THREE.CanvasTexture {
  return canvasTexture(512, 256, (ctx, w, h) => {
    ctx.fillStyle = "#2a1812";
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 1) {
      ctx.fillStyle = `rgba(0,0,0,${0.05 + (y % 11) / 140})`;
      ctx.fillRect(0, y, w, 1);
    }
  }, 3, 1);
}

function paintLogo(): THREE.CanvasTexture {
  return canvasTexture(512, 96, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#f4f7fb";
    ctx.fillRect(8, 18, 70, 60);
    ctx.fillStyle = "#1f6b3a";
    ctx.font = "bold 42px sans-serif";
    ctx.fillText("JOY", 92, 62);
    ctx.fillStyle = "#d7dee8";
    ctx.font = "28px sans-serif";
    ctx.fillText("Q8", 190, 60);
  }, 1, 1);
}

function canvasTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  repeatX: number,
  repeatY: number,
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas 2D context is unavailable.");
  }
  draw(ctx, width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.anisotropy = 8;
  return texture;
}
