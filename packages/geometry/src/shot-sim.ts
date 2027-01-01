import { pocketDeviationMm } from "./errors.js";
import { firstContact, shotGeometry } from "./ghost-ball.js";
import { pocketById, type PocketId } from "./pockets.js";
import { DEFAULT_TABLE, type TableConfig } from "./table.js";
import { pathClearanceToSolidsMm, pathHitsSolid } from "./table-geom.js";
import {
  DEFAULT_STROKE,
  applyThrow,
  comparisonStrokes,
  type StrokeInput,
} from "./throw.js";
import { add, distance, normalize, scale, sub, type Vec2 } from "./vec.js";

export type ShotExplanation = {
  stroke: StrokeInput;
  geometricPathClearMm: number;
  contact: "miss" | "graze" | "hit";
  throwAngleDeg: number | null;
  objectDirection: Vec2 | null;
  pocketDeviationMm: number | null;
  jawOrCushionHit: boolean;
  pocketed: boolean;
};

export type RevealPhysics = {
  trainingTruth: "geometric-ghost-ball";
  defaultStroke: ShotExplanation;
  comparisons: ShotExplanation[];
};

export function explainShot(input: {
  cueCenter: Vec2;
  objectCenter: Vec2;
  pocketId: PocketId;
  estimate?: Vec2;
  stroke?: StrokeInput;
  table?: TableConfig;
}): RevealPhysics | null {
  const table = input.table ?? DEFAULT_TABLE;
  const pocket = pocketById(input.pocketId, table);
  const shot = shotGeometry(input.objectCenter, pocket.aimPoint, table);
  if (!shot) {
    return null;
  }
  const target = input.estimate ?? shot.ghostCenter;
  const defaultStroke = simulateStroke({
    cueCenter: input.cueCenter,
    objectCenter: input.objectCenter,
    aimTarget: target,
    pocketId: input.pocketId,
    stroke: input.stroke ?? DEFAULT_STROKE,
    table,
  });
  return {
    trainingTruth: "geometric-ghost-ball",
    defaultStroke,
    comparisons: comparisonStrokes().map((stroke) =>
      simulateStroke({
        cueCenter: input.cueCenter,
        objectCenter: input.objectCenter,
        aimTarget: target,
        pocketId: input.pocketId,
        stroke,
        table,
      }),
    ),
  };
}

export function simulateStroke(input: {
  cueCenter: Vec2;
  objectCenter: Vec2;
  aimTarget: Vec2;
  pocketId: PocketId;
  stroke: StrokeInput;
  table?: TableConfig;
}): ShotExplanation {
  const table = input.table ?? DEFAULT_TABLE;
  const pocket = pocketById(input.pocketId, table);
  const shot = shotGeometry(input.objectCenter, pocket.aimPoint, table);
  const geometricPathClearMm = pathClearanceToSolidsMm(
    input.objectCenter,
    pocket.aimPoint,
    table,
  );
  const aim = normalize(sub(input.aimTarget, input.cueCenter));
  if (!shot || !aim) {
    return emptyExplanation(input.stroke, geometricPathClearMm);
  }

  const contact = firstContact(input.cueCenter, aim, input.objectCenter, table);
  if (contact.kind !== "hit" || !contact.transmitsMotion || !contact.objectDirection || !contact.cueCenter) {
    return {
      stroke: input.stroke,
      geometricPathClearMm,
      contact: contact.kind,
      throwAngleDeg: null,
      objectDirection: null,
      pocketDeviationMm: null,
      jawOrCushionHit: false,
      pocketed: false,
    };
  }

  const thrown = applyThrow(contact.objectDirection, aim, input.stroke, table);
  if (!thrown) {
    return emptyExplanation(input.stroke, geometricPathClearMm, contact.kind);
  }

  const mouthWidthMm =
    pocket.kind === "corner" ? table.cornerMouthWidthMm : table.sideMouthWidthMm;
  const travel = Math.max(distance(input.objectCenter, pocket.aimPoint) + mouthWidthMm, 1);
  const end = add(input.objectCenter, scale(thrown.direction, travel));
  const hit = pathHitsSolid(input.objectCenter, end, table);
  const deviation = pocketDeviationMm(
    input.objectCenter,
    thrown.direction,
    pocket.aimPoint,
    shot.pottingDirection,
  );
  const capture = mouthWidthMm / 2 - table.ballRadiusMm;
  const pocketed =
    !hit &&
    deviation !== null &&
    Math.abs(deviation) <= capture + 0.5;

  return {
    stroke: input.stroke,
    geometricPathClearMm,
    contact: contact.kind,
    throwAngleDeg: thrown.throwAngleDeg,
    objectDirection: thrown.direction,
    pocketDeviationMm: deviation,
    jawOrCushionHit: hit,
    pocketed,
  };
}

function emptyExplanation(
  stroke: StrokeInput,
  geometricPathClearMm: number,
  contact: ShotExplanation["contact"] = "miss",
): ShotExplanation {
  return {
    stroke,
    geometricPathClearMm,
    contact,
    throwAngleDeg: null,
    objectDirection: null,
    pocketDeviationMm: null,
    jawOrCushionHit: false,
    pocketed: false,
  };
}
