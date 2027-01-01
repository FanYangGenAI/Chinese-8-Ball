import { resolveRuntimeConfig } from "@chinese-8-ball/geometry";
import { describe, expect, it } from "vitest";
import {
  assertBlindQuotas,
  drawBlindSet,
  scoreBlindTrial,
  summarizeBlindTest,
} from "../src/training/blind";
import { containsAnswerLeak, sceneVisibility } from "../src/training/visibility";

describe("ten-trial blind test", () => {
  it("draws ten unique layouts with the required quotas", () => {
    const runtime = resolveRuntimeConfig({});
    const plans = drawBlindSet(runtime, 2027);
    expect(plans).toHaveLength(10);
    assertBlindQuotas(plans);
  });

  it("keeps trials 1-9 free of answer leaks after each confirm", () => {
    const runtime = resolveRuntimeConfig({});
    const plans = drawBlindSet(runtime, 99);
    const records = [];
    for (let index = 0; index < 9; index += 1) {
      const plan = plans[index];
      const record = scoreBlindTrial(runtime, plan, plan.truth.ghost, {
        elapsedMs: 1000,
        addressEyeHeightMm: 1582,
        addressEye: { x: 0, y: 0, z: 1582 },
      });
      records.push(record);
      const answering = sceneVisibility("observe", true, "blind-marker");
      expect(answering.showTrueGhost).toBe(false);
      expect(answering.showHelpers).toBe(false);
      expect(answering.showErrors).toBe(false);
      expect(answering.showEstimateGhost).toBe(false);
      expect(answering.showBlindMarker).toBe(true);
      const ghostAnswering = sceneVisibility("observe", true, "practice-ghost");
      expect(ghostAnswering.showTrueGhost).toBe(false);
      expect(ghostAnswering.showHelpers).toBe(false);
      expect(ghostAnswering.showErrors).toBe(false);
      expect(ghostAnswering.showEstimateGhost).toBe(true);
      expect(ghostAnswering.showBlindMarker).toBe(false);
      const hud = `第 ${index + 1} / 10 题。全部完成前不显示答案。目标袋口：右上角袋。`;
      expect(containsAnswerLeak(hud)).toBe(false);
      expect(hud).not.toMatch(/正确假想球|位置误差|达标率|辅助线/);
    }
    expect(records).toHaveLength(9);
  });

  it("matches summary pass rates to per-trial records after ten confirms", () => {
    const runtime = resolveRuntimeConfig({});
    const plans = drawBlindSet(runtime, 7);
    const records = plans.map((plan, index) =>
      scoreBlindTrial(
        runtime,
        plan,
        {
          x: plan.truth.ghost.x + (index % 3) * 4,
          y: plan.truth.ghost.y,
        },
        {
          elapsedMs: 800,
          addressEyeHeightMm: 1400,
          addressEye: { x: 1, y: 2, z: 1400 },
        },
      ),
    );
    const summary = summarizeBlindTest(records);
    expect(summary.trialCount).toBe(10);
    expect(summary.within10Count).toBe(records.filter((record) => record.within10).length);
    expect(summary.accuracy10).toBeCloseTo(summary.within10Count / 10, 8);
    const revealed = sceneVisibility("blind-summary", true, "blind-marker");
    expect(revealed.showErrors).toBe(true);
    expect(revealed.showHelpers).toBe(true);
  });
});
