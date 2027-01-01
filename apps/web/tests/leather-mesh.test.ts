import {
  POCKET_IDS,
  pocketProfileById,
  resolveRuntimeConfig,
} from "@chinese-8-ball/geometry";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import {
  createPocketTable,
  extractCushionNosePaths,
  extractedJawNosesMatchContour,
  measurePocketLeatherMeshes,
} from "../src/scene/pocket-mesh";

function dummyMaterials() {
  const material = new THREE.MeshBasicMaterial();
  return {
    cloth: material,
    wood: material,
    leather: material,
    net: material,
    slate: material,
  };
}

describe("leather mesh size", () => {
  it("keeps the beveled leather on the frozen contour and rail height", () => {
    const runtime = resolveRuntimeConfig({});
    const root = createPocketTable(runtime, dummyMaterials());
    const metrics = measurePocketLeatherMeshes(root, runtime);

    expect(metrics.cornerInnerRadiusMm).toBeGreaterThan(47.6);
    expect(metrics.cornerInnerRadiusMm).toBeLessThan(48.4);
    expect(metrics.cornerTopMm).toBeCloseTo(metrics.cornerExpectedTopMm, 1);
    expect(metrics.cornerBottomMm).toBeCloseTo(runtime.table.clothFromFloorMm, 1);
    expect(metrics.sideCapTopMm).toBeCloseTo(metrics.sideCapExpectedTopMm, 1);
    expect(metrics.sideCapBottomMm).toBeCloseTo(metrics.sideCapExpectedBottomMm, 1);
    expect(metrics.leatherDegenerateTriangles).toBe(0);
  });

  it("matches rendered jaw noses to collision contours for every pocket", () => {
    const runtime = resolveRuntimeConfig({});
    const root = createPocketTable(runtime, dummyMaterials());
    const nosePaths = extractCushionNosePaths(root);
    expect(nosePaths).toHaveLength(6);
    for (const pocketId of POCKET_IDS) {
      const report = extractedJawNosesMatchContour(
        nosePaths,
        pocketProfileById(pocketId, runtime.table),
      );
      expect(report.checked).toBeGreaterThan(8);
      expect(report.unmatched).toBe(0);
    }
  });
});
