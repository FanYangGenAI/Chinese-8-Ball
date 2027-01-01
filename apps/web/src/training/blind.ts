import { aimErrors, type RuntimeConfig, type Vec2 } from "@chinese-8-ball/geometry";
import { drawBandLayout } from "./draw";
import {
  DRAW_CUT_CAP_DEG,
  layoutTruth,
  type DistanceBand,
  type LayoutTruth,
} from "./layout-meta";
import { mulberry32, pickIndex } from "./rng";
import type { CutSide } from "../training-layout";

export type CutBand = "small" | "medium" | "thin";

export type BlindTrialPlan = {
  index: number;
  layout: {
    id: string;
    cue: Vec2;
    object: Vec2;
    pocketId: ReturnType<typeof drawBandLayout>["pocketId"];
    distanceBand: DistanceBand;
  };
  truth: LayoutTruth;
};

export type BlindTrialRecord = BlindTrialPlan & {
  estimate: Vec2;
  positionErrorMm: number;
  radialErrorMm: number;
  tangentialErrorMm: number;
  directionErrorDeg: number | null;
  aimDirectionErrorDeg: number | null;
  thicknessKind: string;
  thicknessDelta: number | null;
  within5: boolean;
  within10: boolean;
  within15: boolean;
  elapsedMs: number;
  addressEyeHeightMm: number;
  addressEye: { x: number; y: number; z: number };
  telemetry?: import("./trial-telemetry").TrialTelemetrySnapshot;
  confirmLookHeadingDeg?: number;
  confirmLookPitchDeg?: number;
  viewportWidth?: number;
  viewportHeight?: number;
  markerStyle?: string;
  seenBefore?: boolean;
  drawSeed?: number | null;
};

export type ScoreSummary = {
  trialCount: number;
  within5Count: number;
  within10Count: number;
  within15Count: number;
  accuracy5: number;
  accuracy10: number;
  accuracy15: number;
  position: ErrorMoments;
  radial: ErrorMoments;
  tangential: ErrorMoments;
  directionDefinedCount: number;
  aimDirectionDefinedCount: number;
  byBand: Record<"near" | "mid" | "far", GroupSummary>;
  bySide: Record<"left" | "right", GroupSummary>;
};

export type ErrorMoments = {
  meanAbs: number;
  signedMean: number;
  std: number;
};

export type GroupSummary = {
  count: number;
  within10Count: number;
  accuracy10: number;
  meanAbsPositionMm: number;
};

export class BlindSetError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BlindSetError";
  }
}

const BAND_QUOTA: Array<"near" | "mid" | "far"> = [
  "near",
  "near",
  "near",
  "mid",
  "mid",
  "mid",
  "mid",
  "far",
  "far",
  "far",
];
const CUT_QUOTA: CutBand[] = [
  "small",
  "small",
  "medium",
  "medium",
  "medium",
  "medium",
  "thin",
  "thin",
  "thin",
  "thin",
];
const SIDE_QUOTA: Array<"left" | "right"> = [
  "left",
  "left",
  "left",
  "left",
  "left",
  "right",
  "right",
  "right",
  "right",
  "right",
];

export function drawBlindSet(
  runtime: RuntimeConfig,
  seed: number,
  maxAttemptsPerTrial = 5000,
): BlindTrialPlan[] {
  const rng = mulberry32(seed);
  const bands = shuffle(BAND_QUOTA, rng);
  const cuts = shuffle(CUT_QUOTA, rng);
  const sides = shuffle(SIDE_QUOTA, rng);
  const used = new Set<string>();
  const plans: BlindTrialPlan[] = [];

  for (let index = 0; index < 10; index += 1) {
    let drawn: BlindTrialPlan | null = null;
    for (let attempt = 0; attempt < maxAttemptsPerTrial; attempt += 1) {
      let layout;
      try {
        layout = drawBandLayout(
          runtime,
          bands[index],
          seed * 1000 + index * 97 + attempt,
          400,
        );
      } catch {
        continue;
      }
      const truth = layoutTruth(runtime, layout, bands[index]);
      if (!truth) {
        continue;
      }
      if (!cutBandContains(cuts[index], truth.cutAngleDeg)) {
        continue;
      }
      if (truth.cutSide !== sides[index]) {
        continue;
      }
      const key = layoutKey(layout);
      if (used.has(key)) {
        continue;
      }
      used.add(key);
      drawn = {
        index,
        layout: {
          id: `blind-${seed}-${index}`,
          cue: layout.cue,
          object: layout.object,
          pocketId: layout.pocketId,
          distanceBand: bands[index],
        },
        truth,
      };
      break;
    }
    if (!drawn) {
      throw new BlindSetError(
        `Unable to draw blind trial ${index + 1} for the required band, cut, and side.`,
      );
    }
    plans.push(drawn);
  }
  return plans;
}

export function scoreBlindTrial(
  runtime: RuntimeConfig,
  plan: BlindTrialPlan,
  estimate: Vec2,
  extras: {
    elapsedMs: number;
    addressEyeHeightMm: number;
    addressEye: { x: number; y: number; z: number };
    telemetry?: BlindTrialRecord["telemetry"];
    confirmLookHeadingDeg?: number;
    confirmLookPitchDeg?: number;
    viewportWidth?: number;
    viewportHeight?: number;
    markerStyle?: string;
    seenBefore?: boolean;
    drawSeed?: number | null;
  },
): BlindTrialRecord {
  const errors = aimErrors({
    estimate,
    objectCenter: plan.layout.object,
    pocketAim: plan.truth.pocketAim,
    cueCenter: plan.layout.cue,
    table: runtime.table,
  });
  if (!errors) {
    throw new BlindSetError("Unable to score a blind trial.");
  }
  return {
    ...plan,
    estimate,
    positionErrorMm: errors.positionErrorMm,
    radialErrorMm: errors.radialErrorMm,
    tangentialErrorMm: errors.tangentialErrorMm,
    directionErrorDeg: errors.directionErrorDeg,
    aimDirectionErrorDeg: errors.aimDirectionErrorDeg,
    thicknessKind: errors.thickness.kind,
    thicknessDelta:
      errors.thickness.kind === "hit" || errors.thickness.kind === "graze"
        ? errors.thickness.thicknessDelta
        : null,
    within5: errors.positionErrorMm <= 5,
    within10: errors.positionErrorMm <= 10,
    within15: errors.positionErrorMm <= 15,
    ...extras,
  };
}

