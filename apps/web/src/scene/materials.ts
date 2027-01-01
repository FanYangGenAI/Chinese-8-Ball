import * as THREE from "three";

export type TableMaterials = {
  cloth: THREE.MeshPhysicalMaterial;
  wood: THREE.MeshPhysicalMaterial;
  apron: THREE.MeshPhysicalMaterial;
  apronDark: THREE.MeshPhysicalMaterial;
  trim: THREE.MeshPhysicalMaterial;
  leather: THREE.MeshStandardMaterial;
  net: THREE.MeshStandardMaterial;
  gold: THREE.MeshStandardMaterial;
  hole: THREE.MeshStandardMaterial;
  carpet: THREE.MeshStandardMaterial;
  cue: THREE.MeshPhysicalMaterial;
  object: THREE.MeshPhysicalMaterial;
  ghost: THREE.MeshPhysicalMaterial;
  dispose: () => void;
};

export function createTableMaterials(): TableMaterials {
  const clothMap = canvasTexture(drawCloth, 512, 512);
  clothMap.wrapS = THREE.RepeatWrapping;
  clothMap.wrapT = THREE.RepeatWrapping;
  clothMap.repeat.set(8, 4);

  const woodMap = canvasTexture(drawWood, 512, 256);
  woodMap.wrapS = THREE.RepeatWrapping;
  woodMap.wrapT = THREE.RepeatWrapping;
  woodMap.repeat.set(3, 1);

  const netMap = canvasTexture(drawNet, 256, 256);
  netMap.wrapS = THREE.RepeatWrapping;
  netMap.wrapT = THREE.RepeatWrapping;
  netMap.repeat.set(3, 2);

  const carpetMap = canvasTexture(drawCarpet, 512, 512);
  carpetMap.wrapS = THREE.RepeatWrapping;
  carpetMap.wrapT = THREE.RepeatWrapping;
  carpetMap.repeat.set(10, 10);

  const cloth = new THREE.MeshPhysicalMaterial({
    map: clothMap,
    color: "#1bc44c",
    roughness: 0.8,
    sheen: 0.45,
    sheenColor: new THREE.Color("#d8ffd0"),
    sheenRoughness: 0.72,
    envMapIntensity: 0.28,
  });
  const wood = new THREE.MeshPhysicalMaterial({
    map: woodMap,
    color: "#2a1812",
    roughness: 0.34,
    metalness: 0.04,
    clearcoat: 0.55,
    clearcoatRoughness: 0.22,
    envMapIntensity: 0.22,
  });
  const apron = new THREE.MeshPhysicalMaterial({
    color: "#e2b7a8",
    roughness: 0.46,
    clearcoat: 0.2,
    envMapIntensity: 0.2,
  });
  const apronDark = new THREE.MeshPhysicalMaterial({
    map: woodMap,
    color: "#241510",
    roughness: 0.4,
    clearcoat: 0.28,
    envMapIntensity: 0.18,
  });
  const trim = new THREE.MeshPhysicalMaterial({
    color: "#edd4c8",
    roughness: 0.4,
    clearcoat: 0.25,
    envMapIntensity: 0.2,
  });
  const leather = new THREE.MeshStandardMaterial({
    color: "#d9c29a",
    roughness: 0.68,
    envMapIntensity: 0.16,
  });
  const net = new THREE.MeshStandardMaterial({
    map: netMap,
    color: "#f7f5ef",
    roughness: 0.88,
    side: THREE.DoubleSide,
    transparent: true,
    alphaTest: 0.2,
    envMapIntensity: 0.1,
  });
  const gold = new THREE.MeshStandardMaterial({
    color: "#b08a4a",
    roughness: 0.38,
    metalness: 0.65,
  });
  const hole = new THREE.MeshStandardMaterial({
    color: "#0a0a0a",
    roughness: 1,
  });
  const carpet = new THREE.MeshStandardMaterial({
    map: carpetMap,
    color: "#3a342c",
    roughness: 0.95,
  });
  const cue = new THREE.MeshPhysicalMaterial({
    color: "#f7f3e8",
    roughness: 0.18,
    clearcoat: 0.9,
    clearcoatRoughness: 0.12,
  });
  const object = new THREE.MeshPhysicalMaterial({
    color: "#d9a441",
    roughness: 0.2,
    clearcoat: 0.85,
    clearcoatRoughness: 0.14,
  });
  const ghost = new THREE.MeshPhysicalMaterial({
    color: "#d7f3ff",
    roughness: 0.25,
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
  });

  const materials = [
    cloth,
    wood,
    apron,
    apronDark,
    trim,
    leather,
    net,
    gold,
    hole,
    carpet,
    cue,
    object,
    ghost,
  ];
  const textures = [clothMap, woodMap, netMap, carpetMap];

  return {
    cloth,
    wood,
    apron,
    apronDark,
    trim,
    leather,
    net,
    gold,
    hole,
    carpet,
    cue,
    object,
    ghost,
    dispose: () => {
      for (const material of materials) {
        material.dispose();
      }
      for (const texture of textures) {
        texture.dispose();
      }
    },
  };
}

function canvasTexture(
  draw: (ctx: CanvasRenderingContext2D, size: number, height: number) => void,
  width: number,
  height: number,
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
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

function drawCloth(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
): void {
  ctx.fillStyle = "#16b842";
  ctx.fillRect(0, 0, width, height);
  for (let i = 0; i < 9000; i += 1) {
    const shade = 150 + Math.floor(Math.random() * 70);
    ctx.fillStyle = `rgba(${shade - 40}, ${shade + 40}, ${shade - 50}, 0.16)`;
    ctx.fillRect(Math.random() * width, Math.random() * height, 1.2, 2.4);
  }
}

function drawWood(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
): void {
  ctx.fillStyle = "#2c1a14";
  ctx.fillRect(0, 0, width, height);
  for (let y = 0; y < height; y += 1) {
    ctx.fillStyle = `rgba(12, 6, 4, ${0.08 + (y % 13) / 160})`;
    ctx.fillRect(0, y, width, 1);
  }
}

function drawNet(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
): void {
  ctx.clearRect(0, 0, width, height);
  ctx.strokeStyle = "rgba(245, 242, 234, 0.95)";
  ctx.lineWidth = 3;
  for (let i = -height; i < width + height; i += 18) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + height, height);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i, height);
    ctx.lineTo(i + height, 0);
    ctx.stroke();
  }
}

function drawCarpet(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
): void {
  ctx.fillStyle = "#2a2622";
  ctx.fillRect(0, 0, width, height);
  for (let y = 24; y < height; y += 48) {
    for (let x = 24; x < width; x += 48) {
      ctx.beginPath();
      ctx.strokeStyle = "rgba(196, 176, 132, 0.28)";
      ctx.lineWidth = 2;
      ctx.arc(x, y, 14, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}
