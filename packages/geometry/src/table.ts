import {
  BALL_DIAMETER_MM,
  DEFAULT_CUSHION_NOSE_FALLBACK_MM,
  DEFAULT_CUSHION_TOP_MM,
  DEFAULT_POCKET_MOUTH_MM,
  TABLE_LENGTH_MM,
  TABLE_WIDTH_MM,
} from "./constants.js";
import { isFiniteNumber } from "./vec.js";

export type HeightSource =
  | "measured-cloth"
  | "cushion-top-minus-nose"
  | "cushion-top-minus-fallback"
  | "default-fallback";

export type TableConfig = {
  id: string;
  units: "mm";
  lengthMm: number;
  widthMm: number;
  halfLengthMm: number;
  halfWidthMm: number;
  ballDiameterMm: number;
  ballRadiusMm: number;
  pocketMouthWidthMm: number;
  cornerAimInsetMm: number;
  sideAimInsetMm: number;
  cushionTopFromFloorMm: number;
  clothFromFloorMm: number;
  ballCenterFromFloorMm: number;
  cushionNoseMm: number | null;
  cushionNoseFallbackMm: number;
  heightSource: HeightSource;
  measured: boolean;
  usedFallback: boolean;
};

export type TableConfigInput = {
  id?: unknown;
  units?: unknown;
  playing_surface?: {
    length?: unknown;
    width?: unknown;
  };
  height?: {
    cushion_top_from_floor?: unknown;
    cloth_from_floor?: unknown;
    cushion_nose?: unknown;
    cushion_nose_fallback?: unknown;
    cloth_from_floor_fallback?: unknown;
    measured?: unknown;
  };
  pockets?: {
    mouth_width?: unknown;
    corner_aim_inset?: unknown;
    side_aim_inset?: unknown;
    measured?: unknown;
  };
  balls?: {
    diameter?: unknown;
  };
  measurement?: {
    status?: unknown;
  };
};

const DEFAULT_CLOTH_HEIGHT_MM =
  DEFAULT_CUSHION_TOP_MM - DEFAULT_CUSHION_NOSE_FALLBACK_MM;

function positiveNumber(
  value: unknown,
  fallback: number,
  min: number,
  max: number,
): { value: number; fallbackUsed: boolean } {
  if (!isFiniteNumber(value) || value < min || value > max) {
    return { value: fallback, fallbackUsed: true };
  }
  return { value, fallbackUsed: false };
}

function optionalPositiveNumber(
  value: unknown,
  min: number,
  max: number,
): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (!isFiniteNumber(value) || value < min || value > max) {
    return null;
  }
  return value;
}

function nonNegativeNumber(
  value: unknown,
  fallback: number,
  max: number,
): { value: number; fallbackUsed: boolean } {
  if (value === null || value === undefined) {
    return { value: fallback, fallbackUsed: false };
  }
  if (!isFiniteNumber(value) || value < 0 || value > max) {
    return { value: fallback, fallbackUsed: true };
  }
  return { value, fallbackUsed: false };
}

/**
 * Resolve cloth height from the design-doc priority list.
 * A recorded 814 mm fallback is only used when cushion-top height is missing.
 */
export function resolveClothHeightMm(input: {
  clothFromFloorMm: number | null;
  cushionTopFromFloorMm: number | null;
  cushionNoseMm: number | null;
  cushionNoseFallbackMm: number;
}): { clothFromFloorMm: number; source: HeightSource } {
  if (input.clothFromFloorMm !== null) {
    return {
      clothFromFloorMm: input.clothFromFloorMm,
      source: "measured-cloth",
    };
  }
  if (input.cushionTopFromFloorMm !== null && input.cushionNoseMm !== null) {
    return {
      clothFromFloorMm: input.cushionTopFromFloorMm - input.cushionNoseMm,
      source: "cushion-top-minus-nose",
    };
  }
  if (input.cushionTopFromFloorMm !== null) {
    return {
      clothFromFloorMm:
        input.cushionTopFromFloorMm - input.cushionNoseFallbackMm,
      source: "cushion-top-minus-fallback",
    };
  }
  return {
    clothFromFloorMm: DEFAULT_CLOTH_HEIGHT_MM,
    source: "default-fallback",
  };
}

