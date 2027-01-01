import type { Vec2 } from "@chinese-8-ball/geometry";

export type TrialTelemetrySnapshot = {
  startedAt: string;
  confirmedAt: string;
  firstEstimateX: number | null;
  firstEstimateY: number | null;
  firstPlacedAt: string | null;
  nudgeCount: number;
  placementCount: number;
  observeMs: number;
  addressMs: number;
  minEyeHeightMm: number;
  crouchMs: number;
  yawSpanDeg: number;
  addressCount: number;
  elapsedMs: number;
};

export class TrialTelemetry {
  readonly startedAtMs: number;
  firstEstimate: Vec2 | null = null;
  firstPlacedAtMs: number | null = null;
  nudgeCount = 0;
  placementCount = 0;
  observeMs = 0;
  addressMs = 0;
  minEyeHeightMm: number;
  crouchMs = 0;
  addressCount = 0;
  private lastTickMs: number;
  private lastAddressed = false;
  private yawMin: number;
  private yawMax: number;

  constructor(
    startedAtMs: number,
    eyeHeightMm: number,
    yawDeg: number,
  ) {
    this.startedAtMs = startedAtMs;
    this.lastTickMs = startedAtMs;
    this.minEyeHeightMm = eyeHeightMm;
    this.yawMin = yawDeg;
    this.yawMax = yawDeg;
  }

  tick(
    nowMs: number,
    addressed: boolean,
    eyeHeightMm: number,
    standingEyeHeightMm: number,
    yawDeg: number,
  ): void {
    const delta = Math.max(0, nowMs - this.lastTickMs);
    if (this.lastAddressed) {
      this.addressMs += delta;
    } else {
      this.observeMs += delta;
    }
    if (eyeHeightMm < standingEyeHeightMm) {
      this.crouchMs += delta;
    }
    this.minEyeHeightMm = Math.min(this.minEyeHeightMm, eyeHeightMm);
    this.yawMin = Math.min(this.yawMin, yawDeg);
    this.yawMax = Math.max(this.yawMax, yawDeg);
    if (addressed && !this.lastAddressed) {
      this.addressCount += 1;
    }
    this.lastAddressed = addressed;
    this.lastTickMs = nowMs;
  }

  recordPlacement(point: Vec2, nowMs: number): void {
    this.placementCount += 1;
    if (!this.firstEstimate) {
      this.firstEstimate = { ...point };
      this.firstPlacedAtMs = nowMs;
    }
  }

  recordNudge(): void {
    this.nudgeCount += 1;
  }

  snapshot(confirmedAtMs: number): TrialTelemetrySnapshot {
    return {
      startedAt: new Date(this.startedAtMs).toISOString(),
      confirmedAt: new Date(confirmedAtMs).toISOString(),
      firstEstimateX: this.firstEstimate?.x ?? null,
      firstEstimateY: this.firstEstimate?.y ?? null,
      firstPlacedAt:
        this.firstPlacedAtMs === null ? null : new Date(this.firstPlacedAtMs).toISOString(),
      nudgeCount: this.nudgeCount,
      placementCount: this.placementCount,
      observeMs: this.observeMs,
      addressMs: this.addressMs,
      minEyeHeightMm: this.minEyeHeightMm,
      crouchMs: this.crouchMs,
      yawSpanDeg: Math.max(0, this.yawMax - this.yawMin),
      addressCount: this.addressCount,
      elapsedMs: Math.max(0, confirmedAtMs - this.startedAtMs),
    };
  }
}
