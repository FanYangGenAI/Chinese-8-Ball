import {
  resolveRuntimeConfig,
  shotGeometry,
  type PocketId,
  type Vec2,
} from "@chinese-8-ball/geometry";

export type CutSide = "left" | "right" | "straight";

/**
 * Left/right is judged along the cue ball travel direction:
 * if the object ball leaves to the left, the shot is a left cut.
 */
export function cutSideFromDirections(
  aim: { x: number; y: number },
  potting: { x: number; y: number },
): CutSide {
  const cross = aim.x * potting.y - aim.y * potting.x;
  if (Math.abs(cross) < 1e-6) {
    return "straight";
  }
  const right = { x: aim.y, y: -aim.x };
  const alongRight = potting.x * right.x + potting.y * right.y;
  return alongRight > 0 ? "right" : "left";
}

export function measuredCutSide(
  cue: { x: number; y: number },
  ghost: { x: number; y: number },
  potting: { x: number; y: number },
): CutSide {
  return cutSideFromDirections(
    { x: ghost.x - cue.x, y: ghost.y - cue.y },
    potting,
  );
}

export type TrainingLayout = {
  id: string;
  cue: Vec2;
  object: Vec2;
  pocketId: PocketId;
  expectedCutAngleDeg: number;
  cutSide: CutSide;
};

const CUE_DISTANCE_MM = 520;

export const DEFAULT_LAYOUT: TrainingLayout = {
  id: "default",
  cue: { x: -420, y: -180 },
  object: { x: 360, y: 140 },
  pocketId: "top-right",
  expectedCutAngleDeg: 5.7,
  cutSide: "left",
};

export const PRESET_LAYOUTS: TrainingLayout[] = [
  presetLayout("straight", { x: 620, y: 210 }, "top-right", 0, "straight"),
  presetLayout("small-angle", { x: 520, y: 160 }, "top-right", 12, "right"),
  presetLayout("half-ball", { x: 480, y: 80 }, "top-right", 30, "left"),
  presetLayout("thin-cut", { x: 360, y: 40 }, "top-right", 58, "left"),
  presetLayout("side-pocket", { x: -180, y: 280 }, "top-side", 18, "left"),
  presetLayout("object-near-rail", { x: 860, y: 560 }, "top-right", 22, "right"),
];

const PRESET_LABELS: Record<string, string> = {
  straight: "直线",
  "small-angle": "小角度",
  "half-ball": "半球",
  "thin-cut": "薄切",
  "side-pocket": "中袋",
  "object-near-rail": "目标球近库",
};

export function presetLabel(id: string): string {
  return PRESET_LABELS[id] ?? id;
}

function presetLayout(
  id: string,
  object: Vec2,
  pocketId: PocketId,
  expectedCutAngleDeg: number,
  cutSide: CutSide,
): TrainingLayout {
  return {
    id,
    object,
    pocketId,
    expectedCutAngleDeg,
    cutSide,
    cue: cueForCut(object, pocketId, expectedCutAngleDeg, cutSide, CUE_DISTANCE_MM),
  };
}

function cueForCut(
  object: Vec2,
  pocketId: PocketId,
  cutAngleDeg: number,
  cutSide: CutSide,
  distanceMm: number,
): Vec2 {
  const runtime = resolveRuntimeConfig({});
  const pocketAim =
    runtime.pockets.find((pocket) => pocket.id === pocketId)?.aimPoint ?? object;
  const shot = shotGeometry(object, pocketAim, runtime.table);
  if (!shot) {
    return object;
  }
  const signed =
    cutSide === "straight" ? 0 : cutSide === "left" ? -cutAngleDeg : cutAngleDeg;
  const theta = (signed * Math.PI) / 180;
  const potting = shot.pottingDirection;
  const aim = {
    x: potting.x * Math.cos(theta) - potting.y * Math.sin(theta),
    y: potting.x * Math.sin(theta) + potting.y * Math.cos(theta),
  };
  return {
    x: shot.ghostCenter.x - aim.x * distanceMm,
    y: shot.ghostCenter.y - aim.y * distanceMm,
  };
}
