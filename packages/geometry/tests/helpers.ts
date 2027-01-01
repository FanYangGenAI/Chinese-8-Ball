import { expect } from "vitest";
import type { Vec2 } from "../src/vec.js";

export function expectClose(actual: number, expected: number, digits = 3): void {
  expect(actual).toBeCloseTo(expected, digits);
}

export function expectVecClose(actual: Vec2, expected: Vec2, digits = 3): void {
  expect(actual.x).toBeCloseTo(expected.x, digits);
  expect(actual.y).toBeCloseTo(expected.y, digits);
}

export function polarFromObject(
  objectCenter: Vec2,
  pottingDirection: Vec2,
  distanceMm: number,
  directionDeg: number,
): Vec2 {
  const reverse = { x: -pottingDirection.x, y: -pottingDirection.y };
  const tangential = { x: -pottingDirection.y, y: pottingDirection.x };
  const radians = (directionDeg * Math.PI) / 180;
  const along = Math.cos(radians);
  const side = Math.sin(radians);
  return {
    x:
      objectCenter.x +
      distanceMm * (reverse.x * along + tangential.x * side),
    y:
      objectCenter.y +
      distanceMm * (reverse.y * along + tangential.y * side),
  };
}
