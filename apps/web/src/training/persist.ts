import {
  GEOMETRY_VERSION,
  type PocketId,
  type RuntimeConfig,
  type Vec2,
} from "@chinese-8-ball/geometry";
import type { CutSide } from "../training-layout";
import type { BlindTrialRecord, ScoreSummary } from "./blind";
import type { LayoutTruth } from "./layout-meta";
import type { RecordSource } from "./local-store";
import type { TrialTelemetrySnapshot } from "./trial-telemetry";

export const TRAINING_SCHEMA_VERSION = "1.1.0";

export type PersistTrial = {
  id: string;
  sessionId: string;
  trialIndex: number;
  layoutId: string;
  distanceBand: "near" | "mid" | "far" | "custom" | "preset";
  pocketId: PocketId;
  cutSide: CutSide;
  cueX: number;
  cueY: number;
  objectX: number;
  objectY: number;
  ghostX: number;
  ghostY: number;
  estimateX: number;
  estimateY: number;
  cueObjectDistanceMm: number;
  objectPocketDistanceMm: number;
  cutAngleDeg: number;
  positionErrorMm: number;
  radialErrorMm: number;
  tangentialErrorMm: number;
  directionErrorDeg: number | null;
  aimDirectionErrorDeg: number | null;
  thicknessKind: string;
  thicknessDelta: number | null;
  withinThreshold: boolean;
  elapsedMs: number;
  addressEyeHeightMm: number;
  addressEyeX: number;
  addressEyeY: number;
  addressEyeZ: number;
  startedAt: string | null;
  confirmedAt: string | null;
  firstEstimateX: number | null;
  firstEstimateY: number | null;
  firstPlacedAt: string | null;
  nudgeCount: number | null;
  placementCount: number | null;
  observeMs: number | null;
  addressMs: number | null;
  minEyeHeightMm: number | null;
  crouchMs: number | null;
  yawSpanDeg: number | null;
  addressCount: number | null;
  confirmLookHeadingDeg: number | null;
  confirmLookPitchDeg: number | null;
  viewportWidth: number | null;
  viewportHeight: number | null;
  markerStyle: string | null;
  seenBefore: boolean | null;
  drawSeed: number | null;
};

export type PersistSession = {
  id: string;
  mode:
    | "practice"
    | "blind_test"
    | "motor_baseline"
    | "radial_training"
    | "angular_training";
  schemaVersion: string;
  geometryVersion: string;
  randomSeed: number | null;
  tableSnapshot: Record<string, number | string>;
  playerSnapshot: Record<string, number | boolean>;
  displaySnapshot: Record<string, number>;
  thresholdMm: number;
  trialCount: number;
  withinThresholdCount: number | null;
  accuracy5mm: number | null;
  accuracy10mm: number | null;
  accuracy15mm: number | null;
  source: RecordSource;
  trials: PersistTrial[];
};

export type TrialPersistExtras = {
  telemetry: TrialTelemetrySnapshot;
  confirmLookHeadingDeg: number;
  confirmLookPitchDeg: number;
  viewportWidth: number;
  viewportHeight: number;
  markerStyle: string;
  seenBefore: boolean;
  drawSeed: number | null;
};

export function snapshots(runtime: RuntimeConfig, viewport: { width: number; height: number }) {
  return {
    tableSnapshot: {
      lengthMm: runtime.table.lengthMm,
      widthMm: runtime.table.widthMm,
      ballDiameterMm: runtime.table.ballDiameterMm,
      clothFromFloorMm: runtime.table.clothFromFloorMm,
    },
    playerSnapshot: {
      eyeHeightMm: runtime.player.eyeHeightMm,
      stanceDistanceMm: runtime.player.stanceDistanceToTableEdgeMm,
    },
    displaySnapshot: {
      fovDeg: runtime.display.fovDeg,
      viewingDistanceMm: runtime.display.viewingDistanceMm,
      viewportWidth: viewport.width,
      viewportHeight: viewport.height,
      devicePixelRatio: window.devicePixelRatio,
    },
  };
}

export function blindSessionPayload(
  sessionId: string,
  seed: number,
  runtime: RuntimeConfig,
  records: BlindTrialRecord[],
  summary: ScoreSummary,
  viewport: { width: number; height: number },
  source: RecordSource,
): PersistSession {
  const trials = records.map((record, index) =>
    trialFromBlind(sessionId, index, record),
  );
  return {
    id: sessionId,
    mode: "blind_test",
    schemaVersion: TRAINING_SCHEMA_VERSION,
    geometryVersion: GEOMETRY_VERSION,
    randomSeed: seed,
    ...snapshots(runtime, viewport),
    thresholdMm: 10,
    trialCount: trials.length,
    withinThresholdCount: summary.within10Count,
    accuracy5mm: summary.accuracy5,
    accuracy10mm: summary.accuracy10,
    accuracy15mm: summary.accuracy15,
    source,
    trials,
  };
}

