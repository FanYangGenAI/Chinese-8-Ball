import {
  cushionSegments,
  pocketProfileById,
  type RuntimeConfig,
  type Vec2,
} from "@chinese-8-ball/geometry";
import * as THREE from "three";

export function createPocketDebugOverlay(runtime: RuntimeConfig): THREE.Group {
  const root = new THREE.Group();
  root.name = "pocket-debug-overlay";
  const z = runtime.table.clothFromFloorMm + 18;
  const corner = pocketProfileById("top-right", runtime.table);
  const side = pocketProfileById("top-side", runtime.table);

  root.add(polyline(corner.jawContour, z, "#4de2ff"));
  root.add(polyline(side.jawContour, z, "#4de2ff"));
  root.add(polyline(corner.slateContour, z + 1, "#ff4fd8"));
  root.add(polyline(side.slateContour, z + 1, "#ff4fd8"));
  root.add(polyline(corner.leatherContour, z + 2, "#f0d48a"));
  root.add(polyline(side.leatherContour, z + 2, "#f0d48a"));

  for (const segment of cushionSegments(runtime.table)) {
    if (segment.start.x >= -80 && segment.start.y >= -20) {
      root.add(polyline([segment.start, segment.end], z + 0.5, "#ffe566"));
    }
  }
  for (const jaw of [...corner.jaws, ...side.jaws]) {
    root.add(circle(jaw.center, jaw.radiusMm, z + 0.5, "#ffe566"));
  }

  root.add(labelSprite(`mouth ${corner.mouthWidthMm} mm`, corner.openingCenter, z + 8));
  root.add(labelSprite(`jaw R${corner.jawRadiusMm}`, corner.tangentPoints[0], z + 8));
  root.add(
    labelSprite(
      `slate R${corner.slateCutRadiusMm} D${corner.slateCutDepthMm}`,
      {
        x: corner.openingCenter.x - 40,
        y: corner.openingCenter.y - 40,
      },
      z + 8,
    ),
  );
  root.add(labelSprite(`mouth ${side.mouthWidthMm} mm`, side.openingCenter, z + 8));
  root.add(labelSprite(`jaw R${side.jawRadiusMm}`, side.tangentPoints[0], z + 8));
  root.add(
    labelSprite(
      `slate R${side.slateCutRadiusMm} D${side.slateCutDepthMm}`,
      { x: 0, y: side.openingCenter.y - 70 },
      z + 8,
    ),
  );
  root.add(
    labelSprite(
      "leather rail U",
      {
        x: side.leatherContour[Math.floor(side.leatherContour.length / 2)].x,
        y: side.leatherContour[Math.floor(side.leatherContour.length / 2)].y + 16,
      },
      z + 8,
    ),
  );
  return root;
}

function polyline(points: Vec2[], z: number, color: string): THREE.Line {
  const geometry = new THREE.BufferGeometry().setFromPoints(
    points.map((point) => new THREE.Vector3(point.x, point.y, z)),
  );
  return new THREE.Line(geometry, new THREE.LineBasicMaterial({ color }));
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
  return new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(points),
    new THREE.LineBasicMaterial({ color }),
  );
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
