import { resolveRuntimeConfig } from "@chinese-8-ball/geometry";
import { describe, expect, it } from "vitest";
import { nudgeEstimate, nudgeStepMm } from "../src/interaction/nudge";
import { DrawLayoutError, drawBandLayout, drawRandomBandLayout } from "../src/training/draw";
import {
  DRAW_CUT_CAP_DEG,
  bandContains,
  formatOptionalDeg,
  formatPocketConclusion,
  formatThicknessConclusion,
  layoutLegality,
  layoutTruth,
} from "../src/training/layout-meta";
import { containsAnswerLeak, sceneVisibility } from "../src/training/visibility";
import { DEFAULT_LAYOUT } from "../src/training-layout";

describe("practice layout, placement, and reveal", () => {
  it("draws legal near, mid, and far layouts inside the half-open bands and cut cap", () => {
    const runtime = resolveRuntimeConfig({});
    for (const band of ["near", "mid", "far"] as const) {
      const layout = drawBandLayout(runtime, band, 17);
      const truth = layoutTruth(runtime, layout, band);
      expect(truth).not.toBeNull();
      expect(bandContains(band, truth!.cueObjectDistanceMm)).toBe(true);
      expect(truth!.cutAngleDeg).toBeLessThanOrEqual(DRAW_CUT_CAP_DEG);
      expect(layoutLegality(runtime, layout).legal).toBe(true);
    }
  });

  it("draws a new legal random layout when the seed changes", () => {
    const runtime = resolveRuntimeConfig({});
    const first = drawRandomBandLayout(runtime, 21);
    const second = drawRandomBandLayout(runtime, 22);
    expect(layoutLegality(runtime, first).legal).toBe(true);
    expect(layoutLegality(runtime, second).legal).toBe(true);
    expect(
      first.cue.x !== second.cue.x ||
        first.cue.y !== second.cue.y ||
        first.object.x !== second.object.x ||
        first.object.y !== second.object.y ||
        first.pocketId !== second.pocketId,
    ).toBe(true);
    const firstTruth = layoutTruth(runtime, first, first.distanceBand);
    const secondTruth = layoutTruth(runtime, second, second.distanceBand);
    expect(firstTruth).not.toBeNull();
    expect(secondTruth).not.toBeNull();
  });

  it("fails closed when the redraw limit is exhausted", () => {
    const runtime = resolveRuntimeConfig({});
    expect(() => drawBandLayout(runtime, "near", 3, 0)).toThrow(DrawLayoutError);
  });

  it("nudges by 1 mm and 5 mm along the address axes", () => {
    const direction = {
      x: DEFAULT_LAYOUT.object.x - DEFAULT_LAYOUT.cue.x,
      y: DEFAULT_LAYOUT.object.y - DEFAULT_LAYOUT.cue.y,
    };
    const start = { x: 10, y: 20 };
    const one = nudgeEstimate(start, "ArrowUp", direction, nudgeStepMm(false));
    const five = nudgeEstimate(start, "ArrowRight", direction, nudgeStepMm(true));
    const wasd = nudgeEstimate(start, "w", direction, nudgeStepMm(false));
    expect(Math.hypot(one.x - start.x, one.y - start.y)).toBeCloseTo(1, 6);
    expect(Math.hypot(five.x - start.x, five.y - start.y)).toBeCloseTo(5, 6);
    expect(wasd).toEqual(one);
  });

  it("hides truth and helpers until practice reveal, then shows them", () => {
    const answering = sceneVisibility("observe", true, "practice-ghost");
    expect(answering.showTrueGhost).toBe(false);
    expect(answering.showHelpers).toBe(false);
    expect(answering.showErrors).toBe(false);
    expect(answering.showEstimateGhost).toBe(true);
    expect(answering.showBlindMarker).toBe(false);

    const crossAnswering = sceneVisibility("observe", true, "blind-marker");
    expect(crossAnswering.showEstimateGhost).toBe(false);
    expect(crossAnswering.showBlindMarker).toBe(true);
    expect(crossAnswering.showTrueGhost).toBe(false);

    const revealed = sceneVisibility("reveal", true, "practice-ghost");
    expect(revealed.showTrueGhost).toBe(true);
    expect(revealed.showHelpers).toBe(true);
    expect(revealed.showErrors).toBe(true);
  });

  it("does not render an undefined direction angle as zero", () => {
    expect(formatOptionalDeg(null)).toBe("未定义");
    expect(formatOptionalDeg(0)).toBe("0.00°");
  });

  it("explains pocket results in Chinese", () => {
    expect(formatPocketConclusion("pot")).toBe("可以进球：目标球会从两帮之间进入袋口");
    expect(formatPocketConclusion("jaw")).toBe("不能进球：目标球会碰到袋口帮");
    expect(formatPocketConclusion("miss-pocket")).toBe("不能进球：目标球会偏出袋口");
  });

  it("explains thickness in Chinese", () => {
    expect(formatThicknessConclusion("hit", -0.043)).toBe("偏薄：这杆比正确瞄准更薄");
    expect(formatThicknessConclusion("hit", 0.08)).toBe("偏厚：这杆比正确瞄准更厚");
    expect(formatThicknessConclusion("hit", 0.002)).toBe("厚薄基本正确");
    expect(formatThicknessConclusion("miss", null)).toBe("未碰到目标球");
    expect(formatThicknessConclusion("graze", null)).toBe(
      "只擦到目标球边缘，没有形成有效击打",
    );
  });

  it("keeps answering HUD free of answer leaks", () => {
    expect(containsAnswerLeak("已入位，请放置估计点。")).toBe(false);
    expect(containsAnswerLeak("正确假想球 位置误差 12 mm")).toBe(true);
  });
});
