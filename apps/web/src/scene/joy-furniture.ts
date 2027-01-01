import { type RuntimeConfig } from "@chinese-8-ball/geometry";
import * as THREE from "three";
import { createQuarterPocketTable } from "./pocket-mesh";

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
  slate: THREE.Material;
};

export function createFurnitureMaterials(): FurnitureMaterials {
  const clothMap = paintCloth();
  const woodMap = paintWood();
  const logoMap = paintLogo();
  return {
    cloth: new THREE.MeshPhysicalMaterial({
      map: clothMap,
      color: "#147a36",
      roughness: 0.92,
      sheen: 0.28,
      sheenColor: new THREE.Color("#cfe8c4"),
      sheenRoughness: 0.86,
      side: THREE.DoubleSide,
    }),
    wood: new THREE.MeshPhysicalMaterial({
      map: woodMap,
      color: "#8d2c1d",
      roughness: 0.58,
      clearcoat: 0.03,
      clearcoatRoughness: 0.78,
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
      map: paintLeather(),
      color: "#f0e6d4",
      roughness: 0.78,
      side: THREE.DoubleSide,
    }),
    net: new THREE.MeshStandardMaterial({
      color: "#efe8d8",
      roughness: 0.9,
      metalness: 0,
    }),
    gold: new THREE.MeshStandardMaterial({
      color: "#c4a15d",
      roughness: 0.3,
      metalness: 0.7,
    }),
    hole: new THREE.MeshStandardMaterial({ color: "#090909", roughness: 1 }),
    logo: new THREE.MeshBasicMaterial({ map: logoMap, transparent: true }),
    slate: new THREE.MeshStandardMaterial({
      color: "#ffffff",
      roughness: 0.92,
      vertexColors: true,
    }),
  };
}

let cachedFurnitureMaterials: FurnitureMaterials | null = null;

export function getFurnitureMaterials(): FurnitureMaterials {
  if (!cachedFurnitureMaterials) {
    cachedFurnitureMaterials = createFurnitureMaterials();
  }
  return cachedFurnitureMaterials;
}

export function disposeFurnitureMaterials(): void {
  if (!cachedFurnitureMaterials) {
    return;
  }
  for (const material of Object.values(cachedFurnitureMaterials)) {
    if (material instanceof THREE.Material) {
      const mapped = material as THREE.Material & { map?: THREE.Texture | null };
      mapped.map?.dispose();
      material.dispose();
    }
  }
  cachedFurnitureMaterials = null;
}

export function createJoyFurniture(runtime: RuntimeConfig): THREE.Group {
  return createQuarterPocketTable(runtime, getFurnitureMaterials());
}

function paintCloth(): THREE.CanvasTexture {
  return canvasTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = "#d7efd0";
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 3) {
      ctx.fillStyle = `rgba(18, 72, 28, ${0.08 + (y % 6) * 0.01})`;
      ctx.fillRect(0, y, w, 1);
    }
    for (let i = 0; i < 22000; i += 1) {
      ctx.fillStyle = `rgba(255, 255, 245, ${0.12 + Math.random() * 0.16})`;
      ctx.fillRect(Math.random() * w, Math.random() * h, 1.2, 2.6);
    }
    for (let i = 0; i < 18000; i += 1) {
      ctx.fillStyle = `rgba(12, 48, 18, ${0.14 + Math.random() * 0.16})`;
      ctx.fillRect(Math.random() * w, Math.random() * h, 1.3, 1.3);
    }
  }, 1, 1);
}

function paintLeather(): THREE.CanvasTexture {
  return canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = "#f3eadc";
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 7000; i += 1) {
      const shade = 150 + Math.floor(Math.random() * 50);
      ctx.fillStyle = `rgba(${shade}, ${shade - 18}, ${shade - 36}, 0.28)`;
      ctx.fillRect(Math.random() * w, Math.random() * h, 1.8, 1.4);
    }
    for (let i = 0; i < 1800; i += 1) {
      ctx.fillStyle = "rgba(120, 96, 72, 0.18)";
      ctx.beginPath();
      ctx.arc(Math.random() * w, Math.random() * h, 1.2 + Math.random() * 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }, 1, 1);
}

function paintWood(): THREE.CanvasTexture {
  return canvasTexture(512, 256, (ctx, w, h) => {
    ctx.fillStyle = "#b44532";
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 1) {
      const wave = Math.sin(y / 11) * 6 + Math.sin(y / 29) * 4;
      ctx.strokeStyle = `rgba(72, 28, 20, ${0.28 + ((y + wave) % 7) / 28})`;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y + wave * 0.12);
      ctx.stroke();
    }
    for (let i = 0; i < 18; i += 1) {
      ctx.strokeStyle = "rgba(42, 16, 12, 0.34)";
      ctx.beginPath();
      const y = 8 + i * 14;
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(w * 0.28, y + 3, w * 0.72, y - 2, w, y + 1);
      ctx.stroke();
    }
  }, 2, 1);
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
