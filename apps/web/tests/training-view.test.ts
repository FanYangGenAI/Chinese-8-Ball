import { resolveRuntimeConfig } from "@chinese-8-ball/geometry";
import { describe, expect, it } from "vitest";
import { CROUCH_MIN_EYE_HEIGHT_MM } from "../src/camera/observation";
import {
  ADDRESS_BEHIND_CUE_MM,
  PLACE_BEHIND_MAX_MM,
  PLACE_BEHIND_MIN_MM,
  PLACE_LATERAL_TOLERANCE_MM,
  addressEyePosition,
  adjustObserveDistance,
  canApproachShotLine,
  clampViewEyeHeight,
  currentEyePosition,
  currentLookTarget,
  DEFAULT_TOP_DOWN_HEIGHT_MM,
  MIN_TOP_DOWN_HEIGHT_MM,
  defaultTrainingView,
  enterTopDownView,
  evaluateAddress,
  evaluateAddressPose,
  isDefaultTopDownView,
  isOutsideOuterFrame,
  lookToward,
  panTopDownView,
  releaseAddressToApproach,
  snapToAddress,
  topDownPanFromDrag,
  zoomTopDownView,
} from "../src/camera/training-view";
import { DEFAULT_LAYOUT } from "../src/training-layout";

describe("training observation and address", () => {
  it("clamps eye height between crouch minimum and standing maximum", () => {
    const runtime = resolveRuntimeConfig({});
    expect(clampViewEyeHeight(runtime, 400)).toBe(CROUCH_MIN_EYE_HEIGHT_MM);
    expect(clampViewEyeHeight(runtime, runtime.player.eyeHeightMm + 80)).toBe(
      runtime.player.eyeHeightMm,
    );
    expect(clampViewEyeHeight(runtime, 1200)).toBe(1200);
  });

  it("keeps free observation eyes outside the outer frame", () => {
    const runtime = resolveRuntimeConfig({});
    const view = defaultTrainingView(runtime);
    const eye = currentEyePosition(runtime, view, DEFAULT_LAYOUT);
    expect(isOutsideOuterFrame(eye, runtime.table)).toBe(true);
    expect(eye.z).toBe(runtime.player.eyeHeightMm);
    expect(evaluateAddress(runtime, view, DEFAULT_LAYOUT).addressed).toBe(false);
  });

  it("lowers crouch eye height so the look pitch changes", () => {
    const runtime = resolveRuntimeConfig({});
    const standing = defaultTrainingView(runtime);
    const crouch = {
      ...standing,
      eyeHeightMm: CROUCH_MIN_EYE_HEIGHT_MM,
    };
    const standingEye = currentEyePosition(runtime, standing, DEFAULT_LAYOUT);
    const crouchEye = currentEyePosition(runtime, crouch, DEFAULT_LAYOUT);
    const standingLook = lookToward(
      standingEye,
      currentLookTarget(runtime, standing, DEFAULT_LAYOUT),
    );
    const crouchLook = lookToward(
      crouchEye,
      currentLookTarget(runtime, crouch, DEFAULT_LAYOUT),
    );
    expect(crouchEye.z).toBe(CROUCH_MIN_EYE_HEIGHT_MM);
    expect(crouchEye.z).toBeLessThan(standingEye.z);
    expect(Math.abs(crouchLook.pitchDeg - standingLook.pitchDeg)).toBeGreaterThan(4);
  });

  it("snaps to the cue-to-object address 700 mm behind the cue ball", () => {
    const runtime = resolveRuntimeConfig({});
    const view = snapToAddress(
      runtime,
      defaultTrainingView(runtime),
      DEFAULT_LAYOUT,
    );
    const eye = addressEyePosition(DEFAULT_LAYOUT, view.eyeHeightMm);
    const actual = currentEyePosition(runtime, view, DEFAULT_LAYOUT);
    expect(actual.x).toBeCloseTo(eye.x, 6);
    expect(actual.y).toBeCloseTo(eye.y, 6);
    expect(actual.z).toBe(view.eyeHeightMm);
    const behind = Math.hypot(
      actual.x - DEFAULT_LAYOUT.cue.x,
      actual.y - DEFAULT_LAYOUT.cue.y,
    );
    expect(behind).toBeCloseTo(ADDRESS_BEHIND_CUE_MM, 6);
    const check = evaluateAddress(runtime, view, DEFAULT_LAYOUT);
    expect(check.addressed).toBe(true);
    expect(check.lateralMm).toBeLessThan(1);
    expect(check.headingErrorDeg).toBeLessThan(1);
    expect(check.behindMm).toBeCloseTo(ADDRESS_BEHIND_CUE_MM, 5);

    const crouched = snapToAddress(
      runtime,
      { ...view, eyeHeightMm: CROUCH_MIN_EYE_HEIGHT_MM },
      DEFAULT_LAYOUT,
    );
    expect(currentEyePosition(runtime, crouched, DEFAULT_LAYOUT).z).toBe(
      CROUCH_MIN_EYE_HEIGHT_MM,
    );
    expect(evaluateAddress(runtime, crouched, DEFAULT_LAYOUT).addressed).toBe(true);
  });

  it("rejects address checks just outside the published tolerances", () => {
    const runtime = resolveRuntimeConfig({});
    const snapped = snapToAddress(
      runtime,
      defaultTrainingView(runtime),
      DEFAULT_LAYOUT,
    );
    const lookAway = evaluateAddress(
      runtime,
      {
        ...snapped,
        lookHeadingDeg: snapped.lookHeadingDeg + 90,
      },
      DEFAULT_LAYOUT,
    );
    expect(lookAway.addressed).toBe(false);
    expect(lookAway.lookOnCorridor).toBe(false);

    const sideView = evaluateAddress(
      runtime,
      defaultTrainingView(runtime),
      DEFAULT_LAYOUT,
    );
    expect(sideView.addressed).toBe(false);
  });

  it("keeps free observation continuous while orbiting past table corners", () => {
    const runtime = resolveRuntimeConfig({});
    let previous = currentEyePosition(
      runtime,
      { ...defaultTrainingView(runtime), yawDeg: 0 },
      DEFAULT_LAYOUT,
    );
    let maxStepMm = 0;
    for (let yawDeg = 0.5; yawDeg <= 360; yawDeg += 0.5) {
      const eye = currentEyePosition(
        runtime,
        { ...defaultTrainingView(runtime), yawDeg },
        DEFAULT_LAYOUT,
      );
      expect(isOutsideOuterFrame(eye, runtime.table)).toBe(true);
      maxStepMm = Math.max(
        maxStepMm,
        Math.hypot(eye.x - previous.x, eye.y - previous.y),
      );
      previous = eye;
    }
    expect(maxStepMm).toBeLessThan(40);
  });

  it("opens placement after walking back near the shot line without snapping", () => {
    const runtime = resolveRuntimeConfig({});
    const address = addressEyePosition(
      DEFAULT_LAYOUT,
      runtime.player.eyeHeightMm,
    );
    let view = {
      ...defaultTrainingView(runtime),
      yawDeg: (Math.atan2(address.y, address.x) * 180) / Math.PI,
      stanceDistanceMm: 400,
    };
    expect(canApproachShotLine(runtime, view, DEFAULT_LAYOUT)).toBe(true);
    const nearLine = evaluateAddress(runtime, view, DEFAULT_LAYOUT);
    expect(nearLine.addressed).toBe(true);
    expect(nearLine.lateralMm).toBeLessThanOrEqual(PLACE_LATERAL_TOLERANCE_MM);
    expect(nearLine.behindMm).toBeGreaterThan(1000);
    expect(nearLine.behindMm).toBeLessThanOrEqual(PLACE_BEHIND_MAX_MM);

    for (let step = 0; step < 24; step += 1) {
      view = adjustObserveDistance(runtime, view, DEFAULT_LAYOUT, -40, false);
    }
    expect(view.mode).toBe("free");
    expect(view.approachT).toBeGreaterThan(0.6);
    const check = evaluateAddress(runtime, view, DEFAULT_LAYOUT);
    expect(check.addressed).toBe(true);
    expect(check.behindMm).toBeGreaterThanOrEqual(PLACE_BEHIND_MIN_MM);
    expect(check.behindMm).toBeLessThanOrEqual(PLACE_BEHIND_MAX_MM);

    const released = releaseAddressToApproach(
      runtime,
      snapToAddress(runtime, view, DEFAULT_LAYOUT),
      DEFAULT_LAYOUT,
    );
    const before = currentEyePosition(runtime, released, DEFAULT_LAYOUT);
    const after = currentEyePosition(
      runtime,
      adjustObserveDistance(runtime, released, DEFAULT_LAYOUT, 40, false),
      DEFAULT_LAYOUT,
    );
    expect(
      Math.hypot(after.x - before.x, after.y - before.y),
    ).toBeLessThan(80);
  });

  it("accepts a manually placed eye near the cue-ball shot line", () => {
    const runtime = resolveRuntimeConfig({});
    const direction = {
      x: DEFAULT_LAYOUT.object.x - DEFAULT_LAYOUT.cue.x,
      y: DEFAULT_LAYOUT.object.y - DEFAULT_LAYOUT.cue.y,
    };
    const mag = Math.hypot(direction.x, direction.y);
    const unit = { x: direction.x / mag, y: direction.y / mag };
    const right = { x: unit.y, y: -unit.x };
    const eye = {
      x:
        DEFAULT_LAYOUT.cue.x -
        unit.x * 820 +
        right.x * (PLACE_LATERAL_TOLERANCE_MM - 1),
      y:
        DEFAULT_LAYOUT.cue.y -
        unit.y * 820 +
        right.y * (PLACE_LATERAL_TOLERANCE_MM - 1),
      z: runtime.player.eyeHeightMm,
    };
    const lookPoint = {
      x: (DEFAULT_LAYOUT.cue.x + DEFAULT_LAYOUT.object.x) / 2,
      y: (DEFAULT_LAYOUT.cue.y + DEFAULT_LAYOUT.object.y) / 2,
      z: runtime.table.ballCenterFromFloorMm,
    };
    const look = lookToward(eye, lookPoint);
    const target = {
      x: eye.x + Math.cos((look.headingDeg * Math.PI) / 180) * 1200,
      y: eye.y + Math.sin((look.headingDeg * Math.PI) / 180) * 1200,
      z: lookPoint.z,
    };
    const check = evaluateAddressPose(
      eye,
      target,
      DEFAULT_LAYOUT,
      runtime.table.ballCenterFromFloorMm,
    );
    expect(check.lateralMm).toBeLessThanOrEqual(PLACE_LATERAL_TOLERANCE_MM);
    expect(check.behindMm).toBeGreaterThanOrEqual(PLACE_BEHIND_MIN_MM);
    expect(check.behindMm).toBeLessThanOrEqual(PLACE_BEHIND_MAX_MM);
    expect(check.addressed).toBe(true);

    const tooFar = evaluateAddressPose(
      { ...eye, x: eye.x + right.x * 4, y: eye.y + right.y * 4 },
      target,
      DEFAULT_LAYOUT,
      runtime.table.ballCenterFromFloorMm,
    );
    expect(tooFar.lateralMm).toBeGreaterThan(PLACE_LATERAL_TOLERANCE_MM);
    expect(tooFar.addressed).toBe(false);
  });

  it("pans and zooms the reveal top-down view, then restores the default frame", () => {
    const runtime = resolveRuntimeConfig({});
    const topDown = enterTopDownView(defaultTrainingView(runtime));
    const panned = panTopDownView(topDown, 180, -90);
    const zoomed = zoomTopDownView(panned, -400);
    const eye = currentEyePosition(runtime, zoomed, DEFAULT_LAYOUT);
    expect(eye.x).toBe(180);
    expect(eye.y).toBe(-90);
    expect(eye.z).toBe(runtime.table.clothFromFloorMm + DEFAULT_TOP_DOWN_HEIGHT_MM - 400);
    expect(isDefaultTopDownView(zoomed)).toBe(false);
    expect(zoomTopDownView(topDown, -5000).topDownHeightMm).toBe(MIN_TOP_DOWN_HEIGHT_MM);
    const restored = enterTopDownView(zoomed);
    expect(isDefaultTopDownView(restored)).toBe(true);
    expect(currentLookTarget(runtime, restored, DEFAULT_LAYOUT)).toEqual({
      x: 0,
      y: 0,
      z: runtime.table.clothFromFloorMm,
    });
    const drag = topDownPanFromDrag(40, 20, DEFAULT_TOP_DOWN_HEIGHT_MM, 50, 800);
    expect(drag.x).toBeLessThan(0);
    expect(drag.y).toBeGreaterThan(0);
  });
});
