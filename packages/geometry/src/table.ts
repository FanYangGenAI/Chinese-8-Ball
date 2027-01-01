import {
  BALL_DIAMETER_MM,
  DEFAULT_BALL_FRICTION,
  DEFAULT_BALL_RESTITUTION,
  DEFAULT_CUSHION_NOSE_FALLBACK_MM,
  DEFAULT_CUSHION_TOP_MM,
  DEFAULT_CORNER_LEATHER_CENTER_OFFSET_MM,
  DEFAULT_CORNER_LEATHER_END_WIDTH_MM,
  DEFAULT_CORNER_LEATHER_RADIUS_MM,
  DEFAULT_NET_EXIT_DIAMETER_MM,
  DEFAULT_CORNER_SLATE_CUT_DEPTH_MM,
  DEFAULT_CORNER_SLATE_CUT_RADIUS_MM,
  DEFAULT_JAW_RADIUS_MM,
  DEFAULT_POCKET_MOUTH_MM,
  DEFAULT_SIDE_SLATE_CUT_DEPTH_MM,
  DEFAULT_SIDE_SLATE_CUT_RADIUS_MM,
  TABLE_LENGTH_MM,
  TABLE_OUTER_HEIGHT_MM,
  TABLE_OUTER_LENGTH_MM,
  TABLE_OUTER_WIDTH_MM,
  TABLE_WIDTH_MM,
  THROW_MODEL_VERSION,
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
  outerLengthMm: number;
  outerWidthMm: number;
  outerHeightMm: number;
  ballDiameterMm: number;
  ballRadiusMm: number;
  pocketMouthWidthMm: number;
  cornerMouthWidthMm: number;
  sideMouthWidthMm: number;
  cornerAimInsetMm: number;
  sideAimInsetMm: number;
  jawStyle: "rounded" | "point";
  jawRadiusMm: number;
  cornerJawRadiusMm: number;
  sideJawRadiusMm: number;
  jawCurveSource: "estimated" | "measured";
  cornerSlateCutRadiusMm: number;
  sideSlateCutRadiusMm: number;
  cornerSlateCutDepthMm: number;
  sideSlateCutDepthMm: number;
  cornerLeatherRadiusMm: number;
  cornerLeatherCenterOffsetMm: number;
  cornerLeatherEndWidthMm: number;
  netExitDiameterMm: number;
  slateCutSource: "estimated" | "measured";
  ballFriction: number;
  ballRestitution: number;
  throwModel: string;
  physicsMeasured: boolean;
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
  outer?: {
    length?: unknown;
    width?: unknown;
    height?: unknown;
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
    jaw_style?: unknown;
    jaw_radius_mm?: unknown;
    measured?: unknown;
    corner?: {
      mouth_width?: unknown;
      aim_inset?: unknown;
      jaw_style?: unknown;
      jaw_radius_mm?: unknown;
      slate_cut_radius_mm?: unknown;
      slate_cut_depth_mm?: unknown;
      leather_radius_mm?: unknown;
      leather_center_offset_mm?: unknown;
      leather_end_width_mm?: unknown;
    };
    net_exit_diameter_mm?: unknown;
    side?: {
      mouth_width?: unknown;
      aim_inset?: unknown;
      jaw_style?: unknown;
      jaw_radius_mm?: unknown;
      slate_cut_radius_mm?: unknown;
      slate_cut_depth_mm?: unknown;
    };
  };
  balls?: {
    diameter?: unknown;
  };
  physics?: {
    model?: unknown;
    ball_friction?: unknown;
    ball_restitution?: unknown;
    default_stroke?: unknown;
    default_speed?: unknown;
    measured?: unknown;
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
  const source = unitsFallback ? {} : input;
  const length = positiveNumber(
    source.playing_surface?.length,
    TABLE_LENGTH_MM,
    1800,
    3200,
  );
  const width = positiveNumber(
    source.playing_surface?.width,
    TABLE_WIDTH_MM,
    900,
    1800,
  );
  const outerLength = positiveNumber(
    source.outer?.length,
    TABLE_OUTER_LENGTH_MM,
    length.value + 80,
    3600,
  );
  const outerWidth = positiveNumber(
    source.outer?.width,
    TABLE_OUTER_WIDTH_MM,
    width.value + 80,
    2200,
  );
  const outerHeight = positiveNumber(
    source.outer?.height,
    TABLE_OUTER_HEIGHT_MM,
    700,
    1000,
  );
  const diameter = positiveNumber(
    source.balls?.diameter,
    BALL_DIAMETER_MM,
    50,
    65,
  );
  const mouth = positiveNumber(
    source.pockets?.mouth_width,
    DEFAULT_POCKET_MOUTH_MM,
    60,
    120,
  );
  const cornerMouth = positiveNumber(
    source.pockets?.corner?.mouth_width ?? source.pockets?.mouth_width,
    mouth.value,
    60,
    120,
  );
  const sideMouth = positiveNumber(
    source.pockets?.side?.mouth_width ?? source.pockets?.mouth_width,
    mouth.value,
    60,
    120,
  );
  const cornerInset = nonNegativeNumber(
    source.pockets?.corner?.aim_inset ?? source.pockets?.corner_aim_inset,
    0,
    40,
  );
  const sideInset = nonNegativeNumber(
    source.pockets?.side?.aim_inset ?? source.pockets?.side_aim_inset,
    0,
    40,
  );
  const jawStyle =
    source.pockets?.corner?.jaw_style === "point" ||
    source.pockets?.side?.jaw_style === "point" ||
    source.pockets?.jaw_style === "point"
      ? "point"
      : "rounded";
  const jawRadius = nonNegativeNumber(
    source.pockets?.jaw_radius_mm,
    jawStyle === "point" ? 0 : DEFAULT_JAW_RADIUS_MM,
    40,
  );
  const cornerJaw = nonNegativeNumber(
    source.pockets?.corner?.jaw_radius_mm ?? source.pockets?.jaw_radius_mm,
    jawStyle === "point" ? 0 : jawRadius.value,
    40,
  );
  const sideJaw = nonNegativeNumber(
    source.pockets?.side?.jaw_radius_mm ?? source.pockets?.jaw_radius_mm,
    jawStyle === "point" ? 0 : jawRadius.value,
    40,
  );
  const cornerSlateRadius = positiveNumber(
    source.pockets?.corner?.slate_cut_radius_mm,
    DEFAULT_CORNER_SLATE_CUT_RADIUS_MM,
    30,
    80,
  );
  const sideSlateRadius = positiveNumber(
    source.pockets?.side?.slate_cut_radius_mm,
    DEFAULT_SIDE_SLATE_CUT_RADIUS_MM,
    30,
    80,
  );
  const cornerSlateDepth = positiveNumber(
    source.pockets?.corner?.slate_cut_depth_mm,
    DEFAULT_CORNER_SLATE_CUT_DEPTH_MM,
    20,
    80,
  );
  const sideSlateDepth = positiveNumber(
    source.pockets?.side?.slate_cut_depth_mm,
    DEFAULT_SIDE_SLATE_CUT_DEPTH_MM,
    20,
    80,
  );
  const cornerLeatherRadius = positiveNumber(
    source.pockets?.corner?.leather_radius_mm,
    DEFAULT_CORNER_LEATHER_RADIUS_MM,
    30,
    80,
  );
  const cornerLeatherOffset = positiveNumber(
    source.pockets?.corner?.leather_center_offset_mm,
    DEFAULT_CORNER_LEATHER_CENTER_OFFSET_MM,
    10,
    80,
  );
  const cornerLeatherEndWidth = positiveNumber(
    source.pockets?.corner?.leather_end_width_mm,
    DEFAULT_CORNER_LEATHER_END_WIDTH_MM,
    40,
    120,
  );
  const netExitDiameter = positiveNumber(
    source.pockets?.net_exit_diameter_mm,
    DEFAULT_NET_EXIT_DIAMETER_MM,
    58,
    90,
  );
  const friction = positiveNumber(
    source.physics?.ball_friction,
    DEFAULT_BALL_FRICTION,
    0.01,
    0.2,
  );
  const restitution = positiveNumber(
    source.physics?.ball_restitution,
    DEFAULT_BALL_RESTITUTION,
    0.5,
    1,
  );
  const noseFallback = positiveNumber(
    source.height?.cushion_nose_fallback,
    DEFAULT_CUSHION_NOSE_FALLBACK_MM,
    20,
    60,
  );
  const cushionTop = optionalPositiveNumber(
    source.height?.cushion_top_from_floor,
    700,
    1000,
  );
  const clothMeasured = optionalPositiveNumber(
    source.height?.cloth_from_floor,
    650,
    980,
  );
  const cushionNose = optionalPositiveNumber(source.height?.cushion_nose, 20, 60);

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
    cornerMouth.fallbackUsed ||
    sideMouth.fallbackUsed ||
    cornerInset.fallbackUsed ||
    sideInset.fallbackUsed ||
    cornerJaw.fallbackUsed ||
    sideJaw.fallbackUsed ||
    cornerSlateRadius.fallbackUsed ||
    sideSlateRadius.fallbackUsed ||
    cornerSlateDepth.fallbackUsed ||
    sideSlateDepth.fallbackUsed ||
    cornerLeatherRadius.fallbackUsed ||
    cornerLeatherOffset.fallbackUsed ||
    cornerLeatherEndWidth.fallbackUsed ||
    netExitDiameter.fallbackUsed ||
    noseFallback.fallbackUsed ||
    jawRadius.fallbackUsed ||
    friction.fallbackUsed ||
    restitution.fallbackUsed ||
    outerLength.fallbackUsed ||
    outerWidth.fallbackUsed ||
    outerHeight.fallbackUsed ||
    height.source !== "measured-cloth";

  return {
    id: typeof input.id === "string" && input.id.length > 0 ? input.id : "joy-standard",
    units: "mm",
    lengthMm: length.value,
    widthMm: width.value,
    halfLengthMm: length.value / 2,
    halfWidthMm: width.value / 2,
    outerLengthMm: outerLength.value,
    outerWidthMm: outerWidth.value,
    outerHeightMm: outerHeight.value,
    ballDiameterMm: diameter.value,
    ballRadiusMm,
    pocketMouthWidthMm: cornerMouth.value,
    cornerMouthWidthMm: cornerMouth.value,
    sideMouthWidthMm: sideMouth.value,
    cornerAimInsetMm: cornerInset.value,
    sideAimInsetMm: sideInset.value,
    jawStyle,
    jawRadiusMm: jawStyle === "point" ? 0 : jawRadius.value,
    cornerJawRadiusMm: jawStyle === "point" ? 0 : cornerJaw.value,
    sideJawRadiusMm: jawStyle === "point" ? 0 : sideJaw.value,
    jawCurveSource: source.pockets?.measured === true ? "measured" : "estimated",
    cornerSlateCutRadiusMm: cornerSlateRadius.value,
    sideSlateCutRadiusMm: sideSlateRadius.value,
    cornerSlateCutDepthMm: cornerSlateDepth.value,
    sideSlateCutDepthMm: sideSlateDepth.value,
    cornerLeatherRadiusMm: cornerLeatherRadius.value,
    cornerLeatherCenterOffsetMm: cornerLeatherOffset.value,
    cornerLeatherEndWidthMm: cornerLeatherEndWidth.value,
    netExitDiameterMm: netExitDiameter.value,
    slateCutSource: source.pockets?.measured === true ? "measured" : "estimated",
    ballFriction: friction.value,
    ballRestitution: restitution.value,
    throwModel:
      typeof source.physics?.model === "string" ? source.physics.model : THROW_MODEL_VERSION,
    physicsMeasured: source.physics?.measured === true,
    cushionTopFromFloorMm: cushionTop ?? DEFAULT_CUSHION_TOP_MM,
    clothFromFloorMm: height.clothFromFloorMm,
    ballCenterFromFloorMm: height.clothFromFloorMm + ballRadiusMm,
    cushionNoseMm: cushionNose,
    cushionNoseFallbackMm: noseFallback.value,
    heightSource: height.source,
    measured:
      !unitsFallback &&
      (input.height?.measured === true || input.measurement?.status === "measured"),
    usedFallback,
  };
}

export const DEFAULT_TABLE = resolveTableConfig({
  id: "joy-standard",
  units: "mm",
  playing_surface: { length: TABLE_LENGTH_MM, width: TABLE_WIDTH_MM },
  outer: {
    length: TABLE_OUTER_LENGTH_MM,
    width: TABLE_OUTER_WIDTH_MM,
    height: TABLE_OUTER_HEIGHT_MM,
  },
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
    jaw_style: "rounded",
    jaw_radius_mm: DEFAULT_JAW_RADIUS_MM,
    measured: false,
  },
  balls: { diameter: BALL_DIAMETER_MM },
  physics: {
    model: THROW_MODEL_VERSION,
    ball_friction: DEFAULT_BALL_FRICTION,
    ball_restitution: DEFAULT_BALL_RESTITUTION,
    measured: false,
  },
  measurement: { status: "default" },
});
