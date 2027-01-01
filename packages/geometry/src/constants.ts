/** Joy Q8 default playing-surface length in millimetres. */
export const TABLE_LENGTH_MM = 2540;
/** Joy Q8 default playing-surface width in millimetres. */
export const TABLE_WIDTH_MM = 1260;
/** Joy Q8 default outer frame length in millimetres. */
export const TABLE_OUTER_LENGTH_MM = 2820;
/** Joy Q8 default outer frame width in millimetres. */
export const TABLE_OUTER_WIDTH_MM = 1540;
/** Joy Q8 default outer frame height in millimetres. */
export const TABLE_OUTER_HEIGHT_MM = 850;
export const BALL_DIAMETER_MM = 57.15;
export const BALL_RADIUS_MM = BALL_DIAMETER_MM / 2;
export const DEFAULT_CUSHION_TOP_MM = 850;
export const DEFAULT_CUSHION_NOSE_FALLBACK_MM = 36;
export const DEFAULT_POCKET_MOUTH_MM = 85;
export const DEFAULT_VERTICAL_FOV_DEG = 50;
/** Unmeasured rounded-jaw radius used until the practice table is measured. */
export const DEFAULT_JAW_RADIUS_MM = 15;
/** Unmeasured slate-cut fallback radii and depths. Not manufacturer data. */
export const DEFAULT_CORNER_SLATE_CUT_RADIUS_MM = 48;
export const DEFAULT_SIDE_SLATE_CUT_RADIUS_MM = 52;
export const DEFAULT_CORNER_SLATE_CUT_DEPTH_MM = 40;
export const DEFAULT_SIDE_SLATE_CUT_DEPTH_MM = 46;
/** Visual trial values for the corner leather mouth. Not measured. */
export const DEFAULT_CORNER_LEATHER_RADIUS_MM = 48;
export const DEFAULT_CORNER_LEATHER_CENTER_OFFSET_MM = 42;
export const DEFAULT_CORNER_LEATHER_END_WIDTH_MM = 70;
/** Visual trial net exit. Diameter must stay larger than the ball. */
export const DEFAULT_NET_EXIT_DIAMETER_MM = 66;
export const DEFAULT_BALL_FRICTION = 0.06;
export const DEFAULT_BALL_RESTITUTION = 0.95;
export const THROW_MODEL_VERSION = "cit-sit-v1";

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
