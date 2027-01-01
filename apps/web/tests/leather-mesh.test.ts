import {
  POCKET_IDS,
  pocketProfileById,
  resolveRuntimeConfig,
} from "@chinese-8-ball/geometry";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import {
  averageFaceNormal,
  averageOuterFaceOutwardDot,
  averageTopFaceNormalZ,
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

  it("orients shade, liner, and cushion faces for every pocket and rail", () => {
    const runtime = resolveRuntimeConfig({});
    const root = createPocketTable(runtime, dummyMaterials());
    const shades: THREE.Mesh[] = [];
    const liners = new Map<string, THREE.Mesh>();
    const cushions: THREE.Mesh[] = [];
    root.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) {
        return;
      }
      if (node.name === "contact-shade") {
        shades.push(node);
      }
      if (node.name.endsWith("-liner")) {
        liners.set(String(node.userData.pocketId), node);
      }
      if (node.name === "cushion-sweep") {
        cushions.push(node);
      }
    });

    expect(shades).toHaveLength(6);
    for (const shade of shades) {
      expect(averageFaceNormal(shade).z).toBeGreaterThan(0);
    }

    for (const pocketId of POCKET_IDS) {
      const liner = liners.get(pocketId);
      expect(liner).toBeTruthy();
      const profile = pocketProfileById(pocketId, runtime.table);
      const outward = {
        x: -profile.inwardNormal.x,
        y: -profile.inwardNormal.y,
      };
      const normal = averageFaceNormal(liner!);
      expect(normal.x * outward.x + normal.y * outward.y).toBeGreaterThan(0);
    }

    expect(cushions).toHaveLength(6);
    for (const cushion of cushions) {
      expect(averageTopFaceNormalZ(cushion)).toBeGreaterThan(0);
      expect(averageOuterFaceOutwardDot(cushion)).toBeGreaterThan(0);
    }
  });
});
