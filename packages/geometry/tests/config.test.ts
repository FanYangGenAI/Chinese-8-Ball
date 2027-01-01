import { describe, expect, it } from "vitest";
import {
  loadDefaultRuntimeConfig,
  loadMeasuredLocalBundle,
} from "../src/load-config.js";
import { resolveRuntimeConfig } from "../src/config.js";
import { cornerPocketGeometryLegal } from "../src/pocket-profile.js";
import { pocketAimPoint } from "../src/pockets.js";
import { resolveClothHeightMm, resolveTableConfig } from "../src/table.js";
import { expectClose } from "./helpers.js";

describe("config resolution", () => {
  it("loads unmeasured YAML defaults that can solve geometry", () => {
    const runtime = loadDefaultRuntimeConfig();
    expect(runtime.table.lengthMm).toBe(2540);
    expect(runtime.table.widthMm).toBe(1260);
    expect(runtime.table.outerLengthMm).toBe(2820);
    expect(runtime.table.outerWidthMm).toBe(1540);
    expect(runtime.table.outerHeightMm).toBe(850);
    expect(runtime.table.ballDiameterMm).toBe(57.15);
    expectClose(runtime.table.clothFromFloorMm, 814);
    expectClose(runtime.table.ballCenterFromFloorMm, 842.575);
    expect(runtime.display.fovDeg).toBe(50);
    expect(runtime.display.fovAxis).toBe("vertical");
    expect(runtime.display.calibrated).toBe(false);
    expect(runtime.pockets).toHaveLength(6);
    expect(runtime.table.heightSource).toBe("cushion-top-minus-fallback");
    expect(runtime.table.usedFallback).toBe(true);
  });

  it("falls measured-local nulls back to joy-standard", () => {
    const runtime = resolveRuntimeConfig(loadMeasuredLocalBundle());
    expect(runtime.table.lengthMm).toBe(2540);
    expect(runtime.table.widthMm).toBe(1260);
    expect(runtime.pockets).toHaveLength(6);
    expectClose(runtime.table.ballCenterFromFloorMm, 842.575);
  });

  it("recomputes cloth height from cushion top instead of freezing 814", () => {
    const cases = [
      {
        input: {
          clothFromFloorMm: null,
          cushionTopFromFloorMm: 850,
          cushionNoseMm: null,
          cushionNoseFallbackMm: 36,
        },
        cloth: 814,
        ball: 842.575,
      },
      {
        input: {
          clothFromFloorMm: null,
          cushionTopFromFloorMm: 830,
          cushionNoseMm: null,
          cushionNoseFallbackMm: 36,
        },
        cloth: 794,
        ball: 822.575,
      },
      {
        input: {
          clothFromFloorMm: null,
          cushionTopFromFloorMm: 830,
          cushionNoseMm: 35,
          cushionNoseFallbackMm: 36,
        },
        cloth: 795,
        ball: 823.575,
      },
      {
        input: {
          clothFromFloorMm: 792,
          cushionTopFromFloorMm: 830,
          cushionNoseMm: 35,
          cushionNoseFallbackMm: 36,
        },
        cloth: 792,
        ball: 820.575,
      },
    ] as const;

    for (const item of cases) {
      const height = resolveClothHeightMm(item.input);
      expectClose(height.clothFromFloorMm, item.cloth);
      expectClose(height.clothFromFloorMm + 28.575, item.ball);
    }

    const lowered = resolveTableConfig({
      units: "mm",
      playing_surface: { length: 2540, width: 1260 },
      height: {
        cushion_top_from_floor: 830,
        cloth_from_floor: null,
        cushion_nose: null,
        cushion_nose_fallback: 36,
        cloth_from_floor_fallback: 814,
      },
      balls: { diameter: 57.15 },
    });
    expectClose(lowered.clothFromFloorMm, 794);
    expectClose(lowered.ballCenterFromFloorMm, 822.575);
  });

  it("falls illegal numeric input back to defaults", () => {
    const table = resolveTableConfig({
      units: "cm",
      playing_surface: { length: -1, width: 0 },
      pockets: { mouth_width: Number.NaN, corner_aim_inset: -4 },
      balls: { diameter: 12 },
      height: { cushion_top_from_floor: 2000 },
    });
    expect(table.lengthMm).toBe(2540);
    expect(table.widthMm).toBe(1260);
    expect(table.ballDiameterMm).toBe(57.15);
    expect(table.pocketMouthWidthMm).toBe(85);
    expect(table.cornerAimInsetMm).toBe(0);
    expect(table.usedFallback).toBe(true);
  });

  it("falls illegal leather parameter combinations back to defaults", () => {
    const illegal = resolveTableConfig({
      units: "mm",
      playing_surface: { length: 2540, width: 1260 },
      pockets: {
        mouth_width: 85,
        corner: {
          leather_radius_mm: 70,
          leather_center_offset_mm: 70,
          leather_end_width_mm: 70,
        },
      },
    });
    expect(illegal.cornerLeatherRadiusMm).toBe(70);
    expect(cornerPocketGeometryLegal(illegal)).toBe(false);
    const runtime = resolveRuntimeConfig({
      table: {
        units: "mm",
        playing_surface: { length: 2540, width: 1260 },
        pockets: {
          mouth_width: 85,
          corner: {
            leather_radius_mm: 70,
            leather_center_offset_mm: 70,
            leather_end_width_mm: 70,
          },
        },
      },
    });
    expect(runtime.table.cornerLeatherRadiusMm).toBe(48);
    expect(runtime.table.cornerLeatherCenterOffsetMm).toBe(42);
    expect(runtime.table.cornerLeatherEndWidthMm).toBe(70);
    expect(runtime.table.usedFallback).toBe(true);
    expect(cornerPocketGeometryLegal(runtime.table)).toBe(true);
  });

  it("rejects leather combinations that make the throat cloth self-intersect", () => {
    const illegal = resolveTableConfig({
      units: "mm",
      playing_surface: { length: 2540, width: 1260 },
      pockets: {
        mouth_width: 85,
        corner: {
          leather_radius_mm: 80,
          leather_center_offset_mm: 75,
          leather_end_width_mm: 90,
        },
      },
    });
    expect(illegal.cornerLeatherRadiusMm).toBe(80);
    expect(cornerPocketGeometryLegal(illegal)).toBe(false);
    const runtime = resolveRuntimeConfig({
      table: {
        units: "mm",
        playing_surface: { length: 2540, width: 1260 },
        pockets: {
          mouth_width: 85,
          corner: {
            leather_radius_mm: 80,
            leather_center_offset_mm: 75,
            leather_end_width_mm: 90,
          },
        },
      },
    });
    expect(runtime.table.cornerLeatherRadiusMm).toBe(48);
    expect(runtime.table.usedFallback).toBe(true);
    expect(cornerPocketGeometryLegal(runtime.table)).toBe(true);
  });

  it("keeps custom pocket YAML values when only table width changes", () => {
    const custom = resolveRuntimeConfig({
      table: {
        units: "mm",
        playing_surface: { length: 2540, width: 1260 },
        pockets: {
          mouth_width: 85,
          net_exit_diameter_mm: 68,
          corner: {
            leather_radius_mm: 50,
            leather_center_offset_mm: 40,
            leather_end_width_mm: 74,
          },
        },
      },
    });
    const rebuilt = resolveRuntimeConfig({
      table: {
        units: "mm",
        playing_surface: { length: 2540, width: 1270 },
        pockets: {
          mouth_width: custom.table.pocketMouthWidthMm,
          net_exit_diameter_mm: custom.table.netExitDiameterMm,
          corner: {
            leather_radius_mm: custom.table.cornerLeatherRadiusMm,
            leather_center_offset_mm: custom.table.cornerLeatherCenterOffsetMm,
            leather_end_width_mm: custom.table.cornerLeatherEndWidthMm,
          },
        },
      },
    });
    expect(rebuilt.table.widthMm).toBe(1270);
    expect(rebuilt.table.cornerLeatherRadiusMm).toBe(50);
    expect(rebuilt.table.cornerLeatherCenterOffsetMm).toBe(40);
    expect(rebuilt.table.cornerLeatherEndWidthMm).toBe(74);
    expect(rebuilt.table.netExitDiameterMm).toBe(68);
  });

  it("updates pocket coordinates when table width changes", () => {
    const wide = resolveTableConfig({
      units: "mm",
      playing_surface: { length: 2540, width: 1270 },
      pockets: { mouth_width: 85, corner_aim_inset: 0, side_aim_inset: 0 },
      balls: { diameter: 57.15 },
    });
    const side = pocketAimPoint("top-side", wide);
    expectClose(side.y, 635);
    const corner = pocketAimPoint("top-right", wide);
    expect(corner.y).toBeGreaterThan(599.948);
  });

  it("keeps geometry truth unchanged when only eye height or FOV changes", () => {
    const base = loadDefaultRuntimeConfig();
    const changed = resolveRuntimeConfig({
      ...{
        table: {
          table: {
            id: "joy-standard",
            units: "mm",
            playing_surface: { length: 2540, width: 1260 },
            height: {
              cushion_top_from_floor: 850,
              cloth_from_floor: null,
              cushion_nose: null,
              cushion_nose_fallback: 36,
            },
            pockets: { mouth_width: 85, corner_aim_inset: 0, side_aim_inset: 0 },
            balls: { diameter: 57.15 },
          },
        },
      },
      player: { player: { eye_height_mm: 1700 } },
      display: { display: { fov_deg: 65, fov_axis: "vertical" } },
    });

    expect(changed.table.lengthMm).toBe(base.table.lengthMm);
    expect(changed.table.widthMm).toBe(base.table.widthMm);
    expect(changed.pockets.map((pocket) => pocket.aimPoint)).toEqual(
      base.pockets.map((pocket) => pocket.aimPoint),
    );
    expect(changed.player.eyeHeightMm).toBe(1700);
    expect(changed.display.fovDeg).toBe(65);
  });
});
