import {
  checkLayoutLegality,
  cutAngleDeg,
  shotGeometry,
  type LayoutIssue,
  type PocketId,
  type RuntimeConfig,
  type Vec2,
} from "@chinese-8-ball/geometry";
import { measuredCutSide, type CutSide } from "../training-layout";

export type DistanceBand = "near" | "mid" | "far" | "custom" | "preset";

export type LayoutTruth = {
  pocketAim: Vec2;
  ghost: Vec2;
  pottingDirection: Vec2;
  cutAngleDeg: number;
  cutSide: CutSide;
  cueObjectDistanceMm: number;
  objectPocketDistanceMm: number;
  distanceBand: DistanceBand;
};

export const DRAW_CUT_CAP_DEG = 60;
export const NEAR_BAND_MM = { min: 300, max: 700 } as const;
export const MID_BAND_MM = { min: 700, max: 1300 } as const;
export const FAR_BAND_MIN_MM = 1300;

export function cueObjectDistanceMm(cue: Vec2, object: Vec2): number {
  return Math.hypot(object.x - cue.x, object.y - cue.y);
}

export function distanceBandFor(distanceMm: number): DistanceBand {
  if (distanceMm >= NEAR_BAND_MM.min && distanceMm < NEAR_BAND_MM.max) {
    return "near";
  }
  if (distanceMm >= MID_BAND_MM.min && distanceMm < MID_BAND_MM.max) {
    return "mid";
  }
  if (distanceMm >= FAR_BAND_MIN_MM) {
    return "far";
  }
  return "custom";
}

export function bandContains(
  band: "near" | "mid" | "far",
  distanceMm: number,
): boolean {
  if (band === "near") {
    return distanceMm >= NEAR_BAND_MM.min && distanceMm < NEAR_BAND_MM.max;
  }
  if (band === "mid") {
    return distanceMm >= MID_BAND_MM.min && distanceMm < MID_BAND_MM.max;
  }
  return distanceMm >= FAR_BAND_MIN_MM;
}

export function layoutTruth(
  runtime: RuntimeConfig,
  layout: { cue: Vec2; object: Vec2; pocketId: PocketId },
  source: DistanceBand,
): LayoutTruth | null {
  const pocketAim =
    runtime.pockets.find((pocket) => pocket.id === layout.pocketId)?.aimPoint ??
    layout.object;
  const shot = shotGeometry(layout.object, pocketAim, runtime.table);
  if (!shot) {
    return null;
  }
  const cut = cutAngleDeg(layout.cue, shot.ghostCenter, shot.pottingDirection);
  if (cut === null) {
    return null;
  }
  const cueObject = cueObjectDistanceMm(layout.cue, layout.object);
  return {
    pocketAim,
    ghost: shot.ghostCenter,
    pottingDirection: shot.pottingDirection,
    cutAngleDeg: cut,
    cutSide: measuredCutSide(layout.cue, shot.ghostCenter, shot.pottingDirection),
    cueObjectDistanceMm: cueObject,
    objectPocketDistanceMm: Math.hypot(
      pocketAim.x - layout.object.x,
      pocketAim.y - layout.object.y,
    ),
    distanceBand: source === "preset" || source === "custom" ? source : distanceBandFor(cueObject),
  };
}

export function layoutLegality(
  runtime: RuntimeConfig,
  layout: { cue: Vec2; object: Vec2; pocketId: PocketId },
) {
  return checkLayoutLegality({
    cueCenter: layout.cue,
    objectCenter: layout.object,
    pocketId: layout.pocketId,
    table: runtime.table,
  });
}

export function layoutIssueLabel(issue: LayoutIssue): string {
  switch (issue) {
    case "degenerate-pocket-line":
      return "目标球与袋口无法形成进球线";
    case "balls-overlap":
      return "母球和目标球重叠";
    case "cue-off-table":
      return "母球不在有效台面内";
    case "object-off-table":
      return "目标球不在有效台面内";
    case "ghost-off-table":
      return "正确假想球会出台或陷入库边";
    case "cue-path-blocked":
      return "母球到假想球的路径被挡住";
    case "first-contact-not-object":
      return "无法形成对目标球的首次接触";
    case "no-normal-impulse":
      return "切角过大，无法形成法向传速";
    case "object-path-blocked":
      return "目标球到袋口的路径被袋角阻挡";
  }
}

export function formatOptionalDeg(value: number | null): string {
  return value === null ? "未定义" : `${value.toFixed(2)}°`;
}

export function formatThicknessConclusion(
  kind: string,
  thicknessDelta: number | null,
): string {
  if (kind === "miss") {
    return "未碰到目标球";
  }
  if (kind === "graze") {
    return "只擦到目标球边缘，没有形成有效击打";
  }
  if (kind !== "hit") {
    return "无法判断厚薄";
  }
  if (thicknessDelta === null) {
    return "碰到了目标球，但无法比较厚薄";
  }
  if (Math.abs(thicknessDelta) < 0.01) {
    return "厚薄基本正确";
  }
  return thicknessDelta > 0 ? "偏厚：这杆比正确瞄准更厚" : "偏薄：这杆比正确瞄准更薄";
}

export function formatPocketConclusion(
  kind: "pot" | "jaw" | "miss-pocket" | "miss-ball" | "graze" | "no-window",
): string {
  switch (kind) {
    case "pot":
      return "可以进球：目标球会从两帮之间进入袋口";
    case "jaw":
      return "不能进球：目标球会碰到袋口帮";
    case "miss-pocket":
      return "不能进球：目标球会偏出袋口";
    case "miss-ball":
      return "不能进球：没有碰到目标球";
    case "graze":
      return "不能进球：只擦到目标球，没有形成有效击打";
    case "no-window":
      return "无法判断入球：当前球位形不成袋口区间";
  }
}

export function pocketLabel(pocketId: PocketId): string {
  switch (pocketId) {
    case "top-right":
      return "右上角袋";
    case "top-left":
      return "左上角袋";
    case "bottom-right":
      return "右下角袋";
    case "bottom-left":
      return "左下角袋";
    case "top-side":
      return "上中袋";
    case "bottom-side":
      return "下中袋";
  }
}
