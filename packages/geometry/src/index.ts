/**
 * Reference playing-surface size for a 9-foot Chinese 8-ball table.
 * Values are placeholders for the skeleton and can be calibrated later.
 */
export const TABLE_LENGTH_MM = 2540;
export const TABLE_WIDTH_MM = 1270;
export const BALL_DIAMETER_MM = 57.15;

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
