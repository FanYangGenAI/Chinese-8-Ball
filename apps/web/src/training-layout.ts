import {
  resolveRuntimeConfig,
  shotGeometry,
  type PocketId,
  type Vec2,
} from "@chinese-8-ball/geometry";

export type CutSide = "left" | "right" | "straight";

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
  expectedCutAngleDeg: 0,
  cutSide: "straight",
};

export const PRESET_LAYOUTS: TrainingLayout[] = [
  presetLayout("straight", { x: 620, y: 210 }, "top-right", 0, "straight"),
  presetLayout("small-angle", { x: 520, y: 160 }, "top-right", 12, "left"),
  presetLayout("half-ball", { x: 480, y: 80 }, "top-right", 30, "right"),
  presetLayout("thin-cut", { x: 360, y: 40 }, "top-right", 58, "right"),
  presetLayout("side-pocket", { x: -180, y: 280 }, "top-side", 18, "right"),
  presetLayout("object-near-rail", { x: 860, y: 560 }, "top-right", 22, "left"),
];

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
    cutSide === "straight" ? 0 : cutSide === "left" ? cutAngleDeg : -cutAngleDeg;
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
