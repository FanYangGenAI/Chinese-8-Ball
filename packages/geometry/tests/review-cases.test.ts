import { describe, expect, it } from "vitest";
import { aimErrors } from "../src/errors.js";
import { firstContact, shotGeometry } from "../src/ghost-ball.js";
import { checkLayoutLegality, pathClearanceMm } from "../src/legality.js";
import { pocketAimPoint } from "../src/pockets.js";
import { resolveDisplayConfig, resolvePlayerConfig } from "../src/config.js";
import { resolveTableConfig } from "../src/table.js";
import { pocketAimPoint as aimOf } from "../src/pockets.js";
import { expectClose } from "./helpers.js";

const pocket = pocketAimPoint("top-side");

describe("stage A review regressions", () => {
  it("rejects the side-pocket jaw collision from A-01 and its mirror", () => {
    const objectCenter = { x: 500, y: 500 };
    const cueCenter = { x: 1000, y: 370 };
    expect(pathClearanceMm(objectCenter, pocket)).toBeLessThan(28.575);
    const result = checkLayoutLegality({
      cueCenter,
      objectCenter,
      pocketId: "top-side",
    });
    expect(result.legal).toBe(false);
    expect(result.issues).toContain("object-path-blocked");

    const mirrored = checkLayoutLegality({
      cueCenter: { x: -1000, y: 370 },
      objectCenter: { x: -500, y: 500 },
      pocketId: "top-side",
    });
    expect(mirrored.issues).toContain("object-path-blocked");
  });

  it("keeps shallow side-pocket entries legal and rejects steep ones", () => {
    for (const angle of [0, 40]) {
      const layout = sideEntry(angle);
      const result = checkLayoutLegality({
        ...layout,
        pocketId: "top-side",
      });
      expect(result.legal).toBe(true);
    }
    const pointTable = resolveTableConfig({
      units: "mm",
      playing_surface: { length: 2540, width: 1260 },
      pockets: {
        mouth_width: 85,
        corner_aim_inset: 0,
        side_aim_inset: 0,
        jaw_style: "point",
        jaw_radius_mm: 0,
      },
      balls: { diameter: 57.15 },
    });
    const pointPocket = aimOf("top-side", pointTable);
    for (const angle of [0, 47]) {
      const radians = (angle * Math.PI) / 180;
      const u = { x: Math.sin(radians), y: Math.cos(radians) };
      const result = checkLayoutLegality({
        cueCenter: { x: pointPocket.x - 700 * u.x, y: pointPocket.y - 700 * u.y },
        objectCenter: { x: pointPocket.x - 400 * u.x, y: pointPocket.y - 400 * u.y },
        pocketId: "top-side",
        table: pointTable,
      });
      expect(result.legal).toBe(true);
    }
    for (const angle of [48, 60]) {
      const radians = (angle * Math.PI) / 180;
      const u = { x: Math.sin(radians), y: Math.cos(radians) };
      const result = checkLayoutLegality({
        cueCenter: { x: pointPocket.x - 700 * u.x, y: pointPocket.y - 700 * u.y },
        objectCenter: { x: pointPocket.x - 400 * u.x, y: pointPocket.y - 400 * u.y },
        pocketId: "top-side",
        table: pointTable,
      });
      expect(result.legal).toBe(false);
      expect(result.issues).toContain("object-path-blocked");
    }

    for (const angle of [60, 65]) {
      const layout = sideEntry(angle);
      const result = checkLayoutLegality({
        ...layout,
        pocketId: "top-side",
      });
      expect(result.legal).toBe(false);
      expect(result.issues).toContain("object-path-blocked");
    }
  });

  it("accepts a thin hit, rejects a graze, and rejects the second intersection", () => {
    const objectCenter = { x: 0, y: 0 };
    const thin = checkLayoutLegality({
      cueCenter: { x: -300, y: -57.75 },
      objectCenter,
      pocketId: "top-side",
    });
    expect(thin.legal).toBe(true);

    const graze = checkLayoutLegality({
      cueCenter: { x: -300, y: -57.15 },
      objectCenter,
      pocketId: "top-side",
    });
    expect(graze.legal).toBe(false);
    expect(graze.issues).toContain("no-normal-impulse");

    const second = checkLayoutLegality({
      cueCenter: { x: -300, y: -56.55 },
      objectCenter,
      pocketId: "top-side",
    });
    expect(second.legal).toBe(false);
    expect(second.issues).toContain("first-contact-not-object");

    const ghost = shotGeometry(objectCenter, pocket)!.ghostCenter;
    const grazeErrors = aimErrors({
      estimate: ghost,
      objectCenter,
      pocketAim: pocket,
      cueCenter: { x: -300, y: -57.15 },
    })!;
    expect(grazeErrors.collision).toBe("graze");
    expect(grazeErrors.objectDirectionErrorDeg).toBeNull();
    expect(grazeErrors.pocketLateralDeviationMm).toBeNull();
  });

  it("measures pocket deviation on the pocket cross-section", () => {
    const objectCenter = { x: 0, y: 0 };
    const thirty = aimErrors({
      estimate: { x: 28.575, y: -49.493352 },
      objectCenter,
      pocketAim: pocket,
      cueCenter: { x: 0, y: -300 },
    })!;
    const sixty = aimErrors({
      estimate: { x: 49.493352, y: -28.575 },
      objectCenter,
      pocketAim: pocket,
      cueCenter: { x: 0, y: -300 },
    })!;
    const ninety = aimErrors({
      estimate: { x: 57.15, y: 0 },
      objectCenter,
      pocketAim: pocket,
      cueCenter: { x: 250, y: -250 },
    })!;
    expect(Math.abs(thirty.pocketLateralDeviationMm!)).toBeCloseTo(363.731, 2);
    expect(Math.abs(sixty.pocketLateralDeviationMm!)).toBeCloseTo(1091.192, 2);
    expect(ninety.pocketLateralDeviationMm).toBeNull();
  });

  it("falls illegal units and display or player values back with matching flags", () => {
    const table = resolveTableConfig({
      units: "cm",
      playing_surface: { length: 254, width: 126 },
      pockets: { mouth_width: 85, side_aim_inset: 2 },
      balls: { diameter: 57.15 },
    });
    expect(table.lengthMm).toBe(2540);
    expect(table.sideAimInsetMm).toBe(0);
    expect(table.usedFallback).toBe(true);

    const display = resolveDisplayConfig({
      fov_axis: "horizontal",
    });
    expect(display.fovDeg).toBe(50);
    expect(display.fovAxis).toBe("vertical");
    expect(display.calibrated).toBe(false);

    const calibrated = resolveDisplayConfig({
      diagonal_inch: -1,
      viewing_distance_mm: 0,
      fov_deg: 50,
      calibrated: true,
    });
    expect(calibrated.diagonalInch).toBeNull();
    expect(calibrated.viewingDistanceMm).toBe(600);
    expect(calibrated.calibrated).toBe(false);

    const player = resolvePlayerConfig({
      eye_height_mm: 0,
      eye_height_source: "measured",
      measured: true,
    });
    expect(player.eyeHeightMm).toBe(1582);
    expect(player.measured).toBe(false);
    expect(player.eyeHeightSource).toBe("estimated_from_stature");
  });
});

function sideEntry(angleDeg: number): {
  cueCenter: { x: number; y: number };
  objectCenter: { x: number; y: number };
} {
  const radians = (angleDeg * Math.PI) / 180;
  const u = { x: Math.sin(radians), y: Math.cos(radians) };
  return {
    objectCenter: { x: pocket.x - 400 * u.x, y: pocket.y - 400 * u.y },
    cueCenter: { x: pocket.x - 700 * u.x, y: pocket.y - 700 * u.y },
  };
}

describe("first contact closing speed", () => {
  it("does not invent an object path for a tangent graze", () => {
    const contact = firstContact(
      { x: -200, y: 57.15 },
      { x: 1, y: 0 },
      { x: 0, y: 0 },
    );
    expect(contact.kind).toBe("graze");
    expect(contact.transmitsMotion).toBe(false);
    expect(contact.objectDirection).toBeNull();
  });
});
