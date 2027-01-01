export {
  BALL_DIAMETER_MM,
  BALL_RADIUS_MM,
  DEFAULT_CUSHION_NOSE_FALLBACK_MM,
  DEFAULT_CUSHION_TOP_MM,
  DEFAULT_CORNER_LEATHER_CENTER_OFFSET_MM,
  DEFAULT_CORNER_LEATHER_END_WIDTH_MM,
  DEFAULT_CORNER_LEATHER_RADIUS_MM,
  DEFAULT_NET_EXIT_DIAMETER_MM,
  DEFAULT_CORNER_SLATE_CUT_DEPTH_MM,
  DEFAULT_CORNER_SLATE_CUT_RADIUS_MM,
  DEFAULT_POCKET_MOUTH_MM,
  DEFAULT_SIDE_SLATE_CUT_DEPTH_MM,
  DEFAULT_SIDE_SLATE_CUT_RADIUS_MM,
  DEFAULT_VERTICAL_FOV_DEG,
  GEOMETRY_VERSION,
  TABLE_LENGTH_MM,
  TABLE_OUTER_HEIGHT_MM,
  TABLE_OUTER_LENGTH_MM,
  TABLE_OUTER_WIDTH_MM,
  TABLE_WIDTH_MM,
  WORLD_FRAME,
} from "./constants.js";
export {
  DEFAULT_RUNTIME_CONFIG,
  overlayTableInput,
  resolveDisplayConfig,
  resolvePlayerConfig,
  resolveRuntimeConfig,
  resolveSessionDefaults,
} from "./config.js";
export type {
  ConfigBundleInput,
  DisplayConfig,
  PlayerConfig,
  RuntimeConfig,
  SessionDefaults,
} from "./config.js";
export {
  aimErrors,
  coreErrors,
  directionAngleDeg,
  mirrorPoint,
  pocketDeviationMm,
  summarizeDirectionErrors,
  tangentialAxis,
} from "./errors.js";
export type {
  AimErrors,
  CoreErrors,
  ExplanatoryErrors,
  SecondaryErrors,
  ThicknessResult,
} from "./errors.js";
export {
  aimDirection,
  contactPoint,
  cutAngleDeg,
  firstContact,
  ghostBallCenter,
  isDegeneratePair,
  pottingDirection,
  shotGeometry,
} from "./ghost-ball.js";
export type { CollisionKind, FirstContact, ShotGeometry } from "./ghost-ball.js";
export {
  checkLayoutLegality,
  isBallOnTable,
  isFrozenToRail,
  pathClearanceMm,
} from "./legality.js";
export type { LayoutIssue, LayoutLegality } from "./legality.js";
export { explainShot, simulateStroke } from "./shot-sim.js";
export type { RevealPhysics, ShotExplanation } from "./shot-sim.js";
export { estimatePocketResult, pottingWindow } from "./potting-window.js";
export type {
  EstimatePocketKind,
  EstimatePocketResult,
  PottingWindow,
} from "./potting-window.js";
export {
  DEFAULT_STROKE,
  applyThrow,
  comparisonStrokes,
} from "./throw.js";
export type { SpeedKind, StrokeInput, StrokeKind, ThrowResult } from "./throw.js";
export {
  POCKET_IDS,
  pocketAimPoint,
  pocketById,
  pocketGeometries,
} from "./pockets.js";
export { cushionSegments } from "./table-geom.js";
export {
  cushionLoftOffset,
  cushionSectionDepthMm,
  pointLiesOnContour,
  fullCushionNosePaths,
  quarterCushionNosePaths,
  sampleCushionLoftSections,
  scaleCushionU,
  sweepJawsForProfile,
} from "./cushion-loft.js";
export type {
  CushionLoftSection,
  CushionNosePath,
  CushionSweepJaw,
} from "./cushion-loft.js";
export {
  compactClosedContour,
  contourSelfIntersects,
  contourTangents,
  cornerPocketGeometryLegal,
  cubicBezier,
  CUSHION_DEPTH_MM,
  filletClosedContour,
  isCenterSupportedBySlate,
  jawClearWidthMm,
  leatherCapContour,
  offsetContourByNormal,
  offsetContourByNormalTapered,
  pocketNetMouth,
  pocketProfileById,
  pocketProfiles,
  pointInPolygon,
  fullClothOutline,
  fullRailOutlines,
  quarterRailOutlines,
  renderNoseMatchesJawContour,
  sampleArc,
  visualLeatherCapRing,
} from "./pocket-profile.js";
export type { CurveSource, FullRailOutline, PocketJawTemplate, PocketProfile } from "./pocket-profile.js";
export type { PocketGeometry, PocketId, PocketKind } from "./pockets.js";
export {
  DEFAULT_TABLE,
  resolveClothHeightMm,
  resolveTableConfig,
} from "./table.js";
export type { HeightSource, TableConfig, TableConfigInput } from "./table.js";
export {
  EPSILON,
  add,
  almostEqual,
  distance,
  dot,
  isFiniteNumber,
  length,
  normalize,
  perp,
  scale,
  sub,
  vec,
  vecAlmostEqual,
} from "./vec.js";
export type { Vec2 } from "./vec.js";
