import {
  POCKET_IDS,
  isBallOnTable,
  type PocketId,
  type RuntimeConfig,
  type Vec2,
} from "@chinese-8-ball/geometry";
import {
  DRAW_CUT_CAP_DEG,
  bandContains,
  layoutLegality,
  layoutTruth,
  type DistanceBand,
} from "./layout-meta";
import { mulberry32, pickIndex, randomBetween } from "./rng";

export type DrawnLayout = {
  id: string;
  cue: Vec2;
  object: Vec2;
  pocketId: PocketId;
  distanceBand: DistanceBand;
  seed: number;
};

export class DrawLayoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DrawLayoutError";
  }
}

export function drawRandomBandLayout(
  runtime: RuntimeConfig,
  seed: number,
  maxAttempts = 6000,
): DrawnLayout {
  const bands = ["near", "mid", "far"] as const;
  const band = bands[pickIndex(mulberry32(seed), bands.length)];
  return drawBandLayout(runtime, band, seed, maxAttempts);
}

export function drawBandLayout(
  runtime: RuntimeConfig,
  band: "near" | "mid" | "far",
  seed: number,
  maxAttempts = 6000,
): DrawnLayout {
  const rng = mulberry32(seed);
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const cue = randomTablePoint(runtime, rng);
    const object = randomTablePoint(runtime, rng);
    const pocketId = POCKET_IDS[pickIndex(rng, POCKET_IDS.length)];
    const layout = { cue, object, pocketId };
    const truth = layoutTruth(runtime, layout, band);
    if (!truth) {
      continue;
    }
    if (!bandContains(band, truth.cueObjectDistanceMm)) {
      continue;
    }
    if (truth.cutAngleDeg > DRAW_CUT_CAP_DEG) {
      continue;
    }
    if (!layoutLegality(runtime, layout).legal) {
      continue;
    }
    return {
      id: `${band}-${seed}-${attempt}`,
      cue,
      object,
      pocketId,
      distanceBand: band,
      seed,
    };
  }
  throw new DrawLayoutError(
    `Unable to draw a legal ${band} layout within ${maxAttempts} attempts.`,
  );
}

function randomTablePoint(runtime: RuntimeConfig, rng: () => number): Vec2 {
  const inset = runtime.table.ballRadiusMm + 8;
  for (let i = 0; i < 40; i += 1) {
    const point = {
      x: randomBetween(
        rng,
        -runtime.table.halfLengthMm + inset,
        runtime.table.halfLengthMm - inset,
      ),
      y: randomBetween(
        rng,
        -runtime.table.halfWidthMm + inset,
        runtime.table.halfWidthMm - inset,
      ),
    };
    if (isBallOnTable(point, runtime.table)) {
      return point;
    }
  }
  return { x: 0, y: 0 };
}
