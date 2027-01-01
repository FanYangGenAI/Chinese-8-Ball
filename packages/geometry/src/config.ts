import {
  DEFAULT_CORNER_LEATHER_CENTER_OFFSET_MM,
  DEFAULT_CORNER_LEATHER_END_WIDTH_MM,
  DEFAULT_CORNER_LEATHER_RADIUS_MM,
  DEFAULT_VERTICAL_FOV_DEG,
} from "./constants.js";
import { cornerPocketGeometryLegal } from "./pocket-profile.js";
import { pocketGeometries, type PocketGeometry } from "./pockets.js";
import {
  DEFAULT_TABLE,
  resolveTableConfig,
  type TableConfig,
  type TableConfigInput,
} from "./table.js";
import { isFiniteNumber } from "./vec.js";

export type PlayerConfig = {
  statureMm: number;
  statureRangeMm: readonly [number, number];
  eyeHeightMm: number;
  eyeHeightSource: string;
  stanceDistanceToTableEdgeMm: number;
  forwardLeanMm: number;
  measured: boolean;
  usedFallback: boolean;
};

export type DisplayConfig = {
  diagonalInch: number | null;
  viewingDistanceMm: number;
  fovDeg: number;
  fovAxis: "vertical" | "horizontal";
  calibrated: boolean;
  stereoSupported: boolean;
  usedFallback: boolean;
};

export type SessionDefaults = {
  tableId: string;
  observationMode: string;
  feedbackMode: string;
};

export type RuntimeConfig = {
  table: TableConfig;
  pockets: PocketGeometry[];
  player: PlayerConfig;
  display: DisplayConfig;
  session: SessionDefaults;
};

export type PlayerConfigInput = {
  stature_mm?: unknown;
  stature_range_mm?: unknown;
  eye_height_mm?: unknown;
  eye_height_source?: unknown;
  stance?: {
    mode?: unknown;
    distance_to_table_edge_mm?: unknown;
    forward_lean_mm?: unknown;
  };
  measured?: unknown;
};

export type DisplayConfigInput = {
  diagonal_inch?: unknown;
  viewing_distance_mm?: unknown;
  fov_deg?: unknown;
  fov_axis?: unknown;
  calibrated?: unknown;
  stereo_supported?: unknown;
};

export type SessionDefaultsInput = {
  table_id?: unknown;
  observation_mode?: unknown;
  feedback_mode?: unknown;
};

export type ConfigBundleInput = {
  table?: { table?: TableConfigInput } | TableConfigInput;
  overlayTable?: { table?: TableConfigInput } | TableConfigInput;
  player?: { player?: PlayerConfigInput } | PlayerConfigInput;
  display?: { display?: DisplayConfigInput } | DisplayConfigInput;
  session?: { session?: SessionDefaultsInput } | SessionDefaultsInput;
};

