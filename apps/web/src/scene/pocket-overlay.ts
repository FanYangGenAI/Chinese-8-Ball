import {
  cushionSegments,
  pocketProfileById,
  type PocketProfile,
  type RuntimeConfig,
  type Vec2,
} from "@chinese-8-ball/geometry";
import * as THREE from "three";

export type OverlayFocus = "corner" | "side";

export function createPocketDebugOverlay(
  runtime: RuntimeConfig,
  focus: OverlayFocus = "corner",
  renderNosePaths: Vec2[][] = [],
): THREE.Group {
  const root = new THREE.Group();
  root.name = "pocket-debug-overlay";
  const z = runtime.table.clothFromFloorMm + 18;
  const profile = pocketProfileById(focus === "corner" ? "top-right" : "top-side", runtime.table);

  root.add(polyline(profile.jawContour, z, "#4de2ff"));
  root.add(polyline(profile.slateContour, z + 1, "#ff4fd8"));
  root.add(polyline(profile.leatherContour, z + 2, "#f0d48a"));
  root.add(polyline(profile.netMouthContour, z + 2.5, "#9ad0ff"));
  for (const path of renderNosePaths) {
    const local = splitNosePath(path, profile);
    for (const segment of local) {
      root.add(polyline(segment, z + 3.5, "#9dffb0"));
    }
  }

  for (const segment of cushionSegments(runtime.table)) {
    if (nearPocket(segment.start, profile) || nearPocket(segment.end, profile)) {
      root.add(polyline([segment.start, segment.end], z + 0.5, "#ffe566"));
    }
  }
  for (const jaw of profile.jaws) {
    root.add(circle(jaw.center, jaw.radiusMm, z + 0.5, "#ffe566"));
  }

  const labels = overlayLabels(profile, focus);
  for (const label of labels) {
    root.add(labelSprite(label.text, label.point, z + 8));
  }
  return root;
}

function overlayLabels(
  profile: PocketProfile,
  focus: OverlayFocus,
): Array<{ text: string; point: Vec2 }> {
  const clear = profile.narrowestClearWidthMm.toFixed(3);
  if (focus === "corner") {
    return [
      { text: `nominal ${profile.mouthWidthMm} mm`, point: { x: 900, y: 430 } },
      { text: `clear ${clear} mm`, point: { x: 900, y: 388 } },
      { text: `jaw R${profile.jawRadiusMm}`, point: { x: 900, y: 346 } },
      {
        text: `slate R${profile.slateCutRadiusMm} D${profile.slateCutDepthMm}`,
        point: { x: 900, y: 304 },
      },
      { text: "collision yellow", point: { x: 900, y: 262 } },
      { text: "render white/green", point: { x: 900, y: 220 } },
    ];
  }
  return [
    { text: `nominal ${profile.mouthWidthMm} mm`, point: { x: 150, y: 400 } },
    { text: `clear ${clear} mm`, point: { x: 150, y: 358 } },
    { text: `jaw R${profile.jawRadiusMm}`, point: { x: 150, y: 316 } },
    {
      text: `slate R${profile.slateCutRadiusMm} D${profile.slateCutDepthMm}`,
      point: { x: 150, y: 274 },
    },
    { text: "collision yellow", point: { x: 150, y: 232 } },
    { text: "render white/green", point: { x: 150, y: 190 } },
  ];
}

function nearPocket(point: Vec2, profile: PocketProfile): boolean {
  return (
    Math.hypot(point.x - profile.openingCenter.x, point.y - profile.openingCenter.y) < 180
  );
}

function splitNosePath(path: Vec2[], profile: PocketProfile): Vec2[][] {
  const segments: Vec2[][] = [];
  let current: Vec2[] = [];
  for (const point of path) {
    if (nearPocket(point, profile)) {
      current.push(point);
      continue;
    }
    if (current.length > 1) {
      segments.push(current);
    }
    current = [];
  }
  if (current.length > 1) {
    segments.push(current);
  }
  return segments;
}

function polyline(points: Vec2[], z: number, color: string): THREE.Line {
  const geometry = new THREE.BufferGeometry().setFromPoints(
    points.map((point) => new THREE.Vector3(point.x, point.y, z)),
  );
  const line = new THREE.Line(
    geometry,
    new THREE.LineBasicMaterial({ color, depthTest: false }),
  );
  line.renderOrder = 10;
  return line;
}

function circle(center: Vec2, radius: number, z: number, color: string): THREE.Line {
  const points: THREE.Vector3[] = [];
  for (let i = 0; i <= 48; i += 1) {
    const angle = (Math.PI * 2 * i) / 48;
    points.push(
      new THREE.Vector3(
        center.x + Math.cos(angle) * radius,
        center.y + Math.sin(angle) * radius,
        z,
      ),
    );
  }
  const line = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(points),
    new THREE.LineBasicMaterial({ color, depthTest: false }),
  );
  line.renderOrder = 10;
  return line;
}

function labelSprite(text: string, point: Vec2, z: number): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "rgba(8,12,10,0.72)";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#f4f7fb";
    ctx.font = "36px sans-serif";
    ctx.fillText(text, 16, 60);
  }
  const texture = new THREE.CanvasTexture(canvas);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false }));
  sprite.position.set(point.x, point.y, z);
  sprite.scale.set(180, 34, 1);
  return sprite;
}