export function practiceSessionPayload(
  sessionId: string,
  runtime: RuntimeConfig,
  viewport: { width: number; height: number },
  source: RecordSource,
  randomSeed: number,
): PersistSession {
  return {
    id: sessionId,
    mode: "practice",
    schemaVersion: TRAINING_SCHEMA_VERSION,
    geometryVersion: GEOMETRY_VERSION,
    randomSeed,
    ...snapshots(runtime, viewport),
    thresholdMm: 10,
    trialCount: 0,
    withinThresholdCount: null,
    accuracy5mm: null,
    accuracy10mm: null,
    accuracy15mm: null,
    source,
    trials: [],
  };
}

export function ablationSessionPayload(
  sessionId: string,
  mode: "radial_training" | "angular_training",
  runtime: RuntimeConfig,
  viewport: { width: number; height: number },
  source: RecordSource,
  randomSeed: number,
): PersistSession {
  return {
    id: sessionId,
    mode,
    schemaVersion: TRAINING_SCHEMA_VERSION,
    geometryVersion: GEOMETRY_VERSION,
    randomSeed,
    ...snapshots(runtime, viewport),
    thresholdMm: 10,
    trialCount: 0,
    withinThresholdCount: null,
    accuracy5mm: null,
    accuracy10mm: null,
    accuracy15mm: null,
    source,
    trials: [],
  };
}

export function motorBaselineSessionPayload(
  sessionId: string,
  runtime: RuntimeConfig,
  records: PersistTrial[],
  viewport: { width: number; height: number },
  source: RecordSource,
): PersistSession {
  return {
    id: sessionId,
    mode: "motor_baseline",
    schemaVersion: TRAINING_SCHEMA_VERSION,
    geometryVersion: GEOMETRY_VERSION,
    randomSeed: null,
    ...snapshots(runtime, viewport),
    thresholdMm: 10,
    trialCount: records.length,
    withinThresholdCount: null,
    accuracy5mm: null,
    accuracy10mm: null,
    accuracy15mm: null,
    source,
    trials: records,
  };
}

export function practiceTrialPayload(input: {
  sessionId: string;
  trialIndex: number;
  layoutId: string;
  distanceBand: PersistTrial["distanceBand"];
  pocketId: PocketId;
  cue: Vec2;
  object: Vec2;
  estimate: Vec2;
  truth: LayoutTruth;
  errors: {
    positionErrorMm: number;
    radialErrorMm: number;
    tangentialErrorMm: number;
    directionErrorDeg: number | null;
    aimDirectionErrorDeg: number | null;
    thicknessKind: string;
    thicknessDelta: number | null;
  };
  elapsedMs: number;
  addressEye: { x: number; y: number; z: number };
  extras: TrialPersistExtras;
}): PersistTrial {
  return {
    id: crypto.randomUUID(),
    sessionId: input.sessionId,
    trialIndex: input.trialIndex,
    layoutId: input.layoutId,
    distanceBand: input.distanceBand,
    pocketId: input.pocketId,
    cutSide: input.truth.cutSide,
    cueX: input.cue.x,
    cueY: input.cue.y,
    objectX: input.object.x,
    objectY: input.object.y,
    ghostX: input.truth.ghost.x,
    ghostY: input.truth.ghost.y,
    estimateX: input.estimate.x,
    estimateY: input.estimate.y,
    cueObjectDistanceMm: input.truth.cueObjectDistanceMm,
    objectPocketDistanceMm: input.truth.objectPocketDistanceMm,
    cutAngleDeg: input.truth.cutAngleDeg,
    positionErrorMm: input.errors.positionErrorMm,
    radialErrorMm: input.errors.radialErrorMm,
    tangentialErrorMm: input.errors.tangentialErrorMm,
    directionErrorDeg: input.errors.directionErrorDeg,
    aimDirectionErrorDeg: input.errors.aimDirectionErrorDeg,
    thicknessKind: input.errors.thicknessKind,
    thicknessDelta: input.errors.thicknessDelta,
    withinThreshold: input.errors.positionErrorMm <= 10,
    elapsedMs: input.elapsedMs,
    addressEyeHeightMm: input.addressEye.z,
    addressEyeX: input.addressEye.x,
    addressEyeY: input.addressEye.y,
    addressEyeZ: input.addressEye.z,
    ...telemetryFields(input.extras),
  };
}

