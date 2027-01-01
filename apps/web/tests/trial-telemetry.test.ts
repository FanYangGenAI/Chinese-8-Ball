import { describe, expect, it } from "vitest";
import { TrialTelemetry } from "../src/training/trial-telemetry";
import { layoutSeenKey, trainingSource } from "../src/training/local-store";

describe("trial telemetry and source helpers", () => {
  it("records first placement, nudges, and observe versus address time", () => {
    const telemetry = new TrialTelemetry(1000, 1582, 10);
    telemetry.tick(1400, false, 1582, 1582, 10);
    telemetry.tick(1800, true, 1400, 1582, 40);
    telemetry.tick(2200, true, 1400, 1582, 40);
    telemetry.recordPlacement({ x: 12, y: 8 }, 1850);
    telemetry.recordNudge();
    telemetry.recordPlacement({ x: 13, y: 8 }, 1900);
    const snapshot = telemetry.snapshot(2200);
    expect(snapshot.firstEstimateX).toBe(12);
    expect(snapshot.firstEstimateY).toBe(8);
    expect(snapshot.placementCount).toBe(2);
    expect(snapshot.nudgeCount).toBe(1);
    expect(snapshot.observeMs).toBe(800);
    expect(snapshot.addressMs).toBe(400);
    expect(snapshot.minEyeHeightMm).toBe(1400);
    expect(snapshot.crouchMs).toBe(800);
    expect(snapshot.addressCount).toBe(1);
    expect(snapshot.yawSpanDeg).toBe(30);
    expect(snapshot.elapsedMs).toBe(1200);
  });

  it("marks automation from the query flag or webdriver", () => {
    expect(trainingSource("?source=automation", false)).toBe("automation");
    expect(trainingSource("", true)).toBe("automation");
    expect(trainingSource("", false)).toBe("user");
    expect(layoutSeenKey("top-right", { x: 1.23, y: 4.56 }, { x: 7.89, y: 0 })).toBe(
      "top-right:1.2:4.6:7.9:0.0",
    );
  });
});