export function resolveTableConfig(input: TableConfigInput = {}): TableConfig {
  const unitsFallback = input.units !== undefined && input.units !== "mm";
  const length = positiveNumber(
    input.playing_surface?.length,
    TABLE_LENGTH_MM,
    1800,
    3200,
  );
  const width = positiveNumber(
    input.playing_surface?.width,
    TABLE_WIDTH_MM,
    900,
    1800,
  );
  const diameter = positiveNumber(
    input.balls?.diameter,
    BALL_DIAMETER_MM,
    50,
    65,
  );
  const mouth = positiveNumber(
    input.pockets?.mouth_width,
    DEFAULT_POCKET_MOUTH_MM,
    60,
    120,
  );
  const cornerInset = nonNegativeNumber(input.pockets?.corner_aim_inset, 0, 40);
  const sideInset = nonNegativeNumber(input.pockets?.side_aim_inset, 0, 40);
  const noseFallback = positiveNumber(
    input.height?.cushion_nose_fallback,
    DEFAULT_CUSHION_NOSE_FALLBACK_MM,
    20,
    60,
  );
  const cushionTop = optionalPositiveNumber(
    input.height?.cushion_top_from_floor,
    700,
    1000,
  );
  const clothMeasured = optionalPositiveNumber(
    input.height?.cloth_from_floor,
    650,
    980,
  );
  const cushionNose = optionalPositiveNumber(input.height?.cushion_nose, 20, 60);

  const missingTopUsesDefault =
    cushionTop === null &&
    clothMeasured === null &&
    cushionNose === null;
  const height = resolveClothHeightMm({
    clothFromFloorMm: clothMeasured,
    cushionTopFromFloorMm: missingTopUsesDefault
      ? DEFAULT_CUSHION_TOP_MM
      : cushionTop,
    cushionNoseMm: cushionNose,
    cushionNoseFallbackMm: noseFallback.value,
  });

  const ballRadiusMm = diameter.value / 2;
  const usedFallback =
    unitsFallback ||
    length.fallbackUsed ||
    width.fallbackUsed ||
    diameter.fallbackUsed ||
    mouth.fallbackUsed ||
    cornerInset.fallbackUsed ||
    sideInset.fallbackUsed ||
    noseFallback.fallbackUsed ||
    height.source !== "measured-cloth";

  return {
    id: typeof input.id === "string" && input.id.length > 0 ? input.id : "joy-standard",
    units: "mm",
    lengthMm: length.value,
    widthMm: width.value,
    halfLengthMm: length.value / 2,
    halfWidthMm: width.value / 2,
    ballDiameterMm: diameter.value,
    ballRadiusMm,
    pocketMouthWidthMm: mouth.value,
    cornerAimInsetMm: cornerInset.value,
    sideAimInsetMm: sideInset.value,
    cushionTopFromFloorMm: cushionTop ?? DEFAULT_CUSHION_TOP_MM,
    clothFromFloorMm: height.clothFromFloorMm,
    ballCenterFromFloorMm: height.clothFromFloorMm + ballRadiusMm,
    cushionNoseMm: cushionNose,
    cushionNoseFallbackMm: noseFallback.value,
    heightSource: height.source,
    measured: input.height?.measured === true || input.measurement?.status === "measured",
    usedFallback,
  };
}

export const DEFAULT_TABLE = resolveTableConfig({
  id: "joy-standard",
  units: "mm",
  playing_surface: { length: TABLE_LENGTH_MM, width: TABLE_WIDTH_MM },
  height: {
    cushion_top_from_floor: DEFAULT_CUSHION_TOP_MM,
    cloth_from_floor: null,
    cushion_nose: null,
    cushion_nose_fallback: DEFAULT_CUSHION_NOSE_FALLBACK_MM,
    measured: false,
  },
  pockets: {
    mouth_width: DEFAULT_POCKET_MOUTH_MM,
    corner_aim_inset: 0,
    side_aim_inset: 0,
    measured: false,
  },
  balls: { diameter: BALL_DIAMETER_MM },
  measurement: { status: "default" },
});
