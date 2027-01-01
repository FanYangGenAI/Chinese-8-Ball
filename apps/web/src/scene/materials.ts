import * as THREE from "three";

export type TableMaterials = {
  cloth: THREE.MeshPhysicalMaterial;
  wood: THREE.MeshPhysicalMaterial;
  apron: THREE.MeshPhysicalMaterial;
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

  const carpetMap = canvasTexture(drawCarpet, 512, 512);
  carpetMap.wrapS = THREE.RepeatWrapping;
  carpetMap.wrapT = THREE.RepeatWrapping;
  carpetMap.repeat.set(10, 10);

  const cloth = new THREE.MeshPhysicalMaterial({
    map: clothMap,
    color: "#18c44a",
    roughness: 0.78,
    sheen: 0.55,
    sheenColor: new THREE.Color("#d8ffd0"),
    sheenRoughness: 0.7,
    envMapIntensity: 0.35,
  });
  const wood = new THREE.MeshPhysicalMaterial({
    map: woodMap,
    color: "#6b1812",
    roughness: 0.55,
    metalness: 0.02,
    clearcoat: 0.18,
    clearcoatRoughness: 0.4,
    envMapIntensity: 0.25,
  });
  const apron = new THREE.MeshPhysicalMaterial({
    map: woodMap,
    color: "#5a1814",
    roughness: 0.34,
    clearcoat: 0.35,
    clearcoatRoughness: 0.35,
    envMapIntensity: 0.25,
  });
  const trim = new THREE.MeshPhysicalMaterial({
    color: "#c9a56a",
    roughness: 0.42,
    metalness: 0.08,
    clearcoat: 0.35,
  });
  const leather = new THREE.MeshStandardMaterial({
    color: "#e8d2a8",
    roughness: 0.7,
    envMapIntensity: 0.2,
  });
  const net = new THREE.MeshStandardMaterial({
    color: "#f3f1ea",
    roughness: 0.9,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.92,
  });
  const gold = new THREE.MeshStandardMaterial({
    color: "#c6a15a",
    roughness: 0.32,
    metalness: 0.72,
  });
  const hole = new THREE.MeshStandardMaterial({
    color: "#070707",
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
  const textures = [clothMap, woodMap, carpetMap];

  return {
    cloth,
    wood,
    apron,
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
  ctx.fillStyle = "#14b83e";
  ctx.fillRect(0, 0, width, height);
  for (let i = 0; i < 9000; i += 1) {
    const shade = 150 + Math.floor(Math.random() * 70);
    ctx.fillStyle = `rgba(${shade - 40}, ${shade + 40}, ${shade - 50}, 0.18)`;
    ctx.fillRect(Math.random() * width, Math.random() * height, 1.2, 2.4);
  }
}

function drawWood(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
): void {
  ctx.fillStyle = "#7c1d16";
  ctx.fillRect(0, 0, width, height);
  for (let y = 0; y < height; y += 1) {
    const wave = Math.sin(y * 0.07) * 10 + Math.sin(y * 0.021) * 18;
    ctx.fillStyle = `rgba(40, 10, 8, ${0.08 + (y % 17) / 180})`;
    ctx.fillRect(0, y, width, 1);
    ctx.fillStyle = "rgba(180, 90, 60, 0.05)";
    ctx.fillRect(wave + 40, y, 80, 1);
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
