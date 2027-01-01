import type { PocketId, Vec2 } from "@chinese-8-ball/geometry";

export type TrainingLayout = {
  id: string;
  cue: Vec2;
  object: Vec2;
  pocketId: PocketId;
};

export const DEFAULT_LAYOUT: TrainingLayout = {
  id: "default",
  cue: { x: -420, y: -180 },
  object: { x: 360, y: 140 },
  pocketId: "top-right",
};

export const PRESET_LAYOUTS: TrainingLayout[] = [
  {
    id: "straight",
    cue: { x: 180, y: -40 },
    object: { x: 620, y: 210 },
    pocketId: "top-right",
  },
  {
    id: "small-angle",
    cue: { x: 40, y: -80 },
    object: { x: 520, y: 160 },
    pocketId: "top-right",
  },
  {
    id: "half-ball",
    cue: { x: -80, y: -220 },
    object: { x: 480, y: 80 },
    pocketId: "top-right",
  },
  {
    id: "thin-cut",
    cue: { x: -260, y: -40 },
    object: { x: 420, y: 240 },
    pocketId: "top-right",
  },
  {
    id: "side-pocket",
    cue: { x: -360, y: 40 },
    object: { x: -180, y: 300 },
    pocketId: "top-side",
  },
  {
    id: "object-near-rail",
    cue: { x: -40, y: -40 },
    object: { x: 980, y: 540 },
    pocketId: "top-right",
  },
];
