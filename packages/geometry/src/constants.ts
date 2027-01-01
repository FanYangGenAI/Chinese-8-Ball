/** Joy Q7 default playing-surface length in millimetres. */
export const TABLE_LENGTH_MM = 2540;
/** Joy Q7 default playing-surface width in millimetres. */
export const TABLE_WIDTH_MM = 1260;
export const BALL_DIAMETER_MM = 57.15;
export const BALL_RADIUS_MM = BALL_DIAMETER_MM / 2;
export const DEFAULT_CUSHION_TOP_MM = 850;
export const DEFAULT_CUSHION_NOSE_FALLBACK_MM = 36;
export const DEFAULT_POCKET_MOUTH_MM = 85;
export const DEFAULT_VERTICAL_FOV_DEG = 50;

/**
 * Table-centered world frame used by aiming and reconstruction:
 * origin at table center, +X along the long rail, +Y along the short rail, +Z up.
 */
export const WORLD_FRAME = {
  origin: "table-center",
  xAxis: "long-rail",
  yAxis: "short-rail",
  zAxis: "up",
} as const;

export const GEOMETRY_VERSION = "0.1.0";