export function summarizeBlindTest(records: BlindTrialRecord[]): ScoreSummary {
  const trialCount = records.length;
  const within5Count = records.filter((record) => record.within5).length;
  const within10Count = records.filter((record) => record.within10).length;
  const within15Count = records.filter((record) => record.within15).length;
  return {
    trialCount,
    within5Count,
    within10Count,
    within15Count,
    accuracy5: ratio(within5Count, trialCount),
    accuracy10: ratio(within10Count, trialCount),
    accuracy15: ratio(within15Count, trialCount),
    position: moments(records.map((record) => record.positionErrorMm)),
    radial: moments(records.map((record) => record.radialErrorMm)),
    tangential: moments(records.map((record) => record.tangentialErrorMm)),
    directionDefinedCount: records.filter((record) => record.directionErrorDeg !== null)
      .length,
    aimDirectionDefinedCount: records.filter(
      (record) => record.aimDirectionErrorDeg !== null,
    ).length,
    byBand: {
      near: groupSummary(records.filter((record) => record.layout.distanceBand === "near")),
      mid: groupSummary(records.filter((record) => record.layout.distanceBand === "mid")),
      far: groupSummary(records.filter((record) => record.layout.distanceBand === "far")),
    },
    bySide: {
      left: groupSummary(records.filter((record) => record.truth.cutSide === "left")),
      right: groupSummary(records.filter((record) => record.truth.cutSide === "right")),
    },
  };
}

export function cutBandContains(band: CutBand, cutAngleDeg: number): boolean {
  if (band === "small") {
    return cutAngleDeg >= 1 && cutAngleDeg < 15;
  }
  if (band === "medium") {
    return cutAngleDeg >= 15 && cutAngleDeg < 35;
  }
  return cutAngleDeg >= 35 && cutAngleDeg <= DRAW_CUT_CAP_DEG;
}

export function assertBlindQuotas(plans: BlindTrialPlan[]): void {
  const bands = countBy(plans.map((plan) => plan.layout.distanceBand));
  const sides = countBy(plans.map((plan) => plan.truth.cutSide));
  const cuts = {
    small: plans.filter((plan) => cutBandContains("small", plan.truth.cutAngleDeg)).length,
    medium: plans.filter((plan) => cutBandContains("medium", plan.truth.cutAngleDeg))
      .length,
    thin: plans.filter((plan) => cutBandContains("thin", plan.truth.cutAngleDeg)).length,
  };
  if (bands.near !== 3 || bands.mid !== 4 || bands.far !== 3) {
    throw new BlindSetError("Blind set distance bands are not 3/4/3.");
  }
  if (sides.left !== 5 || sides.right !== 5) {
    throw new BlindSetError("Blind set left/right cuts are not balanced.");
  }
  if (cuts.small !== 2 || cuts.medium !== 4 || cuts.thin !== 4) {
    throw new BlindSetError("Blind set cut bands are not 2/4/4.");
  }
  const keys = new Set(plans.map((plan) => layoutKey(plan.layout)));
  if (keys.size !== plans.length) {
    throw new BlindSetError("Blind set layouts are not unique.");
  }
}

function groupSummary(records: BlindTrialRecord[]): GroupSummary {
  const within10Count = records.filter((record) => record.within10).length;
  return {
    count: records.length,
    within10Count,
    accuracy10: ratio(within10Count, records.length),
    meanAbsPositionMm:
      records.length === 0
        ? 0
        : records.reduce((sum, record) => sum + Math.abs(record.positionErrorMm), 0) /
          records.length,
  };
}

function moments(values: number[]): ErrorMoments {
  if (values.length === 0) {
    return { meanAbs: 0, signedMean: 0, std: 0 };
  }
  const signedMean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const meanAbs =
    values.reduce((sum, value) => sum + Math.abs(value), 0) / values.length;
  const variance =
    values.reduce((sum, value) => sum + (value - signedMean) ** 2, 0) / values.length;
  return { meanAbs, signedMean, std: Math.sqrt(variance) };
}

function ratio(count: number, total: number): number {
  return total === 0 ? 0 : count / total;
}

function shuffle<T>(items: T[], rng: () => number): T[] {
  const next = [...items];
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = pickIndex(rng, i + 1);
    [next[i], next[j]] = [next[j], next[i]];
  }
  return next;
}

function countBy(values: Array<string | CutSide>): Record<string, number> {
  return values.reduce<Record<string, number>>((acc, value) => {
    acc[value] = (acc[value] ?? 0) + 1;
    return acc;
  }, {});
}

function layoutKey(layout: { cue: Vec2; object: Vec2; pocketId: string }): string {
  return [
    layout.pocketId,
    layout.cue.x.toFixed(1),
    layout.cue.y.toFixed(1),
    layout.object.x.toFixed(1),
    layout.object.y.toFixed(1),
  ].join(":");
}