function unwrap<T>(value: unknown, key: string): T | undefined {
  if (!value || typeof value !== "object") {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  if (key in record && record[key] && typeof record[key] === "object") {
    return record[key] as T;
  }
  return value as T;
}

function numberOr(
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

export function overlayTableInput(
  base: TableConfigInput,
  overlay: TableConfigInput | undefined,
): TableConfigInput {
  if (!overlay) {
    return base;
  }
  return {
    id: overlay.id ?? base.id,
    units: overlay.units ?? base.units,
    playing_surface: {
      length: overlay.playing_surface?.length ?? base.playing_surface?.length,
      width: overlay.playing_surface?.width ?? base.playing_surface?.width,
    },
    outer: {
      length: overlay.outer?.length ?? base.outer?.length,
      width: overlay.outer?.width ?? base.outer?.width,
      height: overlay.outer?.height ?? base.outer?.height,
    },
    height: {
      cushion_top_from_floor:
        overlay.height?.cushion_top_from_floor ?? base.height?.cushion_top_from_floor,
      cloth_from_floor: overlay.height?.cloth_from_floor ?? base.height?.cloth_from_floor,
      cushion_nose: overlay.height?.cushion_nose ?? base.height?.cushion_nose,
      cushion_nose_fallback:
        overlay.height?.cushion_nose_fallback ?? base.height?.cushion_nose_fallback,
      cloth_from_floor_fallback:
        overlay.height?.cloth_from_floor_fallback ??
        base.height?.cloth_from_floor_fallback,
      measured: overlay.height?.measured ?? base.height?.measured,
    },
    pockets: {
      mouth_width: overlay.pockets?.mouth_width ?? base.pockets?.mouth_width,
      net_exit_diameter_mm:
        overlay.pockets?.net_exit_diameter_mm ?? base.pockets?.net_exit_diameter_mm,
      corner_aim_inset:
        overlay.pockets?.corner_aim_inset ?? base.pockets?.corner_aim_inset,
      side_aim_inset: overlay.pockets?.side_aim_inset ?? base.pockets?.side_aim_inset,
      jaw_style: overlay.pockets?.jaw_style ?? base.pockets?.jaw_style,
      jaw_radius_mm: overlay.pockets?.jaw_radius_mm ?? base.pockets?.jaw_radius_mm,
      measured: overlay.pockets?.measured ?? base.pockets?.measured,
      corner: {
        mouth_width:
          overlay.pockets?.corner?.mouth_width ?? base.pockets?.corner?.mouth_width,
        aim_inset: overlay.pockets?.corner?.aim_inset ?? base.pockets?.corner?.aim_inset,
        jaw_style: overlay.pockets?.corner?.jaw_style ?? base.pockets?.corner?.jaw_style,
        jaw_radius_mm:
          overlay.pockets?.corner?.jaw_radius_mm ?? base.pockets?.corner?.jaw_radius_mm,
        slate_cut_radius_mm:
          overlay.pockets?.corner?.slate_cut_radius_mm ??
          base.pockets?.corner?.slate_cut_radius_mm,
        slate_cut_depth_mm:
          overlay.pockets?.corner?.slate_cut_depth_mm ??
          base.pockets?.corner?.slate_cut_depth_mm,
        leather_radius_mm:
          overlay.pockets?.corner?.leather_radius_mm ??
          base.pockets?.corner?.leather_radius_mm,
        leather_center_offset_mm:
          overlay.pockets?.corner?.leather_center_offset_mm ??
          base.pockets?.corner?.leather_center_offset_mm,
        leather_end_width_mm:
          overlay.pockets?.corner?.leather_end_width_mm ??
          base.pockets?.corner?.leather_end_width_mm,
      },
      side: {
        mouth_width: overlay.pockets?.side?.mouth_width ?? base.pockets?.side?.mouth_width,
        aim_inset: overlay.pockets?.side?.aim_inset ?? base.pockets?.side?.aim_inset,
        jaw_style: overlay.pockets?.side?.jaw_style ?? base.pockets?.side?.jaw_style,
        jaw_radius_mm:
          overlay.pockets?.side?.jaw_radius_mm ?? base.pockets?.side?.jaw_radius_mm,
        slate_cut_radius_mm:
          overlay.pockets?.side?.slate_cut_radius_mm ??
          base.pockets?.side?.slate_cut_radius_mm,
        slate_cut_depth_mm:
          overlay.pockets?.side?.slate_cut_depth_mm ??
          base.pockets?.side?.slate_cut_depth_mm,
      },
    },
    balls: {
      diameter: overlay.balls?.diameter ?? base.balls?.diameter,
    },
    physics: {
      model: overlay.physics?.model ?? base.physics?.model,
      ball_friction: overlay.physics?.ball_friction ?? base.physics?.ball_friction,
      ball_restitution:
        overlay.physics?.ball_restitution ?? base.physics?.ball_restitution,
      default_stroke: overlay.physics?.default_stroke ?? base.physics?.default_stroke,
      default_speed: overlay.physics?.default_speed ?? base.physics?.default_speed,
      measured: overlay.physics?.measured ?? base.physics?.measured,
    },
    measurement: {
      status: overlay.measurement?.status ?? base.measurement?.status,
    },
  };
}

export function resolvePlayerConfig(input: PlayerConfigInput = {}): PlayerConfig {
  const stature = numberOr(input.stature_mm, 1690, 1400, 2100);
  const eye = numberOr(input.eye_height_mm, 1582, 1300, 2000);
  const distance = numberOr(input.stance?.distance_to_table_edge_mm, 400, 0, 1500);
  const lean = numberOr(input.stance?.forward_lean_mm, 0, 0, 400);
  const range = Array.isArray(input.stature_range_mm) ? input.stature_range_mm : [1680, 1700];
  const rangeOk =
    range.length === 2 &&
    isFiniteNumber(range[0]) &&
    isFiniteNumber(range[1]) &&
    range[0] <= range[1];

  const usedFallback =
    stature.fallbackUsed || eye.fallbackUsed || distance.fallbackUsed || lean.fallbackUsed;
  return {
    statureMm: stature.value,
    statureRangeMm: rangeOk ? [range[0] as number, range[1] as number] : [1680, 1700],
    eyeHeightMm: eye.value,
    eyeHeightSource: eye.fallbackUsed
      ? "estimated_from_stature"
      : typeof input.eye_height_source === "string"
        ? input.eye_height_source
        : "estimated_from_stature",
    stanceDistanceToTableEdgeMm: distance.value,
    forwardLeanMm: lean.value,
    measured: input.measured === true && !usedFallback,
    usedFallback,
  };
}

export function resolveDisplayConfig(input: DisplayConfigInput = {}): DisplayConfig {
  const viewing = numberOr(input.viewing_distance_mm, 600, 200, 2000);
  const fovMissing = input.fov_deg === undefined || input.fov_deg === null;
  const fov = numberOr(input.fov_deg, DEFAULT_VERTICAL_FOV_DEG, 20, 120);
  const axis =
    fovMissing || fov.fallbackUsed
      ? "vertical"
      : input.fov_axis === "horizontal"
        ? "horizontal"
        : "vertical";
  const diagonalInvalid =
    input.diagonal_inch !== null &&
    input.diagonal_inch !== undefined &&
    (!isFiniteNumber(input.diagonal_inch) || input.diagonal_inch <= 0);
  const diagonal =
    input.diagonal_inch === null || input.diagonal_inch === undefined || diagonalInvalid
      ? null
      : (input.diagonal_inch as number);
  const usedFallback =
    viewing.fallbackUsed || fov.fallbackUsed || fovMissing || diagonalInvalid;

  return {
    diagonalInch: diagonal,
    viewingDistanceMm: viewing.value,
    fovDeg: fov.value,
    fovAxis: axis,
    calibrated: input.calibrated === true && !usedFallback,
    stereoSupported: input.stereo_supported === true,
    usedFallback,
  };
}

export function resolveSessionDefaults(input: SessionDefaultsInput = {}): SessionDefaults {
  return {
    tableId: typeof input.table_id === "string" ? input.table_id : "joy-standard",
    observationMode:
      typeof input.observation_mode === "string"
        ? input.observation_mode
        : "natural_observation",
    feedbackMode: typeof input.feedback_mode === "string" ? input.feedback_mode : "immediate",
  };
}

export function resolveRuntimeConfig(input: ConfigBundleInput = {}): RuntimeConfig {
  const baseTable = unwrap<TableConfigInput>(input.table, "table") ?? {};
  const overlay = unwrap<TableConfigInput>(input.overlayTable, "table");
  const session = resolveSessionDefaults(unwrap<SessionDefaultsInput>(input.session, "session"));
  const merged = overlayTableInput(baseTable, overlay);
  const resolved = resolveTableConfig({
    ...merged,
    id: typeof merged.id === "string" ? merged.id : session.tableId,
  });
  const table = cornerPocketGeometryLegal(resolved)
    ? resolved
    : {
        ...resolveTableConfig({
          ...merged,
          id: typeof merged.id === "string" ? merged.id : session.tableId,
          pockets: {
            ...merged.pockets,
            corner: {
              ...merged.pockets?.corner,
              leather_radius_mm: DEFAULT_CORNER_LEATHER_RADIUS_MM,
              leather_center_offset_mm: DEFAULT_CORNER_LEATHER_CENTER_OFFSET_MM,
              leather_end_width_mm: DEFAULT_CORNER_LEATHER_END_WIDTH_MM,
            },
          },
        }),
        usedFallback: true,
      };

  return {
    table,
    pockets: pocketGeometries(table),
    player: resolvePlayerConfig(unwrap<PlayerConfigInput>(input.player, "player")),
    display: resolveDisplayConfig(unwrap<DisplayConfigInput>(input.display, "display")),
    session,
  };
}

export const DEFAULT_RUNTIME_CONFIG = resolveRuntimeConfig({
  table: {
    id: DEFAULT_TABLE.id,
    units: "mm",
    playing_surface: { length: DEFAULT_TABLE.lengthMm, width: DEFAULT_TABLE.widthMm },
    outer: {
      length: DEFAULT_TABLE.outerLengthMm,
      width: DEFAULT_TABLE.outerWidthMm,
      height: DEFAULT_TABLE.outerHeightMm,
    },
  },
});
