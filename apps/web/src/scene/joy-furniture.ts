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
      color: "#1dcb4e",
      roughness: 0.78,
      sheen: 0.82,
      sheenColor: new THREE.Color("#e7ffd8"),
      sheenRoughness: 0.58,
    }),
    wood: new THREE.MeshPhysicalMaterial({
      map: woodMap,
      color: "#2b1812",
      roughness: 0.46,
      clearcoat: 0.28,
      clearcoatRoughness: 0.4,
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
      roughness: 0.58,
      side: THREE.DoubleSide,
    }),
    net: createNetMaterial(),
    gold: new THREE.MeshStandardMaterial({
      color: "#c4a15d",
      roughness: 0.3,
      metalness: 0.7,
    }),
    hole: new THREE.MeshStandardMaterial({ color: "#090909", roughness: 1 }),
    logo: new THREE.MeshBasicMaterial({ map: logoMap, transparent: true }),
    slate: new THREE.MeshStandardMaterial({
      color: "#3d4a46",
      roughness: 0.92,
    }),
  };
}

export function createJoyFurniture(runtime: RuntimeConfig): THREE.Group {
  const materials = createFurnitureMaterials();
  return createQuarterPocketTable(runtime, materials);
}

function paintCloth(): THREE.CanvasTexture {
  return canvasTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = "#18c248";
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 22000; i += 1) {
      ctx.fillStyle = `rgba(255,255,255,${Math.random() * 0.1})`;
      ctx.fillRect(Math.random() * w, Math.random() * h, 1, 2);
    }
    for (let i = 0; i < 8000; i += 1) {
      ctx.fillStyle = `rgba(0,40,12,${Math.random() * 0.08})`;
      ctx.fillRect(Math.random() * w, Math.random() * h, 1, 1);
    }
  }, 10, 6);
}

function createNetMaterial(): THREE.MeshStandardMaterial {
  const weave = canvasTexture(256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = "#f4f1e8";
    ctx.lineWidth = 6;
    for (let i = -h; i < w + h; i += 40) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + h, h);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i - h, h);
      ctx.stroke();
    }
  }, 3, 2);
  const alpha = canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 7;
    for (let i = -h; i < w + h; i += 40) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + h, h);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i - h, h);
      ctx.stroke();
    }
  }, 3, 2);
  return new THREE.MeshStandardMaterial({
    map: weave,
    alphaMap: alpha,
    color: "#f7f4ec",
    emissive: "#f4f1e8",
    emissiveIntensity: 0.22,
    roughness: 0.86,
    transparent: true,
    opacity: 1,
    side: THREE.DoubleSide,
    depthWrite: false,
    alphaTest: 0.08,
  });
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