function trialFromBlind(
  sessionId: string,
  index: number,
  record: BlindTrialRecord,
): PersistTrial {
  const extras = record.telemetry
    ? {
        telemetry: record.telemetry,
        confirmLookHeadingDeg: record.confirmLookHeadingDeg ?? 0,
        confirmLookPitchDeg: record.confirmLookPitchDeg ?? 0,
        viewportWidth: record.viewportWidth ?? 0,
        viewportHeight: record.viewportHeight ?? 0,
        markerStyle: record.markerStyle ?? "blind-marker",
        seenBefore: record.seenBefore ?? false,
        drawSeed: record.drawSeed ?? null,
      }
    : null;
  return {
    id: crypto.randomUUID(),
    sessionId,
    trialIndex: index,
    layoutId: record.layout.id,
    distanceBand: record.layout.distanceBand,
    pocketId: record.layout.pocketId,
    cutSide: record.truth.cutSide,
    cueX: record.layout.cue.x,
    cueY: record.layout.cue.y,
    objectX: record.layout.object.x,
    objectY: record.layout.object.y,
    ghostX: record.truth.ghost.x,
    ghostY: record.truth.ghost.y,
    estimateX: record.estimate.x,
    estimateY: record.estimate.y,
    cueObjectDistanceMm: record.truth.cueObjectDistanceMm,
    objectPocketDistanceMm: record.truth.objectPocketDistanceMm,
    cutAngleDeg: record.truth.cutAngleDeg,
    positionErrorMm: record.positionErrorMm,
    radialErrorMm: record.radialErrorMm,
    tangentialErrorMm: record.tangentialErrorMm,
    directionErrorDeg: record.directionErrorDeg,
    aimDirectionErrorDeg: record.aimDirectionErrorDeg,
    thicknessKind: record.thicknessKind,
    thicknessDelta: record.thicknessDelta,
    withinThreshold: record.within10,
    elapsedMs: record.elapsedMs,
    addressEyeHeightMm: record.addressEyeHeightMm,
    addressEyeX: record.addressEye.x,
    addressEyeY: record.addressEye.y,
    addressEyeZ: record.addressEye.z,
    ...(extras ? telemetryFields(extras) : emptyTelemetryFields()),
  };
}

function telemetryFields(extras: TrialPersistExtras): Pick<
  PersistTrial,
  | "startedAt"
  | "confirmedAt"
  | "firstEstimateX"
  | "firstEstimateY"
  | "firstPlacedAt"
  | "nudgeCount"
  | "placementCount"
  | "observeMs"
  | "addressMs"
  | "minEyeHeightMm"
  | "crouchMs"
  | "yawSpanDeg"
  | "addressCount"
  | "confirmLookHeadingDeg"
  | "confirmLookPitchDeg"
  | "viewportWidth"
  | "viewportHeight"
  | "markerStyle"
  | "seenBefore"
  | "drawSeed"
> {
  return {
    startedAt: extras.telemetry.startedAt,
    confirmedAt: extras.telemetry.confirmedAt,
    firstEstimateX: extras.telemetry.firstEstimateX,
    firstEstimateY: extras.telemetry.firstEstimateY,
    firstPlacedAt: extras.telemetry.firstPlacedAt,
    nudgeCount: extras.telemetry.nudgeCount,
    placementCount: extras.telemetry.placementCount,
    observeMs: extras.telemetry.observeMs,
    addressMs: extras.telemetry.addressMs,
    minEyeHeightMm: extras.telemetry.minEyeHeightMm,
    crouchMs: extras.telemetry.crouchMs,
    yawSpanDeg: extras.telemetry.yawSpanDeg,
    addressCount: extras.telemetry.addressCount,
    confirmLookHeadingDeg: extras.confirmLookHeadingDeg,
    confirmLookPitchDeg: extras.confirmLookPitchDeg,
    viewportWidth: extras.viewportWidth,
    viewportHeight: extras.viewportHeight,
    markerStyle: extras.markerStyle,
    seenBefore: extras.seenBefore,
    drawSeed: extras.drawSeed,
  };
}

function emptyTelemetryFields(): ReturnType<typeof telemetryFields> {
  return {
    startedAt: null,
    confirmedAt: null,
    firstEstimateX: null,
    firstEstimateY: null,
    firstPlacedAt: null,
    nudgeCount: null,
    placementCount: null,
    observeMs: null,
    addressMs: null,
    minEyeHeightMm: null,
    crouchMs: null,
    yawSpanDeg: null,
    addressCount: null,
    confirmLookHeadingDeg: null,
    confirmLookPitchDeg: null,
    viewportWidth: null,
    viewportHeight: null,
    markerStyle: null,
    seenBefore: null,
    drawSeed: null,
  };
}

export async function postSession(payload: PersistSession): Promise<PersistSession> {
  const response = await fetch("/api/training-sessions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(`persist failed: ${response.status}`);
  }
  return (await response.json()) as PersistSession;
}

export async function postPracticeTrial(
  sessionId: string,
  trial: PersistTrial,
): Promise<PersistSession> {
  const response = await fetch(`/api/training-sessions/${sessionId}/trials`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(trial),
  });
  if (!response.ok) {
    throw new Error(`practice persist failed: ${response.status}`);
  }
  return (await response.json()) as PersistSession;
}
